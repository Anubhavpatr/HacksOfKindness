import nextEnv from "@next/env";
import { AI_FEATURES, readGroqConfig } from "../src/features/ai/config.mjs";

const variables = ["GROQ_API_KEY", "RELAY_AI_MODE", "RELAY_VOICE_MODE", "RELAY_HANDOVER_MODEL", "RELAY_TRANSCRIPTION_MODEL"];
// Capture names only before Next loads files. No values, prefixes or lengths.
const shellOverrides = variables.filter(name => Object.hasOwn(process.env, name));
let loadFailed = false;
nextEnv.loadEnvConfig(process.cwd(), !process.argv.includes("--production"), {
  info() {}, error() { loadFailed = true; },
});
const features = Object.fromEntries(Object.entries(AI_FEATURES).map(([feature, policy]) => {
  const selectedMode = (process.env[policy.modeVariable] ?? "demo").trim().toLowerCase();
  const mode = ["demo", "live"].includes(selectedMode) ? selectedMode : "invalid";
  const selectedModel = process.env[policy.modelVariable]?.trim() || policy.defaultModel;
  // Do not echo arbitrary environment strings as purported model names.
  const safeModel = selectedModel !== process.env.GROQ_API_KEY?.trim() && !/^(gsk_|sk-)/i.test(selectedModel) && /^[a-z0-9][a-z0-9._/-]{0,99}$/i.test(selectedModel);
  const model = safeModel ? selectedModel : "[invalid model name]";
  let status = "misconfigured";
  try { status = readGroqConfig(process.env, feature).mode === "demo" ? "demo" : "live_configured"; } catch { /* safe status only */ }
  return [feature, { mode, model, status, locallyReady: status !== "misconfigured" }];
}));
console.log(JSON.stringify({ ...features, sharedKeyConfigured: !!process.env.GROQ_API_KEY?.trim(), shellOverrides, environmentLoadFailed: loadFailed }, null, 2));
console.log("Local configuration only: credentials, model access, quotas and connectivity have not been verified. No provider requests were made.");
console.log("Bash exports (including an empty key) override .env.local. If using that file, unset stale AI variables and restart the intended server. Different server ports can have different environments.");
console.log("This checks a newly launched process, not an existing server. Use --production to match next start; default matches next dev. Next's normal test-mode rules also apply when NODE_ENV=test.");
if (loadFailed) process.exitCode = 1;
