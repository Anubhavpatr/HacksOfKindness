import { z } from "zod";

/**
 * Client-safe ISBAR contract for Agent 1 (contract A).
 *
 * The five keys are always present. `null` means the source handover did not
 * provide that section; it never means "unknown but inferred". Every non-null
 * value must be an exact contiguous quotation from the submitted text, so this
 * module also owns the extractive validation used after any provider response.
 */

export const ISBAR_KEYS = [
  "identification",
  "situation",
  "background",
  "assessment",
  "recommendation",
] as const;

export type IsbarKey = (typeof ISBAR_KEYS)[number];

export const ISBAR_LABELS: Record<IsbarKey, string> = {
  identification: "Identification",
  situation: "Situation",
  background: "Background",
  assessment: "Assessment",
  recommendation: "Recommendation",
};

export const MAX_HANDOVER_CHARS = 6000;
export const MAX_REQUEST_BYTES = 48 * 1024;

const section = z
  .string({ error: "Each ISBAR section must be a string or null." })
  .trim()
  .min(1, "ISBAR sections must be non-empty when provided.")
  .max(MAX_HANDOVER_CHARS, "ISBAR sections must be 6,000 characters or fewer.")
  .refine((value) => !value.includes("\0"), "Remove unsupported null characters.");

/** Strict ISBAR shape: all five keys required, each a trimmed string or null. */
export const isbarSchema = z.strictObject({
  identification: section.nullable(),
  situation: section.nullable(),
  background: section.nullable(),
  assessment: section.nullable(),
  recommendation: section.nullable(),
});

export type Isbar = z.infer<typeof isbarSchema>;

export const handoverModeSchema = z.enum(["ai", "demo"]);
export type HandoverMode = z.infer<typeof handoverModeSchema>;

/** Request body for POST /api/handover/structure. */
export const structureRequestSchema = z.strictObject({
  rawHandover: z
    .string({ error: "Enter synthetic handover notes." })
    .trim()
    .min(1, "Enter synthetic handover notes.")
    .max(MAX_HANDOVER_CHARS, "Keep handover notes to 6,000 characters or fewer.")
    .refine((value) => !value.includes("\0"), "Remove unsupported null characters."),
  // The user must explicitly confirm the content is fictional before any
  // external provider call. `true` is the only accepted value.
  syntheticConfirmed: z.literal(true, {
    error: "Confirm the handover is synthetic before structuring it.",
  }),
});

export type StructureRequest = z.infer<typeof structureRequestSchema>;

export type StructureFieldErrors = Partial<Record<keyof StructureRequest, string[]>>;

export function getStructureFieldErrors(error: z.ZodError): StructureFieldErrors {
  const fields: StructureFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (key === "rawHandover" || key === "syntheticConfirmed") {
      (fields[key] ??= []).push(issue.message);
    }
  }
  return fields;
}

/**
 * True when `quote` appears in `source` as an exact contiguous substring.
 * Both sides are trimmed first because the contract compares trimmed values.
 */
export function isExactQuote(quote: string, source: string): boolean {
  const needle = quote.trim();
  if (needle.length === 0) return false;
  return source.includes(needle);
}

export type UnsupportedSection = { key: IsbarKey; reason: "not_a_quote" | "too_long" };

/**
 * Rejects any non-null section that is not an exact contiguous quotation of the
 * submitted handover. This is the guard that stops a model from inventing
 * clinical guidance: unsupported output is an error, never a silent fallback.
 */
export function findUnsupportedSections(handover: Isbar, source: string): UnsupportedSection[] {
  const unsupported: UnsupportedSection[] = [];
  for (const key of ISBAR_KEYS) {
    const value = handover[key];
    if (value === null) continue;
    if (value.length > MAX_HANDOVER_CHARS) unsupported.push({ key, reason: "too_long" });
    else if (!isExactQuote(value, source)) unsupported.push({ key, reason: "not_a_quote" });
  }
  return unsupported;
}

/** Parses an untrusted provider payload into a strict ISBAR object. */
export function parseIsbar(input: unknown): Isbar | null {
  const parsed = isbarSchema.safeParse(input);
  return parsed.success ? parsed.data : null;
}
