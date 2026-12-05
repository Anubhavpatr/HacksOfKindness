import {describe,expect,it} from "vitest";
import { isCrossOriginWrite } from "@/features/http/origin";
const request=(origin:string|null,host="127.0.0.1:3004",site="same-origin",url="http://localhost:3004/api/transfers")=>new Request(url,{headers:{...(origin!==null?{origin}:{}),host,"sec-fetch-site":site}});
describe("request origin compatibility",()=>{
 it("accepts exact origins and Next's loopback URL alias with matching Host",()=>{expect(isCrossOriginWrite(request("http://localhost:3004"))).toBe(false);expect(isCrossOriginWrite(request("http://127.0.0.1:3004"))).toBe(false);expect(isCrossOriginWrite(request(null))).toBe(false);});
 it("rejects external origins, scheme/port mismatches, empty/null origins and cross-site requests",()=>{for(const origin of ["https://outside.example","https://127.0.0.1:3004","http://127.0.0.1:3005","","null"])expect(isCrossOriginWrite(request(origin))).toBe(true);expect(isCrossOriginWrite(request("http://127.0.0.1:3004","127.0.0.1:3004","cross-site"))).toBe(true);});
 it("does not trust arbitrary or missing Host values or remote request URLs",()=>{expect(isCrossOriginWrite(request("http://outside.example","outside.example"))).toBe(true);expect(isCrossOriginWrite(request("http://127.0.0.1:3004",""))).toBe(true);expect(isCrossOriginWrite(request("http://127.0.0.1:3004","127.0.0.1:3004","same-origin","http://service.example:3004/api"))).toBe(true);});
});
