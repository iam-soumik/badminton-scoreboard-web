import test from "node:test";
import assert from "node:assert/strict";
import { audioPreferenceKey, createAudioPreference } from "./audioPreference.js";
import { createAudioController, localAudioEligible } from "./audioManagement.js";

const identity = { projectId: "production", userId: "referee", deviceId: "browser-device" };
function browser() {
  const values = new Map(), listeners = new Set();
  let writes = 0;
  const storage = () => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key,value) => { writes++; values.set(key,value); },
  });
  const eventTarget = {
    addEventListener(type,fn) { assert.equal(type,"storage"); listeners.add(fn); },
    removeEventListener(type,fn) { assert.equal(type,"storage"); listeners.delete(fn); },
  };
  return { storage, eventTarget, get writes(){return writes;}, get listeners(){return listeners.size;},
    notify(key, newValue) { for(const fn of listeners) fn({key,newValue}); }, preference(scope=identity) {return createAudioPreference(scope,{storage,eventTarget});} };
}
test("10L default OFF without writes; explicit ON and OFF persist across refresh, restart, sign-in and match/tournament settings", () => {
  const f=browser(); const p=f.preference(); assert.equal(p.enabled,false); assert.equal(f.writes,0);
  assert.equal(p.set(true),true); assert.equal(f.writes,1);
  for(const context of [{},{tournamentId:"outdoor"},{tournamentId:"indoor",mode:"primary"},{mode:"standby",build:"new"}]) {
    const next=f.preference({...identity,...context}); assert.equal(next.enabled,true); assert.equal(next.refresh(),true);
  }
  assert.equal(f.writes,1); assert.equal(f.preference().set(false),false); assert.equal(f.preference().enabled,false); assert.equal(f.writes,2);
});
test("10L preference isolates accounts, environments, device IDs and separate browser profiles", () => {
  const f=browser(); f.preference().set(true);
  for(const scope of [{...identity,userId:"viewer"},{...identity,deviceId:"different-device"},{...identity,projectId:"emulator"}]) {
    assert.notEqual(audioPreferenceKey(scope),audioPreferenceKey(identity)); assert.equal(f.preference(scope).enabled,false);
  }
  assert.equal(browser().preference().enabled,false); assert.equal(f.preference().enabled,true);
});
test("10L local storage events synchronize preference; delayed events cannot overwrite latest value; unsubscribe on exit", () => {
  const f=browser(), owning=f.preference(), secondary=f.preference(); const observed=[];
  const cleanup=owning.watch((on,error)=>observed.push([on,error])); assert.equal(f.listeners,1);
  secondary.set(false); f.notify(secondary.key,"off"); assert.equal(owning.enabled,false);
  secondary.set(true); f.notify(secondary.key,"off"); assert.equal(owning.enabled,true);
  f.notify("unrelated","off"); assert.deepEqual(observed,[[false,""],[true,""]]);
  cleanup(); assert.equal(f.listeners,0);
});
test("10L denied storage fails muted rather than forgetting explicit OFF; failed save cannot reactivate until retry", () => {
  const denied=createAudioPreference(identity,{storage:()=>{throw Error("denied");}});
  assert.equal(denied.enabled,false); assert.match(denied.error,/storage/i);
  let fail=true, saved="on";
  const p=createAudioPreference(identity,{storage:()=>({getItem:()=>saved,setItem:(_,v)=>{if(fail)throw Error("denied");saved=v;}})});
  assert.equal(p.enabled,true); assert.equal(p.set(false),false); assert.equal(p.refresh(),false); assert.match(p.error,/could not be saved/);
  fail=false; assert.equal(p.set(false),false); assert.equal(p.error,"");
});
test("10L active and public viewer eligibility needs no exclusive assignment; passive Standby, retired, revoked and Pull-pending devices are gated", () => {
  const tournamentId="t", authority={deviceId:"p",epoch:2,tournamentId};
  const check=(device,publicView=false)=>localAudioEligible({device,authority,tournamentId,publicView});
  assert.equal(check({id:"a",mode:"active"}),true); assert.equal(check({id:"j",mode:"projector"}),true);
  assert.equal(check({id:"s",mode:"standby"}),false); assert.equal(check({id:"s",mode:"standby"},true),true);
  for(const flag of ["deleted","retired"])assert.equal(check({id:"j",mode:"projector",[flag]:true}),false);
  const p={id:"p",mode:"primary",authorityEpoch:2,primaryAssignmentEpoch:2,lastPulledAuthorityEpoch:2,manualPullConfirmedEpoch:2,authorityTournamentId:tournamentId};
  assert.equal(check(p),true); assert.equal(check({...p,requiresManualPull:true}),false); assert.equal(check({...p,authorityEpoch:1}),false);
});
test("10L two independent public devices speak fresh events, secondary tab never plays or cancels; mute persists through new match and handover",()=>{
  const spoken=[[],[]], cancelled=[0,0], clock=12345;
  const controllers=spoken.map((list,i)=>createAudioController({play:text=>list.push(text),cancel:()=>cancelled[i]++,now:()=>clock}));
  const secondary=createAudioController({play:()=>assert.fail("duplicate tab"),cancel:()=>assert.fail("secondary cancellation"),now:()=>clock});
  const frame=(rev,number=1,epoch=1)=>({data:{revision:rev,authority:{deviceId:"primary",epoch},gameState:{tournamentMatchNumber:number,prematch:{matchId:"m"+number},preparationSessionId:"prep"+number,latestAnnouncement:{revision:rev,key:"event"+number+":"+rev,text:"Rally "+rev,timestamp:clock}}},verified:true,online:true,initialized:true,tournamentId:"t",publicView:true});
  const send=(rev,number=1,epoch=1,first=true)=>{const input=frame(rev,number,epoch);controllers.forEach((c,i)=>c.observe({...input,device:{id:"j"+i,mode:"projector"},enabled:i?true:first}));secondary.observe({...input,device:{id:"j0",mode:"projector"},blocked:true});};
  send(1);send(2);send(2);assert.deepEqual(spoken,[["Rally 2"],["Rally 2"]]);
  send(2,1,1,false);assert.equal(cancelled[0],1);
  send(3,1,1,false);send(1,2,1,false);send(2,2,1,false);send(2,2,2,false);send(3,2,2,false);
  assert.deepEqual(spoken,[["Rally 2"],["Rally 2","Rally 3","Rally 2","Rally 3"]]);
  send(3,2,2,true);assert.equal(spoken[0].length,1);
  send(4,2,2,true);assert.deepEqual(spoken[0],["Rally 2","Rally 4"]);secondary.suspend();
});
