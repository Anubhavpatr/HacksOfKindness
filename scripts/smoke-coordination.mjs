import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { getConnectionConfig } from "../src/db/config.ts";
const base=new URL(process.env.RELAY_SMOKE_BASE_URL || "http://invalid.invalid");
if(process.env.RELAY_COORDINATION_SMOKE!=="1"||process.env.RELAY_SMOKE_SERVER_VERIFIED!=="1"||base.protocol!=="http:"||base.hostname!=="127.0.0.1"||base.port!=="3004"||base.pathname!=="/"||base.search||base.hash||base.username||base.password)throw new Error("Smoke requires opt-in, verified server DB configuration, and explicit http://127.0.0.1:3004 base URL.");
if(process.env.RELAY_AI_MODE!=="demo"||process.env.RELAY_VOICE_MODE!=="demo")throw new Error("Both provider modes must explicitly be demo.");
for(const migration of [false,true]){const c=getConnectionConfig(process.env,migration);if(c.host!=="127.0.0.1"||c.port!==55434||c.database!=="relay"||c.user!=="relay")throw new Error("Isolated integration DB required on 55434.");}
const pool=new Pool({...getConnectionConfig(process.env),max:1});
const fixtureIds=[];
async function api(path,status=200,body,method=body?"POST":"GET"){
 const response=await fetch(new URL(path,base),{method,headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,status,`${method} ${path}`);assert.equal(response.headers.get("cache-control"),"no-store");return response.json();
}
const notes=`Identification: Fictional transfer case DEMO-001.
Situation: The sending clinician requests transfer for specialist assessment.
Background: The required specialist service is unavailable at the fictional sending facility.
Assessment: The sending clinician has completed a fictional assessment.
Recommendation: Request simulated specialist review and transfer coordination.`;
async function create(){const draft=await api("/api/transfers",201,{sendingFacility:"Demo Rural Hospital",receivingFacility:"Demo Regional Medical Centre",rawHandover:`${notes}\nSmoke fixture: ${randomUUID()}`});fixtureIds.push(draft.id);const stored=await pool.query("SELECT id FROM relay.transfers WHERE id=$1",[draft.id]);assert.equal(stored.rowCount,1,"Dedicated app must use the verified isolated database");return draft;}
const payload=(draft,handover)=>({expectedDraft:{sendingFacility:draft.sendingFacility,receivingFacility:draft.receivingFacility,rawHandover:draft.rawHandover,updatedAt:draft.updatedAt},handover,reviewConfirmed:true});
try{
 const draft=await create();
 const generated=await api("/api/handover/structure",200,{rawHandover:draft.rawHandover,syntheticConfirmed:true});assert.equal(generated.mode,"demo");assert.ok(Object.values(generated.handover).every(Boolean));
 const initial=await api(`/api/coordination/${draft.id}/approve`,200,payload(draft,generated.handover));assert.equal(initial.tasks.length,3);assert.ok(initial.tasks.every(t=>t.status==="pending"));
 for(const role of ["specialist","transport","nursing"])await api(`/api/coordination/${draft.id}/tasks/${role}`,200,{decision:"accepted"});
 const ready=await api(`/api/coordination/${draft.id}`);assert.equal(ready.status,"ready");assert.deepEqual(ready.events.map(e=>e.type),["approved","task_accepted","task_accepted","task_accepted","ready"]);
 assert.deepEqual(await api(`/api/coordination/${draft.id}/tasks/nursing`,200,{decision:"accepted"}),ready);
 await api(`/api/coordination/${draft.id}/tasks/nursing`,409,{decision:"declined"});await api(`/api/transfers/${draft.id}`,404);
 const blocked=await create();await api(`/api/coordination/${blocked.id}/approve`,200,payload(blocked,generated.handover));
 await api(`/api/coordination/${blocked.id}/tasks/transport`,200,{decision:"declined"});for(const role of ["specialist","nursing"])await api(`/api/coordination/${blocked.id}/tasks/${role}`,200,{decision:"accepted"});
 const detail=await api(`/api/coordination/${blocked.id}`);assert.equal(detail.status,"coordinating");assert.ok(detail.tasks.some(t=>t.status==="declined"));assert.ok(!detail.events.some(e=>e.type==="ready"));
 const stale=await create();await api(`/api/transfers/${stale.id}`,200,{sendingFacility:stale.sendingFacility,receivingFacility:stale.receivingFacility,rawHandover:stale.rawHandover+"\nEdited fictional fixture."},"PATCH");await api(`/api/coordination/${stale.id}/approve`,409,payload(stale,generated.handover));
 console.log(JSON.stringify({result:"PASS",checks:["create","demo extraction","approval","three tasks","ready","audit","idempotency","terminal conflict","blocked decline","stale snapshot"],retainedSyntheticFixtureIds:fixtureIds}));
}finally{await pool.end();}
