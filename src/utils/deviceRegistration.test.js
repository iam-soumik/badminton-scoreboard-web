import { test } from "node:test";
import { setImmediate } from "node:timers";
import assert from "node:assert/strict";
import { startDeviceBootstrap, registerApprovedDevice } from "./deviceRegistration.js";
import { bindDeviceToUser, getDeviceId, clearDeviceBinding } from "./device.js";
import { recoveryKey } from "./durableRecovery.js";
import { verifiedTournamentLiveData } from "./audioManagement.js";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const snap=(uid="u",deviceId="d",fromCache=false)=>({exists:()=>true,data:()=>({userId:uid,deviceId,mode:"standby"}),metadata:{fromCache,hasPendingWrites:false}});
function harness(register=async()=>{}, timeoutMs=1000){
  const states=[];let subscriptions=0,unsubscriptions=0,notify;
  const args={uid:"u",deviceId:"d",register,subscribe:(next)=>{subscriptions++;notify=next;return()=>{unsubscriptions++;};},onState:s=>states.push(s),timeoutMs};
  return {args,states,notify:s=>notify(s),counts:()=>[subscriptions,unsubscriptions]};
}
test("bootstrap waits for registration, then a single verified owned snapshot",async()=>{
  let finish;const h=harness(()=>new Promise(resolve=>{finish=resolve;}));const stop=startDeviceBootstrap(h.args);
  await tick();assert.deepEqual(h.counts(),[0,0]);finish();await tick();assert.deepEqual(h.counts(),[1,0]);
  h.notify(snap("u","d",true));assert.equal(h.states.at(-1).status,"initializing");
  h.notify(snap());assert.equal(h.states.at(-1).status,"ready");assert.equal(h.states.at(-1).device._serverVerified,true);
  h.notify(snap("u","d",true));assert.equal(h.states.at(-1).device._serverVerified,false);stop();assert.deepEqual(h.counts(),[1,1]);
});
test("Strict Mode discarded setup does not register or subscribe twice",async()=>{
  let calls=0;const h=harness(async()=>{calls++;});startDeviceBootstrap(h.args)();const stop=startDeviceBootstrap(h.args);await tick();
  assert.equal(calls,1);assert.deepEqual(h.counts(),[1,0]);h.notify(snap());stop();assert.deepEqual(h.counts(),[1,1]);
});
test("permission, ownership and network errors stop waiting; retry is explicit",async()=>{
  for(const [code,status] of [["permission-denied","permission-denied"],["device-ownership-mismatch","ownership-mismatch"],["unavailable","connection-failed"],["unknown","failed"]]){
    let calls=0;const h=harness(async()=>{if(++calls===1)throw Object.assign(Error("sensitive internal error"),{code});});
    startDeviceBootstrap(h.args);await tick();assert.equal(h.states.at(-1).status,status);assert.doesNotMatch(h.states.at(-1).message,/sensitive/);assert.deepEqual(h.counts(),[0,0]);await tick();assert.equal(calls,1);
    const stop=startDeviceBootstrap(h.args);await tick();h.notify(snap());assert.equal(h.states.at(-1).status,"ready");stop();assert.equal(calls,2);
  }
});
test("stalled registration exits loading and ignores a late completion",async()=>{
  let finish;const h=harness(()=>new Promise(resolve=>{finish=resolve;}),5);startDeviceBootstrap(h.args);await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(h.states.at(-1).status,"connection-failed");finish();await tick();assert.deepEqual(h.counts(),[0,0]);
});
test("foreign listener snapshot never grants device readiness",async()=>{
  const h=harness();startDeviceBootstrap(h.args);await tick();h.notify(snap("other"));assert.equal(h.states.at(-1).status,"ownership-mismatch");assert.deepEqual(h.counts(),[1,1]);
});
test("unapproved or cancelled bootstrap never calls Firestore",async()=>{
  await assert.rejects(registerApprovedDevice({uid:"u",deviceId:"d",roles:[],db:null}),{code:"permission-denied"});
  await assert.rejects(registerApprovedDevice({uid:"u",deviceId:"d",roles:["admin"],db:null,isCurrent:()=>false}),{code:"aborted"});
});
test("project and UID scoped identities preserve production journal keys and never reuse legacy identity in emulator",async()=>{
  const data=new Map([["deviceId","legacy-prod"],["deviceIdOwner","u"],["deviceId:uid:u","legacy-prod"]]);
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
  const prod="badminton-tournament-nasibpur",demo="demo-badminton-security";
  const oldScope={projectId:prod,userId:"u",deviceId:"legacy-prod",tournamentId:"t"};const oldKey=recoveryKey(oldScope);
  assert.equal(await bindDeviceToUser("u",storage,()=>"unexpected",prod),"legacy-prod");
  assert.equal(await bindDeviceToUser("u",storage,()=>"local-demo",demo),"local-demo");assert.equal(getDeviceId(),"local-demo");assert.equal(data.get("deviceId"),"legacy-prod");
  assert.equal(await bindDeviceToUser("v",storage,()=>"other-demo",demo),"other-demo");
  assert.equal(await bindDeviceToUser("u",storage,()=>"unexpected",demo),"local-demo");
  assert.equal(await bindDeviceToUser("u",storage,()=>"unexpected",prod),"legacy-prod");assert.equal(recoveryKey({...oldScope,deviceId:getDeviceId()}),oldKey);clearDeviceBinding();
});

test("Admin dashboard tolerates empty tournament, null and obsolete live snapshots",()=>{
  assert.equal(verifiedTournamentLiveData(null,undefined),null);
  assert.equal(verifiedTournamentLiveData(null,"t"),null);
  assert.equal(verifiedTournamentLiveData({tournamentId:"old",verified:true,data:{revision:1}},"t"),null);
  assert.equal(verifiedTournamentLiveData({tournamentId:"t",verified:false,data:{}},"t"),null);
  assert.deepEqual(verifiedTournamentLiveData({tournamentId:"t",verified:true,data:{revision:2}},"t"),{revision:2});
});