import { describe, expect, it } from "vitest";
import { draftInputSchema, transferIdSchema } from "../src/features/transfers/validation";

const valid = {
  sendingFacility: "Demo Rural Hospital",
  receivingFacility: "Demo Regional Medical Centre",
  rawHandover: "DEMO CASE 01. Fictional assessment request.",
};

describe("draft validation", () => {
  it("accepts synthetic data and trims all fields", () => {
    expect(draftInputSchema.parse({
      sendingFacility: ` ${valid.sendingFacility} `,
      receivingFacility: ` ${valid.receivingFacility} `,
      rawHandover: ` \n${valid.rawHandover}\n `,
    })).toEqual(valid);
  });

  it.each(["sendingFacility", "receivingFacility", "rawHandover"])("requires %s", (field) => {
    for (const value of [undefined, null, "", " \n\t ", 123]) {
      expect(draftInputSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
    }
  });

  it.each(["sendingFacility", "receivingFacility"])("only permits fictional %s", (field) => {
    expect(draftInputSchema.safeParse({ ...valid, [field]: "Real Hospital" }).success).toBe(false);
  });

  it("rejects identical facilities after trimming", () => {
    const result = draftInputSchema.safeParse({ ...valid, receivingFacility: ` ${valid.sendingFacility} ` });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(["receivingFacility"]);
  });

  it("accepts notes at the length boundaries and rejects overlong notes", () => {
    expect(draftInputSchema.safeParse({ ...valid, rawHandover: "x" }).success).toBe(true);
    expect(draftInputSchema.safeParse({ ...valid, rawHandover: "x".repeat(6000) }).success).toBe(true);
    expect(draftInputSchema.safeParse({ ...valid, rawHandover: "x".repeat(6001) }).success).toBe(false);
  });

  it("rejects null bytes that PostgreSQL text cannot store", () => {
    expect(draftInputSchema.safeParse({ ...valid, rawHandover: "DEMO\u0000NOTES" }).success).toBe(false);
  });

  it.each(["status", "id", "reference", "createdAt", "updatedAt", "unexpected"])("rejects client-supplied %s", (key) => {
    expect(draftInputSchema.safeParse({ ...valid, [key]: "forged" }).success).toBe(false);
  });

  it.each([null, [], "notes", 12])("rejects non-object input (%s)", (input) => {
    expect(draftInputSchema.safeParse(input).success).toBe(false);
  });

  it("accepts UUIDs and rejects malformed IDs", () => {
    expect(transferIdSchema.safeParse("d58e0acb-9e67-4cd2-8e30-cb8c9e9a3472").success).toBe(true);
    for (const id of ["", "invalid", "1", "' OR 1=1", "../../health"]) {
      expect(transferIdSchema.safeParse(id).success).toBe(false);
    }
  });
});
