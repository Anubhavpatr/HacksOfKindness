import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { coordinationResponse, readDecision, readApproval } from "@/features/coordination/http";
import { MAX_APPROVAL_BYTES, MAX_DECISION_BYTES } from "@/features/coordination/validation";
import { CoordinationError, COORDINATION_ERROR_STATUS } from "@/features/coordination/errors";
const req = (body: BodyInit | null = JSON.stringify({decision:"accepted"}), headers = {}) => new Request("http://127.0.0.1/api/coordination", {method:"POST",body,headers:{"content-type":"application/json",...headers}});
afterEach(()=>vi.useRealTimers());
async function check(request: Request, status: number, approval=false) {
 const response=await coordinationResponse<unknown>(()=>approval?readApproval(request):readDecision(request));
 expect(response.status).toBe(status); expect(response.headers.get("cache-control")).toBe("no-store");
 expect(Object.keys(await response.json())).toEqual(["error"]);
}
describe("coordination HTTP boundary",()=>{
 it("accepts JSON charset and returns no-store",async()=>{ const response=await coordinationResponse(()=>readDecision(req(undefined,{"content-type":"application/json; charset=utf-8"})));expect(response.status).toBe(200);expect(await response.json()).toEqual({decision:"accepted"});expect(response.headers.get("cache-control")).toBe("no-store"); });
 it.each([{origin:"https://outside.example"},{origin:"null"},{origin:""},{"sec-fetch-site":"cross-site"}])("rejects cross-origin writes",async headers=>check(req(undefined,headers),403));
 it("rejects types, malformed JSON, UTF8, absent bodies and extra fields",async()=>{await check(req(undefined,{"content-type":"text/plain"}),415);for(const body of ["{bad",new Uint8Array([255]),null,JSON.stringify({decision:"accepted",extra:true})])await check(req(body),400);});
 it("bounds both declared and actual bytes",async()=>{for(const [limit,approval] of [[MAX_APPROVAL_BYTES,true],[MAX_DECISION_BYTES,false]] as const){await check(req("{}",{"content-length":String(limit+1)}),413,approval);await check(req("x".repeat(limit+1),{"content-length":"1"}),413,approval);}});
 it("times out stalled streams",async()=>{vi.useFakeTimers();const request=new Request("http://127.0.0.1/api/coordination",{method:"POST",body:new ReadableStream(),duplex:"half",headers:{"content-type":"application/json"}} as RequestInit);const pending=check(request,408);await vi.advanceTimersByTimeAsync(10000);await pending;});
 it("sanitizes unexpected database errors",async()=>{const response=await coordinationResponse(async()=>{throw new Error("SQL password fictional raw notes");});expect(response.status).toBe(503);expect(await response.json()).toEqual({error:"Coordination is temporarily unavailable. Please try again."});});
 it("preserves domain status mappings",async()=>{for(const [code,status] of Object.entries(COORDINATION_ERROR_STATUS)){const response=await coordinationResponse(async()=>{throw new CoordinationError(code as keyof typeof COORDINATION_ERROR_STATUS);});expect(response.status).toBe(status);expect(Object.keys(await response.json())).toEqual(["error"]);}});
});
