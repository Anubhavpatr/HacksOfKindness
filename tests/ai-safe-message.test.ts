import {describe,expect,it} from "vitest";
import {safeErrorMessage} from "@/features/ai/error-message";
import {VOICE_ERROR_MESSAGES} from "@/features/voice/errors";
describe("safe actionable client errors",()=>{
 it("accepts only recognized server messages",async()=>{expect(await safeErrorMessage(new Response(JSON.stringify({error:VOICE_ERROR_MESSAGES.provider_rate_limit})),VOICE_ERROR_MESSAGES,"fallback")).toBe(VOICE_ERROR_MESSAGES.provider_rate_limit);});
 it("discards raw or malformed errors and extra fields",async()=>{for(const body of ['{"error":"raw key or source text"}','{broken',JSON.stringify({error:VOICE_ERROR_MESSAGES.provider_failed,raw:"private"})])expect(await safeErrorMessage(new Response(body),VOICE_ERROR_MESSAGES,"fallback")).toBe("fallback");});
});
