import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signOmniSessionToken } from "./google.ts";
import { reserveOmniAllowance, OMNI_ALLOWANCE_LIMITS } from "./allowances.ts";
import { guardApiRequest, resetApiGuardForTests } from "./apiGuard.ts";
const user={sub:"u1",email:"a@example.com"};
describe("phase1 session",()=>{
 it("never signs with public or short secrets",async()=>{
  assert.equal(await signOmniSessionToken(user,{GOOGLE_CLIENT_ID:"public-client-id-12345678901234567890"}),null);
  assert.equal(await signOmniSessionToken(user,{SESSION_SECRET:"short"}),null);
  assert.ok(await signOmniSessionToken(user,{SESSION_SECRET:"s".repeat(32)}));
  assert.ok(await signOmniSessionToken(user,{WEBSITE_QUOTA_SECRET:"w".repeat(32)}));
 });
});
describe("phase1 allowances",()=>{
 it("config limits",()=>{assert.deepEqual(OMNI_ALLOWANCE_LIMITS,{images:30,video:2,chat:200});});
 it("fails closed without Supabase",async()=>{
  const r=await reserveOmniAllowance({},"u1","video","test",fetch,"k1");
  assert.equal(r.ok,false);
 });
 it("calls RPC with idempotency",async()=>{
  let body:any; const fake=async(_u:any,init:any)=>{body=JSON.parse(init.body);return new Response(JSON.stringify([{allowed:true,images_remaining:29,images_limit:30,video_remaining:2,video_limit:2,chat_remaining:200,chat_limit:200,next_refill_at:null}]),{status:200});};
  const r=await reserveOmniAllowance({SUPABASE_URL:"https://x.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"svc"},"u1","images","test",fake as any,"k2");
  assert.equal(r.ok,true); assert.equal(body.p_idempotency_key,"u1:images:k2");
 });
});
describe("phase1 guard",()=>{
 it("origin, auth, size, guest limit",()=>{
  resetApiGuardForTests();
  assert.equal(guardApiRequest({path:"/api/chat",method:"POST",origin:null,contentLength:10,userId:null,ip:"1.1.1.1",now:0})?.status,403);
  assert.equal(guardApiRequest({path:"/api/plugins/browser",method:"POST",origin:"https://x",contentLength:10,userId:null,ip:"1.1.1.1",now:0})?.status,401);
  assert.equal(guardApiRequest({path:"/api/websites/generate",method:"POST",origin:"https://x",contentLength:10,userId:null,ip:"1.1.1.1",now:0})?.status,401);
  assert.equal(guardApiRequest({path:"/api/tts",method:"POST",origin:"https://x",contentLength:999999,userId:null,ip:"1.1.1.1",now:0})?.status,413);
  for(let i=0;i<30;i++) assert.equal(guardApiRequest({path:"/api/chat",method:"POST",origin:"https://x",contentLength:10,userId:null,ip:"2.2.2.2",now:0}),null);
  assert.equal(guardApiRequest({path:"/api/chat",method:"POST",origin:"https://x",contentLength:10,userId:null,ip:"2.2.2.2",now:0})?.status,429);
 });
});
