import { describe, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/db/client",()=>({getDb:()=>{throw new Error("SQL secret credentials");}}));
import { approveTransfer, respondToTask, listCoordinationTransfers, getCoordinationDetail } from "@/features/coordination/service";
const id="00000000-0000-4000-8000-000000000001";
describe("coordination service boundary",()=>{
 it("validates before database access",async()=>{await expect(approveTransfer(id,{})).rejects.toMatchObject({code:"invalid"});await expect(respondToTask(id,"bad",{decision:"accepted"})).rejects.toMatchObject({code:"invalid"});await expect(getCoordinationDetail("bad")).rejects.toMatchObject({code:"invalid"});});
 it("discards database exceptions and causes",async()=>{for(const operation of [listCoordinationTransfers,()=>getCoordinationDetail(id),()=>respondToTask(id,"nursing",{decision:"accepted"})]){const error=await operation().catch(e=>e);expect(error).toMatchObject({code:"unavailable"});expect(error).not.toHaveProperty("cause");expect(String(error)).not.toContain("secret");}});
});
