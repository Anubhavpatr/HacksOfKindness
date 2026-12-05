// Pure configuration policy shared by server providers and the Node diagnostic.
// No implicit process.env access and no network or filesystem operations here.
export const AI_FEATURES = Object.freeze({
  handover: { modeVariable: "RELAY_AI_MODE", modelVariable: "RELAY_HANDOVER_MODEL", defaultModel: "openai/gpt-oss-20b" },
  voice: { modeVariable: "RELAY_VOICE_MODE", modelVariable: "RELAY_TRANSCRIPTION_MODEL", defaultModel: "whisper-large-v3" },
});
/**
 * @param {Record<string, string | undefined>} env
 * @param {"handover" | "voice"} feature
 * @returns {{mode: "demo"} | {mode: "live", apiKey: string, model: string}}
 */
export function readGroqConfig(env, feature) {
  const policy = AI_FEATURES[feature];
  const mode = (env[policy.modeVariable] ?? "demo").trim().toLowerCase();
  if (mode === "demo") return { mode: "demo" };
  if (mode !== "live" || !env.GROQ_API_KEY?.trim()) throw new Error("Live AI configuration is incomplete.");
  return { mode: "live", apiKey: env.GROQ_API_KEY.trim(), model: env[policy.modelVariable]?.trim() || policy.defaultModel };
}
