import { describe,expect,it } from "vitest";
import { coordinationProgress,canRespond } from "@/features/workspace/progress";
import { detailResponseSchema } from "@/features/workspace/responses";
import type { CoordinationDetail } from "@/features/coordination/contracts";
const detail=(statuses:string[],status="coordinating")=>({status,tasks:statuses.map(status=>({status}))} as CoordinationDetail);
describe("recipient and progress state",()=>{
 it("derives accepted progress and blocked state from tasks",()=>{expect(coordinationProgress(detail(["accepted","pending","accepted"]))).toEqual({accepted:2,blocked:false,ready:false});expect(coordinationProgress(detail(["accepted","declined","accepted"]))).toEqual({accepted:2,blocked:true,ready:false});expect(coordinationProgress(detail(["accepted","accepted","accepted"],"ready"))).toEqual({accepted:3,blocked:false,ready:true});});
 it("allows only fresh pending tasks with a certain outcome",()=>{expect(canRespond("pending",false,false,false)).toBe(true);for(const status of ["accepted","declined"])expect(canRespond(status,false,false,false)).toBe(false);expect(canRespond("pending",true,false,false)).toBe(false);expect(canRespond("pending",false,true,false)).toBe(false);expect(canRespond("pending",false,false,true)).toBe(false);});
 it("rejects malformed detail responses",()=>{expect(detailResponseSchema.safeParse({tasks:[]}).success).toBe(false);});
});
