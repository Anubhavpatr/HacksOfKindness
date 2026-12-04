"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  DEMO_FACILITIES, SYNTHETIC_EXAMPLE, draftInputSchema, getDraftFieldErrors,
  transferIdSchema, type DraftFieldErrors,
} from "@/features/transfers/validation";
import type { TransferDraft } from "@/features/transfers/service";

export function TransferForm({ draft }: { draft?: TransferDraft }) {
  const router = useRouter();
  const [values, setValues] = useState({
    sendingFacility: draft?.sendingFacility ?? "",
    receivingFacility: draft?.receivingFacility ?? "",
    rawHandover: draft?.rawHandover ?? "",
  });
  const [fieldErrors, setFieldErrors] = useState<DraftFieldErrors>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const errorSummary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) errorSummary.current?.focus();
  }, [error, fieldErrors]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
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
      const response = await fetch(draft ? `/api/transfers/${draft.id}` : "/api/transfers", {
        method: draft ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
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
      const body: unknown = await response.json();
      const result = transferIdSchema.safeParse(body && typeof body === "object" && "id" in body ? body.id : undefined);
      if (!result.success) throw new Error("Invalid save response");
      setValues(parsed.data);
      if (draft) {
        setMessage("Draft saved.");
        router.refresh();
      } else {
        navigating = true;
        router.push(`/transfers/${result.data}`);
        router.refresh();
      }
    } catch {
      setError("Could not confirm the save. Your notes are still here. Check the draft list before trying again.");
    } finally {
      if (!navigating) { savingRef.current = false; setSaving(false); }
    }
  }

  function fillExample() {
    setValues({ ...SYNTHETIC_EXAMPLE });
    setFieldErrors({});
    setError("");
    setMessage("Fictional example filled. Nothing has been saved.");
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-7" aria-busy={saving}>
      {error && (
        <div ref={errorSummary} tabIndex={-1} role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}
      <fieldset disabled={saving} className="space-y-7 disabled:opacity-70">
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
        {!draft && (
          <div className="rounded-xl border border-[#d8e1d9] p-4">
            <button type="button" onClick={fillExample} className="font-semibold underline underline-offset-4">Fill fictional example</button>
            <p className="mt-2 text-xs leading-5 text-[#4b6256]">Replaces the fields above with a fictional example. It does not save anything and is not a clinical recommendation.</p>
          </div>
        )}
        <button type="submit" className="rounded-lg bg-[#183f33] px-6 py-3 font-semibold text-white disabled:cursor-wait">
          {saving ? "Saving…" : draft ? "Save changes" : "Save draft"}
        </button>
      </fieldset>
      <p role="status" className="text-sm font-medium text-[#305846]">{message}</p>
    </form>
  );
}
