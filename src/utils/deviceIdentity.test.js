import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers";
import { DEVICE_IDENTITY_LOCK } from "./device.js";
import { acquireRecoveryLock } from "./recoveryTabLock.js";
import { createUpdateGate } from "./updateSafety.js";
import { recoveryKey, createRecoveryJournal, unresolved } from "./durableRecovery.js";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { createAudioController, audioScope } from "./audioManagement.js";

const PROD = "badminton-tournament-nasibpur", DEMO = "demo-badminton-security-tests";
const storage = (entries = []) => { const map = new Map(entries); return { map, getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v) }; };
const key = (project,uid) => "deviceId:scope:" + JSON.stringify([project,uid]);
let tabSequence = 0;
// Independent module instances simulate separate JS contexts sharing the same
// origin storage. Node's actual Web Locks implementation arbitrates requests.
const tab = () => import(`./device.js?phase10j-tab=${++tabSequence}`);
const tick = () => new Promise(resolve => setImmediate(resolve));
const lock = async (name, beforeRelease) => {
  let release;
  const granted = await new Promise(resolve => { release = acquireRecoveryLock(navigator.locks, name, resolve, beforeRelease); });
  return { granted, release };
};

test("10J concurrent first initialization: independent tabs converge with exactly one persisted UUID", async () => {
  const shared = storage(), tabs = await Promise.all(Array.from({length: 20}, () => tab()));
  let allocated = 0;
  const ids = await Promise.all(tabs.map(t => t.bindDeviceToUser("ref", shared, () => `candidate-${++allocated}`, PROD)));
  assert.equal(allocated, 1); assert.deepEqual(new Set(ids), new Set(["candidate-1"]));
  assert.equal(shared.map.size, 1); assert.equal(shared.map.get(key(PROD,"ref")), ids[0]);
  assert.ok(tabs.every(t => t.getDeviceId() === ids[0]));
});

test("10J refresh, new window, restart, sign out/in and build upgrade retain the scoped ID and recovery key", async () => {
  const shared = storage([[key(PROD,"u"),"old-primary"]]);
  const before = recoveryKey({projectId:PROD,userId:"u",deviceId:"old-primary",tournamentId:"t"});
  for (let i=0;i<5;i++) {
    const t = await tab(); assert.equal(t.getDeviceId(), null);
    assert.equal(await t.bindDeviceToUser("u",shared,()=>assert.fail("no replacement"),PROD),"old-primary");
    assert.equal(recoveryKey({projectId:PROD,userId:"u",deviceId:t.getDeviceId(),tournamentId:"t"}),before);
    t.clearDeviceBinding(); assert.equal(t.getDeviceId(),null);
  }
  assert.equal(shared.map.size,1);
});

test("10J concurrent account switch never transfers the global legacy ID to another UID", async () => {
  const shared=storage([["deviceId","legacy"]]), [first,second,third]=await Promise.all([tab(),tab(),tab()]);
  const ids=await Promise.all([first.bindDeviceToUser("a",shared,()=>"a-new",PROD),second.bindDeviceToUser("b",shared,()=>"b-new",PROD)]);
  assert.equal(ids.filter(id=>id==="legacy").length,1);
  assert.equal(await third.bindDeviceToUser("c",shared,()=>"c-new",PROD),"c-new");
  assert.equal(shared.map.get("deviceIdOwner"),ids[0]==="legacy"?"a":"b");
  assert.equal(await first.bindDeviceToUser("a",shared,()=>assert.fail("replacement"),PROD),ids[0]);
  assert.equal(second.getDeviceId(),ids[1]);
  // A UID-specific legacy ID must not claim an unrelated unowned global ID.
  const old=storage([["deviceId","global-old"],["deviceId:uid:a","uid-specific"]]);
  assert.equal(await first.bindDeviceToUser("a",old,()=>assert.fail("replacement"),PROD),"uid-specific");
  assert.equal(old.map.has("deviceIdOwner"),false);
  assert.equal(await second.bindDeviceToUser("b",old,()=>assert.fail("replacement"),PROD),"global-old");
  assert.equal(old.map.get("deviceIdOwner"),"b");
});

test("10J isolated browser/profile/incognito stores and project environments do not share ids", async () => {
  const first=storage([["deviceId:uid:u","legacy-prod"]]), second=storage(), a=await tab(), b=await tab();
  assert.equal(await a.bindDeviceToUser("u",first,()=>"never",PROD),"legacy-prod");
  assert.equal(await b.bindDeviceToUser("u",second,()=>"profile-two",PROD),"profile-two");
  assert.equal(await a.bindDeviceToUser("u",first,()=>"demo",DEMO),"demo");
  assert.equal(await a.bindDeviceToUser("u",first,()=>"another",PROD),"legacy-prod");
  assert.equal(first.map.get("deviceId:uid:u"),"legacy-prod");
});

test("10J denied browser storage or unavailable lock fails closed, existing scoped identity can be read", async () => {
  const t=await tab(), shared=storage();
  await assert.rejects(t.bindDeviceToUser("u",shared,()=>assert.fail("unsafe allocation"),PROD,{locks:null}),/Web Locks/);
  assert.equal(shared.map.size,0);assert.equal(t.getDeviceId(),null);
  await assert.rejects(t.bindDeviceToUser("u",{getItem(){throw Error("storage disabled");}},()=>"id",PROD),/storage disabled/);
  shared.map.set(key(PROD,"u"),"existing");
  assert.equal(await t.bindDeviceToUser("u",shared,()=>assert.fail("replacement"),PROD,{locks:null}),"existing");
  shared.map.set(key(PROD,"u"),"invalid/id");
  await assert.rejects(t.bindDeviceToUser("u",shared,()=>assert.fail("replacement"),PROD),/invalid/);
});

test("10J stale authentication and cancelled pending allocation cannot replace the current binding", async () => {
  const t=await tab(), shared=storage(), abort=new AbortController();
  let unblock; const held=navigator.locks.request(DEVICE_IDENTITY_LOCK,()=>new Promise(resolve=>{unblock=resolve;}));
  while(!unblock)await tick();
  const pending=t.bindDeviceToUser("old",shared,()=>assert.fail("cancelled allocation"),PROD,{signal:abort.signal});
  const rejected=assert.rejects(pending);abort.abort();await rejected;unblock();await held;
  assert.equal(await t.bindDeviceToUser("new",shared,()=>"current",PROD),"current");
  await assert.rejects(t.bindDeviceToUser("old",shared,()=>assert.fail("stale"),PROD,{isCurrent:()=>false}),/cancelled/);
  assert.equal(t.getDeviceId(),"current");assert.equal(shared.map.has(key(PROD,"old")),false);
});

test("10J one scoring owner, inactive close cannot release it, explicit reload only after in-flight operations settle", async () => {
  const shared=storage(), a=await tab(), b=await tab();
  const [id,duplicate]=await Promise.all([a.bindDeviceToUser("u",shared,()=>"one",DEMO),b.bindDeviceToUser("u",shared,()=>"two",DEMO)]);
  const gate=createUpdateGate(), end=gate.begin("live synchronization");
  let drain=0; const name=JSON.stringify([DEMO,id]);
  const first=await lock(name,async()=>{await gate.whenOperationsIdle();drain++;});
  const second=await lock(JSON.stringify([DEMO,duplicate]),()=>assert.fail("inactive tab drain"));
  assert.equal(first.granted,true);assert.equal(second.granted,false);second.release();
  const third=await lock(name);assert.equal(third.granted,false);third.release();
  first.release();await tick();assert.equal(drain,0);
  const waiting=await lock(name);assert.equal(waiting.granted,false);waiting.release();end();await tick();await tick();
  const next=await lock(name);assert.equal(drain,1);assert.equal(next.granted,true);next.release();
});

test("10J durable pending recovery stays under the same identity across a session restart", async () => {
  const shared=storage(), a=await tab(), b=await tab();
  const id=await a.bindDeviceToUser("u",shared,()=>"primary",DEMO), scope={projectId:DEMO,userId:"u",deviceId:id,tournamentId:"t"};
  const records=new Map(), disk={get:async k=>records.get(k),put:async r=>records.set(r.key,structuredClone(r)),delete:async k=>records.delete(k)};
  const e=createScoringEngine(); e.loadPrematchData({matchId:"QF1",tournamentMatchId:"QF1",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["a","b"]},teamB:{name:"B",players:["c","d"]}});e.startMatch();
  const j=createRecoveryJournal(scope,{storage:disk});j.initialize(e.getState(),3,e.getState(),true);e.addPoint("left");j.capture(e.getState());await j.flush();
  a.clearDeviceBinding();const next=await b.bindDeviceToUser("u",shared,()=>assert.fail("replacement"),DEMO);
  const restored=await createRecoveryJournal({...scope,deviceId:next},{storage:disk}).load();
  assert.ok(unresolved(restored));assert.equal(restored.game.rallyHistory.length,1);assert.equal(restored.epoch,3);assert.equal(records.size,1);
});

test("10J secondary audio controller neither plays nor cancels the active tab's announcement", () => {
  const e=createScoringEngine();e.loadPrematchData({matchId:"QF1",tournamentMatchId:"QF1",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["a","b"]},teamB:{name:"B",players:["c","d"]}});e.startMatch();
  const game=e.getState(), tournamentId="t", device={id:"same",mode:"projector",permissions:["viewer"],_serverVerified:true};
  const play=[],cancel=[];const owner=createAudioController({play:t=>play.push(t),cancel:()=>cancel.push("owner")}), secondary=createAudioController({play:()=>assert.fail("duplicate audio"),cancel:()=>assert.fail("inactive cancellation")});
  const assignment={deviceId:"same",mode:"projector",tournamentId,scope:audioScope(game),revision:1};
  const frame={data:{gameState:game,audioAssignment:assignment,revision:game.revision},verified:true,initialized:true,online:true,device,tournamentId};
  assert.equal(owner.observe(frame),true);assert.equal(secondary.observe({...frame,blocked:true}),false);assert.equal(owner.manual("one"),true);assert.equal(secondary.manual("two"),false);secondary.suspend();assert.deepEqual(play,["one"]);assert.deepEqual(cancel,[]);
});

test("10J application wiring waits for identity and ownership, preserves read-only guards and owner-only background work", () => {
  const app=readFileSync(new URL("../App.jsx",import.meta.url),"utf8"), device=readFileSync(new URL("../redux/hooks/useDeviceStatus.js",import.meta.url),"utf8"), score=readFileSync(new URL("../pages/ScoreboardScreen.jsx",import.meta.url),"utf8"), projector=readFileSync(new URL("../pages/ProjectorView.jsx",import.meta.url),"utf8");
  assert.match(app,/await bindDeviceToUser[\s\S]*?identity\?\.id\) return <AuthorizedApp/);
  assert.match(device,/tabGranted === null\) return/);assert.match(device,/allowMetadataRefresh: \(\) => lock\.current === true/);
  assert.match(score,/if \(!recoveryKeyValue \|\| tabGranted !== true\) return/);
  assert.match(score,/if \(tabGranted !== true\) return;\s*let closed = false;\s*const sync/);
  assert.match(score,/tabGranted === true &&\s*game\.matchStatus === "live"/);
  assert.match(score,/if \(tabGranted !== true \|\| device\?\.mode === "standby" \|\| !hydrated/);
  assert.match(score,/blocked: tabGranted !== true/);assert.match(projector,/useMatchAudio\(\{[^}]*tabGranted/);
  assert.match(score,/!sessionActive\.current \|\| !journalRef\.current\) return;\s*dispatch\(undo\(\)\)/);
});
