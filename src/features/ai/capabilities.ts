import "server-only";
import { getHandoverConfig } from "@/features/handover/provider";
import { getVoiceConfig } from "@/features/voice/provider";
import type { AiCapabilities, AiCapability } from "./contracts";

export function getAiCapabilities(env: Record<string, string | undefined> = process.env): AiCapabilities {
  function status(getConfig: typeof getVoiceConfig): AiCapability {
    try { return getConfig(env).mode === "demo" ? "demo" : "live_configured"; }
    catch { return "misconfigured"; }
  }
  // Deliberately serialize statuses only. Presence never proves key validity,
  // model access, provider connectivity or account quota.
  return { handover: status(getHandoverConfig), voice: status(getVoiceConfig) };
}
