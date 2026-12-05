"use client";

import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  DEMO_FACILITIES, SYNTHETIC_EXAMPLE, draftInputSchema, getDraftFieldErrors,
  type DraftFieldErrors,
} from "@/features/transfers/validation";
import { VoiceCapture } from "@/components/voice/voice-capture";
import { HandoverReview, actionClass } from "./handover-review";
import { initialWorkspace, workspaceReducer, isDirty, savedSnapshot, snapshotKey, approvalPayload, replaceTranscript } from "@/features/workspace/state";
import { ApiError, requestJson, draftResponseSchema, detailResponseSchema, structureResponseSchema } from "@/features/workspace/responses";
import { LABELLED_DEMO_NOTES } from "@/features/workspace/demo";
import { TransferTime } from "./transfer-time";
import Link from "next/link";
import { HANDOVER_ERROR_MESSAGES } from "@/features/handover/errors";
import type { AiCapabilities } from "@/features/ai/contracts";
import type { TransferDraft } from "@/features/transfers/service";

export function TransferForm({ draft, capabilities }: { draft?: TransferDraft; capabilities: AiCapabilities }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(workspaceReducer, draft, initialWorkspace);
  const [previousProp, setPreviousProp] = useState(draft);
  const values = state.values;
  const [consent, setConsent] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [approving, setApproving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [checking, setChecking] = useState(false);
  const [coordinationLink, setCoordinationLink] = useState(false);
  const generation = useRef<AbortController | null>(null);
  const mutation = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current?.abort(); }; }, []);
  const [fieldErrors, setFieldErrors] = useState<DraftFieldErrors>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const errorSummary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorSummary.current?.focus();
  }, [error, fieldErrors]);

  if (snapshotKey(previousProp) !== snapshotKey(draft)) {
    setPreviousProp(draft);
    if (draft) dispatch({ type: "refreshed", draft });
    setConsent(false);
  }

  const setValues = (values: typeof state.values) => {
    generation.current?.abort(); generation.current = null; setGenerating(false); setConsent(false);
    dispatch({ type: "values", values });
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || mutation.current || generating || uncertain) return;
    setMessage("");
    const parsed = draftInputSchema.safeParse(values);
    if (!parsed.success) {
      setFieldErrors(getDraftFieldErrors(parsed.error));
      setError("Check the highlighted fields. Your draft has not been saved.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    setFieldErrors({});
    let navigating = false;
    try {
      const response = await fetch(state.saved ? `/api/transfers/${state.saved.id}` : "/api/transfers", {
        method: state.saved ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: "Check all three draft fields and try again. Only fictional demo facilities are allowed.",
          404: "This draft is no longer available. Your unsaved notes are still shown below.",
          409: "This transfer is no longer a draft. Your changes were not saved.",
          413: "The request is too large. Shorten the synthetic notes and try again.",
        };
        setError(messages[response.status] ?? "Could not save the draft. Your notes are still here; please try again.");
        return;
      }
      const saved = draftResponseSchema.parse(await response.json());
      if (!mounted.current) return;
      dispatch({ type: "saved", draft: saved });
      setConsent(false);
      if (state.saved) {
        setMessage("Draft saved. Review against this saved version before approval.");
      } else {
        navigating = true;
        router.push(`/transfers/${saved.id}`);
        router.refresh();
      }
    } catch {
      setError("Could not confirm the save. Your notes are still here. Check the draft list before trying again.");
    } finally {
      if (!navigating) { savingRef.current = false; setSaving(false); }
    }
  }

  function fillExample() {
    setValues({ ...SYNTHETIC_EXAMPLE, rawHandover: LABELLED_DEMO_NOTES });
    setFieldErrors({});
    setError("");
    setMessage("Fictional example filled. Nothing has been saved.");
  }

  async function generate() {
    const snapshot = savedSnapshot(state.saved);
    if (capabilities.handover === "misconfigured" || !snapshot || isDirty(state) || !consent || generation.current || mutation.current) return;
    const controller = new AbortController(); generation.current = controller;
    setGenerating(true); setError("");
    const timer = setTimeout(() => controller.abort(), 40000);
    try {
      const result = await requestJson("/api/handover/structure", structureResponseSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rawHandover: snapshot.rawHandover, syntheticConfirmed: true }), signal: controller.signal }, HANDOVER_ERROR_MESSAGES);
      if (generation.current === controller && mounted.current) dispatch({ type: "generated", revision: state.revision, ...result });
    } catch (error) {
      if (generation.current === controller && mounted.current) setError(error instanceof ApiError ? error.message : "ISBAR generation did not finish. Your reviewed fields are preserved; you can enter them manually.");
    } finally { clearTimeout(timer); if (generation.current === controller) { generation.current = null; if (mounted.current) setGenerating(false); } }
  }

  async function checkServerState() {
    if (!state.saved || checking) return;
    setChecking(true); setError("");
    try {
      const coordinated = await fetch(`/api/coordination/${state.saved.id}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (coordinated.ok) {
        const detail = detailResponseSchema.parse(await coordinated.json());
        if (detail.id !== state.saved.id) throw new Error("Unexpected transfer");
        setCoordinationLink(true); setError("This transfer is already approved. Open its coordination detail.");
        return;
      }
      if (coordinated.status !== 404) throw new Error("State unavailable");
      const latest = await requestJson(`/api/transfers/${state.saved.id}`, draftResponseSchema);
      dispatch({ type: "refreshed", draft: latest });
      setConsent(false); setUncertain(false);
      setMessage("Latest saved draft retrieved. Local unsaved notes and reviewed fields are preserved. Review again before approval.");
    } catch { setError("Could not verify the server state. Keep your edits and check again before attempting approval."); }
    finally { if (mounted.current) setChecking(false); }
  }

  async function approve() {
    const payload = approvalPayload(state);
    if (!payload || !state.saved || mutation.current || savingRef.current || generating || uncertain) return;
    mutation.current = true; setApproving(true); setError("");
    try {
      const detail = await requestJson(`/api/coordination/${state.saved.id}/approve`, detailResponseSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (detail.id !== state.saved.id) throw new Error("Unexpected transfer");
      setCoordinationLink(true);
      router.push(`/coordination/${detail.id}`); router.refresh();
    } catch (error) {
      dispatch({ type: "invalidate" }); setUncertain(true);
      if (error instanceof ApiError && error.status === 400) { setUncertain(false); setError("Check the reviewed fields and review again."); }
      else { setError("Approval could not be confirmed. Check the authoritative server state before another attempt."); await checkServerState(); }
    } finally { mutation.current = false; if (mounted.current) setApproving(false); }
  }
  const busy = saving || generating || approving || checking;
  return (
    <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#edf2e8] p-4 text-sm"><strong>{isDirty(state) ? "Unsaved changes" : state.saved ? "Saved draft" : "Unsaved draft"}</strong>{state.saved && <span>Last saved <TransferTime value={state.saved.updatedAt} /></span>}</div>
    <form onSubmit={submit} noValidate className="space-y-7" aria-busy={busy}>

      {error && (
        <div ref={errorSummary} tabIndex={-1} role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}
      <fieldset disabled={busy || uncertain || coordinationLink} className="space-y-7 disabled:opacity-70">
        <legend className="sr-only">Editable synthetic draft fields</legend>
        <div className="grid gap-6 md:grid-cols-2">
          {(["sendingFacility", "receivingFacility"] as const).map((field) => (
            <div key={field}>
              <label htmlFor={field} className="mb-2 block text-sm font-semibold">
                {field === "sendingFacility" ? "Sending facility" : "Proposed receiving facility"}
              </label>
              <select id={field} name={field} required value={values[field]}
                onChange={(event) => { setValues({ ...values, [field]: event.target.value }); setMessage(""); }}
                aria-invalid={Boolean(fieldErrors[field])}
                aria-describedby={`${field}-help${fieldErrors[field] ? ` ${field}-error` : ""}`}
                className="w-full rounded-lg border border-[#a8bdae] bg-white px-3 py-3 text-base">
                <option value="">Choose a demo facility</option>
                {DEMO_FACILITIES.map((facility) => <option key={facility} value={facility}>{facility}</option>)}
              </select>
              <p id={`${field}-help`} className="mt-2 text-xs text-[#4b6256]">
                {field === "sendingFacility" ? "Fictional facilities only." : "A proposal only. No receiving facility has accepted this transfer."}
              </p>
              {fieldErrors[field] && <p id={`${field}-error`} className="mt-2 text-sm text-red-800">{fieldErrors[field]?.join(" ")}</p>}
            </div>
          ))}
        </div>
        <div>
          <label htmlFor="rawHandover" className="mb-2 block text-sm font-semibold">
            Synthetic handover notes — never enter real patient information
          </label>
          <textarea id="rawHandover" name="rawHandover" required rows={10} maxLength={6000}
            autoComplete="off" spellCheck={false} value={values.rawHandover}
            onChange={(event) => { setValues({ ...values, rawHandover: event.target.value }); setMessage(""); }}
            aria-invalid={Boolean(fieldErrors.rawHandover)}
            aria-describedby={`handover-help handover-count${fieldErrors.rawHandover ? " rawHandover-error" : ""}`}
            className="w-full resize-y rounded-lg border border-[#a8bdae] bg-white px-4 py-3 text-base leading-7" />
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[#4b6256]">
            <p id="handover-help">Fictional notes only. Do not include names, dates of birth, addresses or identifiers.</p>
            <p id="handover-count">{values.rawHandover.length.toLocaleString("en-AU")} / 6,000 characters</p>
          </div>
          {fieldErrors.rawHandover && <p id="rawHandover-error" className="mt-2 text-sm text-red-800">{fieldErrors.rawHandover.join(" ")}</p>}
        </div>
        {(!state.saved || !isDirty(state)) && (
          <div className="rounded-xl border border-[#d8e1d9] p-4">
            <button type="button" onClick={fillExample} className="font-semibold underline underline-offset-4">Fill fictional example</button>
            <p className="mt-2 text-xs leading-5 text-[#4b6256]">Replaces the fields above with a fictional example. It does not save anything and is not a clinical recommendation.</p>
          </div>
        )}
        <button type="submit" className="rounded-lg bg-[#183f33] px-6 py-3 font-semibold text-white disabled:cursor-wait">
          {saving ? "Saving…" : state.saved ? "Save changes" : "Save draft"}
        </button>
      </fieldset>
      <p role="status" className="text-sm font-medium text-[#305846]">{message}</p>
    </form>
    <details className="rounded-xl border border-[#d8e1d9] bg-white/50 p-4"><summary className="cursor-pointer font-semibold">Record audio, upload audio or use a fictional sample</summary><div className="mt-4"><VoiceCapture capability={capabilities.voice} onRefreshSetup={() => router.refresh()} disabled={busy || uncertain || coordinationLink} onTranscript={transcript => {
      const confirmed = !values.rawHandover.trim() || window.confirm("Replace the existing handover notes with this reviewed transcript? Nothing will be saved automatically.");
      const next = replaceTranscript(values.rawHandover, transcript, confirmed);
      if (confirmed) { setValues({ ...values, rawHandover: next }); setMessage("Transcript placed in unsaved notes. Review and save when ready."); }
    }} /></div></details>
    {state.saved && <>
      <div className="flex flex-wrap items-center gap-4"><button type="button" disabled={busy} className={actionClass} onClick={() => void checkServerState()}>{checking ? "Checking…" : "Retrieve latest server state"}</button>{coordinationLink && <Link href={`/coordination/${state.saved.id}`} className="font-semibold underline">Open existing coordination</Link>}{uncertain && <p role="alert" className="text-sm text-amber-900">Approval outcome needs verification. Do not resubmit yet.</p>}</div>
      <HandoverReview capability={capabilities.handover} state={state} busy={busy || uncertain || coordinationLink} generating={generating} consent={consent} onConsent={setConsent} onGenerate={() => void generate()} onCancel={() => { generation.current?.abort(); generation.current = null; setGenerating(false); }} onBind={() => dispatch({ type: "bind" })} onField={(key,value) => dispatch({ type: "section", key, value })} onConfirm={value => dispatch({ type: "confirm", value })} onApprove={() => void approve()} />
    </>}
    </div>
  );
}
