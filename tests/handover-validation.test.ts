import { describe, expect, it } from "vitest";
import {
  ISBAR_KEYS,
  MAX_HANDOVER_CHARS,
  findUnsupportedSections,
  getStructureFieldErrors,
  isbarSchema,
  isExactQuote,
  parseIsbar,
  structureRequestSchema,
} from "../src/features/handover/validation";

const emptyIsbar = {
  identification: null,
  situation: null,
  background: null,
  assessment: null,
  recommendation: null,
};

const validRequest = {
  rawHandover: "DEMO CASE 01. Synthetic handover notes for a fictional patient.",
  syntheticConfirmed: true as const,
};

describe("ISBAR schema", () => {
  it("accepts all-null sections and trimmed strings", () => {
    expect(isbarSchema.parse(emptyIsbar)).toEqual(emptyIsbar);
    expect(isbarSchema.parse({ ...emptyIsbar, situation: "  Needs review.  " }).situation).toBe("Needs review.");
  });

  it("requires every key", () => {
    for (const key of ISBAR_KEYS) {
      const partial: Record<string, unknown> = { ...emptyIsbar };
      delete partial[key];
      expect(isbarSchema.safeParse(partial).success).toBe(false);
    }
  });

  it("rejects extra keys", () => {
    expect(isbarSchema.safeParse({ ...emptyIsbar, diagnosis: "invented" }).success).toBe(false);
  });

  it.each([undefined, "", "   ", 12, {}, []])("rejects invalid section values (%j)", (value) => {
    expect(isbarSchema.safeParse({ ...emptyIsbar, assessment: value }).success).toBe(false);
  });

  it("enforces the 6,000 character ceiling per section", () => {
    expect(isbarSchema.safeParse({ ...emptyIsbar, background: "x".repeat(MAX_HANDOVER_CHARS) }).success).toBe(true);
    expect(isbarSchema.safeParse({ ...emptyIsbar, background: "x".repeat(MAX_HANDOVER_CHARS + 1) }).success).toBe(false);
  });

  it("rejects null bytes", () => {
    expect(isbarSchema.safeParse({ ...emptyIsbar, situation: "DEMO\u0000" }).success).toBe(false);
  });

  it("parses untrusted provider payloads without throwing", () => {
    expect(parseIsbar(emptyIsbar)).toEqual(emptyIsbar);
    expect(parseIsbar({ ...emptyIsbar, extra: true })).toBeNull();
    expect(parseIsbar("not an object")).toBeNull();
    expect(parseIsbar(null)).toBeNull();
  });
});

describe("structure request validation", () => {
  it("accepts a confirmed synthetic request and trims the notes", () => {
    expect(structureRequestSchema.parse({ ...validRequest, rawHandover: ` \n${validRequest.rawHandover}\n ` }))
      .toEqual(validRequest);
  });

  it("requires explicit synthetic confirmation", () => {
    for (const value of [undefined, false, "true", 1, null]) {
      expect(structureRequestSchema.safeParse({ ...validRequest, syntheticConfirmed: value }).success).toBe(false);
    }
  });

  it("requires non-blank notes within the character limit", () => {
    for (const value of [undefined, "", "   ", 42]) {
      expect(structureRequestSchema.safeParse({ ...validRequest, rawHandover: value }).success).toBe(false);
    }
    expect(structureRequestSchema.safeParse({ ...validRequest, rawHandover: "x".repeat(MAX_HANDOVER_CHARS) }).success).toBe(true);
    expect(structureRequestSchema.safeParse({ ...validRequest, rawHandover: "x".repeat(MAX_HANDOVER_CHARS + 1) }).success).toBe(false);
  });

  it.each(["mode", "handover", "id", "unexpected"])("rejects client-supplied %s", (key) => {
    expect(structureRequestSchema.safeParse({ ...validRequest, [key]: "forged" }).success).toBe(false);
  });

  it.each([null, [], "notes", 12])("rejects non-object input (%j)", (input) => {
    expect(structureRequestSchema.safeParse(input).success).toBe(false);
  });

  it("reports field errors without echoing the notes", () => {
    const parsed = structureRequestSchema.safeParse({ rawHandover: "", syntheticConfirmed: false });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const fields = getStructureFieldErrors(parsed.error);
    expect(Object.keys(fields).sort()).toEqual(["rawHandover", "syntheticConfirmed"]);
    expect(JSON.stringify(fields)).not.toContain(validRequest.rawHandover);
  });
});

describe("extractive quote validation", () => {
  const source = "DEMO CASE 01. Adult synthetic patient. Needs specialist review. No observations supplied.";

  it("accepts exact contiguous quotations after trimming", () => {
    expect(isExactQuote("Needs specialist review.", source)).toBe(true);
    expect(isExactQuote("  Adult synthetic patient.  ", source)).toBe(true);
  });

  it("rejects paraphrases, reordered text and empty quotes", () => {
    expect(isExactQuote("Needs a specialist review.", source)).toBe(false);
    expect(isExactQuote("No observations supplied. Needs specialist review.", source)).toBe(false);
    expect(isExactQuote("   ", source)).toBe(false);
  });

  it("flags unsupported sections and ignores nulls", () => {
    expect(findUnsupportedSections(emptyIsbar, source)).toEqual([]);
    expect(findUnsupportedSections({
      ...emptyIsbar,
      situation: "Needs specialist review.",
      assessment: "Patient is stable and improving.",
    }, source)).toEqual([{ key: "assessment", reason: "not_a_quote" }]);
  });

  it("flags overlong sections", () => {
    expect(findUnsupportedSections({ ...emptyIsbar, background: "x".repeat(MAX_HANDOVER_CHARS + 1) }, source))
      .toEqual([{ key: "background", reason: "too_long" }]);
  });
});
