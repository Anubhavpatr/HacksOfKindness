import type { TransferDraft } from "@/features/transfers/service";
import { ISBAR_KEYS, type Isbar, type IsbarKey } from "@/features/handover/validation";
import { approvalRequestSchema, expectedDraftSchema } from "@/features/coordination/validation";
export type DraftValues = { sendingFacility: string; receivingFacility: string; rawHandover: string };
export type ReviewFields = Record<IsbarKey, string>;
export function draftValues(draft?: TransferDraft): DraftValues {
  return { sendingFacility: draft?.sendingFacility ?? "", receivingFacility: draft?.receivingFacility ?? "", rawHandover: draft?.rawHandover ?? "" };
}
export function snapshotKey(draft?: TransferDraft): string {
  return draft ? JSON.stringify([draft.id, draft.sendingFacility, draft.receivingFacility, draft.rawHandover, draft.updatedAt]) : "";
}
export function savedSnapshot(draft?: TransferDraft) {
  if (!draft) return null;
  const result = expectedDraftSchema.safeParse({ ...draftValues(draft), updatedAt: draft.updatedAt });
  return result.success ? result.data : null;
}
export function initialWorkspace(draft?: TransferDraft) {
  return { saved: draft, values: draftValues(draft), fields: Object.fromEntries(ISBAR_KEYS.map(key => [key, ""])) as ReviewFields,
    reviewKey: "", confirmed: false, revision: 0, mode: "Manual review" };
}
export type Workspace = ReturnType<typeof initialWorkspace>;
export function isDirty(state: Workspace): boolean { return JSON.stringify(state.values) !== JSON.stringify(draftValues(state.saved)); }
export function reviewValues(fields: ReviewFields): Isbar {
  return Object.fromEntries(ISBAR_KEYS.map(key => [key, fields[key].trim() || null])) as Isbar;
}
export function approvalPayload(state: Workspace) {
  if (isDirty(state) || !state.confirmed || state.reviewKey !== snapshotKey(state.saved)) return null;
  const parsed = approvalRequestSchema.safeParse({ expectedDraft: savedSnapshot(state.saved), handover: reviewValues(state.fields), reviewConfirmed: true });
  return parsed.success ? parsed.data : null;
}
export function replaceTranscript(existing: string, transcript: string, confirmed: boolean) {
  return !existing.trim() || confirmed ? transcript : existing;
}
type Action =
  | { type: "values"; values: DraftValues }
  | { type: "saved" | "refreshed"; draft: TransferDraft }
  | { type: "section"; key: IsbarKey; value: string }
  | { type: "confirm"; value: boolean }
  | { type: "bind" | "invalidate" }
  | { type: "generated"; revision: number; handover: Isbar; mode: "ai" | "demo" };
export function workspaceReducer(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "values": return { ...state, values: action.values, confirmed: false, reviewKey: "", revision: state.revision + 1 };
    case "saved": case "refreshed": return { ...state, saved: action.draft,
      values: action.type === "refreshed" && isDirty(state) ? state.values : draftValues(action.draft),
      confirmed: false, reviewKey: "", revision: state.revision + 1 };
    case "section": return { ...state, fields: { ...state.fields, [action.key]: action.value }, confirmed: false, revision: state.revision + 1 };
    case "confirm": return { ...state, confirmed: action.value };
    case "bind": return { ...state, reviewKey: isDirty(state) ? "" : snapshotKey(state.saved), confirmed: false };
    case "invalidate": return { ...state, reviewKey: "", confirmed: false, revision: state.revision + 1 };
    case "generated":
      if (state.revision !== action.revision || isDirty(state)) return state;
      return { ...state, fields: Object.fromEntries(ISBAR_KEYS.map(key => [key, action.handover[key] ?? ""])) as ReviewFields,
        mode: action.mode === "ai" ? "AI extraction — review required" : "Deterministic demo extraction — not AI-generated",
        reviewKey: snapshotKey(state.saved), confirmed: false, revision: state.revision + 1 };
  }
}
