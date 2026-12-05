import type { AiCapability } from "@/features/ai/contracts";
export function CapabilityNotice({ capability, feature }: { capability: AiCapability; feature: "voice" | "handover" }) {
  const voice = feature === "voice";
  const title = capability === "live_configured"
    ? `${voice ? "Live transcription" : "Live Groq extraction"} configured`
    : capability === "demo"
      ? voice ? "Demo mode — audio transcription disabled" : "Demo mode — deterministic extraction"
      : `${voice ? "Live transcription" : "Live extraction"} unavailable — configuration needs attention`;
  return <div role={capability === "misconfigured" ? "alert" : "status"} className={`rounded-lg border p-4 text-sm leading-6 ${capability === "misconfigured" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-[#bccfc1] bg-[#edf2e8] text-[#305846]"}`}>
    <p className="font-semibold">{title}</p>
    <p>{capability === "live_configured"
      ? `${voice ? "Audio" : "Saved notes"} will be sent to Groq only after explicit synthetic-data confirmation and your ${voice ? "Transcribe audio" : "Generate ISBAR"} action. Local configuration does not verify credentials, model access, connectivity or quota.`
      : capability === "demo"
        ? voice ? "Record or select audio for local preview. External transcription is disabled in demo mode. Use the explicitly fictional sample or type manually below. No audio is sent externally." : "Generate ISBAR extracts labelled lines locally. This is not AI-generated extraction and makes no external request. Manual ISBAR review is also available."
        : `Check ${voice ? "RELAY_VOICE_MODE" : "RELAY_AI_MODE"}=live and a nonblank server-side GROQ_API_KEY, then restart this server. Check for stale shell exports overriding .env.local. ${voice ? "Local recording, file preview, the fictional sample and manual entry remain available; external transcription is disabled." : "Enter and review ISBAR manually while configuration is corrected."}`}</p>
  </div>;
}
