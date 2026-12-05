import {afterEach,describe,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {getAiCapabilities} from "@/features/ai/capabilities";
import {readGroqConfig} from "@/features/ai/config.mjs";
import {getVoiceConfig} from "@/features/voice/provider";
import {getHandoverConfig} from "@/features/handover/provider";
afterEach(()=>vi.unstubAllGlobals());
describe("local AI readiness",()=>{
 it("reports demo without credentials and makes no network requests",()=>{const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);expect(getAiCapabilities({})).toEqual({handover:"demo",voice:"demo"});expect(fetcher).not.toHaveBeenCalled();});
 it.each([undefined,"","   "])("requires a nonblank shared key in live mode (%j)",key=>{const env={RELAY_AI_MODE:"live",RELAY_VOICE_MODE:"live",GROQ_API_KEY:key};expect(getAiCapabilities(env)).toEqual({handover:"misconfigured",voice:"misconfigured"});expect(()=>getVoiceConfig(env)).toThrow();expect(()=>getHandoverConfig(env)).toThrow();});
 it("detects invalid modes independently",()=>{expect(getAiCapabilities({RELAY_AI_MODE:"wrong",RELAY_VOICE_MODE:"live",GROQ_API_KEY:"fake-private-key"})).toEqual({handover:"misconfigured",voice:"live_configured"});expect(getAiCapabilities({RELAY_AI_MODE:"live",RELAY_VOICE_MODE:"wrong",GROQ_API_KEY:"fake-private-key"})).toEqual({handover:"live_configured",voice:"misconfigured"});});
 it("supports independent modes and returns no credentials or raw settings",()=>{const env={RELAY_AI_MODE:" LIVE ",RELAY_VOICE_MODE:" DEMO ",GROQ_API_KEY:"fake-private-key",RELAY_HANDOVER_MODEL:"override-model"};const safe=getAiCapabilities(env);expect(safe).toEqual({handover:"live_configured",voice:"demo"});expect(JSON.stringify(safe)).not.toContain("fake-private-key");expect(JSON.stringify(safe)).not.toContain("override-model");});
 it("shares the same defaults and configuration rules with the diagnostic core",()=>{const env={RELAY_AI_MODE:"live",RELAY_VOICE_MODE:"live",GROQ_API_KEY:"fake-private-key",RELAY_HANDOVER_MODEL:" ",RELAY_TRANSCRIPTION_MODEL:" "};expect(getHandoverConfig(env)).toEqual(readGroqConfig(env,"handover"));expect(getVoiceConfig(env)).toEqual(readGroqConfig(env,"voice"));expect(readGroqConfig(env,"handover")).toMatchObject({model:"openai/gpt-oss-20b"});expect(readGroqConfig(env,"voice")).toMatchObject({model:"whisper-large-v3"});});
});
