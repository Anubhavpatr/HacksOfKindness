import { describe, expect, it } from "vitest";
import { approvalRequestSchema, decisionRequestSchema, coordinationIdSchema, roleSchema } from "@/features/coordination/validation";

const input = {
  expectedDraft: { sendingFacility: "Demo Rural Hospital", receivingFacility: "Demo Regional Medical Centre", rawHandover: "Fictional draft.", updatedAt: "2026-12-05T01:02:03.000Z" },
  handover: { identification: null, situation: "Corrected fictional situation.", background: null, assessment: null, recommendation: "Sending clinician requests fictional review." },
  reviewConfirmed: true,
};

describe("coordination input validation", () => {
  it("allows reviewed corrections that are not source quotes", () => {
    expect(approvalRequestSchema.parse(input)).toEqual(input);
  });
  it.each([false, "true", undefined, null])("requires literal review confirmation (%j)", (reviewConfirmed) => {
    expect(approvalRequestSchema.safeParse({ ...input, reviewConfirmed }).success).toBe(false);
  });
  it.each(["situation", "recommendation"])("requires nonblank %s", (key) => {
    for (const value of [null, "", "  ", undefined]) {
      expect(approvalRequestSchema.safeParse({ ...input, handover: { ...input.handover, [key]: value } }).success).toBe(false);
    }
  });
  it("rejects extra fields at every level", () => {
    for (const value of [{ ...input, status: "ready" }, { ...input, expectedDraft: { ...input.expectedDraft, extra: true } }, { ...input, handover: { ...input.handover, extra: true } }]) {
      expect(approvalRequestSchema.safeParse(value).success).toBe(false);
    }
  });
  it.each(["sendingFacility", "receivingFacility"])("restricts %s to fictional facilities", (key) => {
    expect(approvalRequestSchema.safeParse({ ...input, expectedDraft: { ...input.expectedDraft, [key]: "Real facility" } }).success).toBe(false);
  });
  it("rejects identical facilities", () => {
    expect(approvalRequestSchema.safeParse({ ...input, expectedDraft: { ...input.expectedDraft, receivingFacility: input.expectedDraft.sendingFacility } }).success).toBe(false);
  });
  it.each(["2026-12-05", "2026-12-05T01:02:03Z", "2026-12-05T01:02:03.000+00:00", "2026-02-30T00:00:00.000Z", "invalid"])("rejects noncanonical timestamp %s", (updatedAt) => {
    expect(approvalRequestSchema.safeParse({ ...input, expectedDraft: { ...input.expectedDraft, updatedAt } }).success).toBe(false);
  });
  it("preserves exact saved values instead of trimming the expected snapshot", () => {
    const rawHandover = " Fictional draft. ";
    expect(approvalRequestSchema.parse({ ...input, expectedDraft: { ...input.expectedDraft, rawHandover } }).expectedDraft.rawHandover).toBe(rawHandover);
    expect(approvalRequestSchema.safeParse({ ...input, expectedDraft: { ...input.expectedDraft, sendingFacility: " Demo Rural Hospital " } }).success).toBe(false);
  });
  it("enforces field limits and null-byte rejection", () => {
    for (const value of ["x".repeat(6001), "bad\0value", " "]) {
      expect(approvalRequestSchema.safeParse({ ...input, expectedDraft: { ...input.expectedDraft, rawHandover: value } }).success).toBe(false);
      expect(approvalRequestSchema.safeParse({ ...input, handover: { ...input.handover, situation: value } }).success).toBe(false);
    }
    expect(approvalRequestSchema.safeParse({ ...input, handover: { ...input.handover, situation: "x".repeat(6000) } }).success).toBe(true);
  });
  it("validates IDs, roles and terminal decisions", () => {
    expect(coordinationIdSchema.safeParse("00000000-0000-4000-8000-000000000001").success).toBe(true);
    expect(coordinationIdSchema.safeParse("invalid").success).toBe(false);
    for (const role of ["specialist", "transport", "nursing"]) expect(roleSchema.safeParse(role).success).toBe(true);
    expect(roleSchema.safeParse("admin").success).toBe(false);
    for (const decision of ["accepted", "declined"]) expect(decisionRequestSchema.safeParse({ decision }).success).toBe(true);
    for (const value of [{ decision: "pending" }, {}, { decision: "accepted", role: "nursing" }, null]) expect(decisionRequestSchema.safeParse(value).success).toBe(false);
  });
});
