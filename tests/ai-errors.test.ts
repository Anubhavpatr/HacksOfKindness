import {describe,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {transcribeAudio} from "@/features/voice/provider";
import {extractLiveHandover} from "@/features/handover/provider";
import {VOICE_ERROR_STATUS} from "@/features/voice/errors";
import {HANDOVER_ERROR_STATUS} from "@/features/handover/errors";
const live={mode:"live" as const,apiKey:"private-fake-key",model:"mock-model"};
const audio=new File(["fictional audio"],"recording.webm",{type:"audio/webm"});
describe("safe provider error classification",()=>{
 it.each([[401,"provider_credentials"],[403,"provider_credentials"],[404,"provider_credentials"],[429,"provider_rate_limit"],[500,"provider_failed"]])("classifies HTTP %s without upstream text, retry or causes",async(status,code)=>{for(const call of [ (fetcher:typeof fetch)=>transcribeAudio(audio,live,fetcher), (fetcher:typeof fetch)=>extractLiveHandover({rawHandover:"Fictional handover.",syntheticConfirmed:true},live,fetcher)]){const fetcher=vi.fn().mockResolvedValue(new Response("private-fake-key source notes provider details",{status:Number(status)}));const error=await call(fetcher).catch(e=>e);expect(error).toMatchObject({code});expect(String(error)).not.toContain("private-fake-key");expect(String(error)).not.toContain("provider details");expect(error).not.toHaveProperty("cause");expect(fetcher).toHaveBeenCalledOnce();}expect(VOICE_ERROR_STATUS[code as keyof typeof VOICE_ERROR_STATUS]).toBe(502);expect(HANDOVER_ERROR_STATUS[code as keyof typeof HANDOVER_ERROR_STATUS]).toBe(502);});
 it.each([400,415,422])("distinguishes rejected audio HTTP %i",async status=>{await expect(transcribeAudio(audio,live,vi.fn().mockResolvedValue(new Response("raw details",{status})))).rejects.toMatchObject({code:"provider_audio"});});
 it("distinguishes malformed response from empty text",async()=>{for(const value of ["not JSON",JSON.stringify({text:42}),JSON.stringify({})])await expect(transcribeAudio(audio,live,vi.fn().mockResolvedValue(new Response(value)))).rejects.toMatchObject({code:"invalid_output"});await expect(transcribeAudio(audio,live,vi.fn().mockResolvedValue(new Response(JSON.stringify({text:"  "}))))).rejects.toMatchObject({code:"empty_transcript"});});
});
