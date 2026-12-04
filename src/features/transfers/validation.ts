import { z } from "zod";

export const DEMO_FACILITIES = [
  "Demo Rural Hospital",
  "Demo District Hospital",
  "Demo Regional Medical Centre",
] as const;

const facility = z.string({ error: "Choose a demo facility." }).trim().pipe(
  z.enum(DEMO_FACILITIES, { error: "Choose a facility from the fictional demo list." }),
);

export const draftInputSchema = z.strictObject({
  sendingFacility: facility,
  receivingFacility: facility,
  rawHandover: z.string({ error: "Enter synthetic handover notes." }).trim()
    .min(1, "Enter synthetic handover notes.")
    .max(6000, "Keep handover notes to 6,000 characters or fewer.")
    .refine((value) => !value.includes("\0"), "Remove unsupported null characters."),
}).refine((input) => input.sendingFacility !== input.receivingFacility, {
  path: ["receivingFacility"],
  message: "Choose a proposed destination different from the sending facility.",
});

export const transferIdSchema = z.uuid({ error: "Invalid transfer ID." });
export type DraftInput = z.infer<typeof draftInputSchema>;
export type DraftFieldErrors = Partial<Record<keyof DraftInput, string[]>>;

export function getDraftFieldErrors(error: z.ZodError): DraftFieldErrors {
  const fields: DraftFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (key === "sendingFacility" || key === "receivingFacility" || key === "rawHandover") {
      (fields[key] ??= []).push(issue.message);
    }
  }
  return fields;
}

export const SYNTHETIC_EXAMPLE: DraftInput = {
  sendingFacility: "Demo Rural Hospital",
  receivingFacility: "Demo Regional Medical Centre",
  rawHandover: "DEMO CASE 01. Adult synthetic patient. Sending clinician reports a need for specialist assessment not available at the current facility. Current observations and treatments have not been supplied. Proposed destination is the demo regional centre.",
};
