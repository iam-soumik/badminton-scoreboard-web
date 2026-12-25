import * as cancellation from "./matchCancellation.js";
import * as handoverGuidance from "../components/PrimaryHandoverGuidance.js";
import test from "node:test";
import assert from "node:assert/strict";
import { subscribeToLiveMatch, scoreboardPrimaryReady, shouldWatchScoreboardLive } from "./liveMatchListener.js";
import { createTournamentDataCache, ALL_TOURNAMENT_DATA, tournamentDataReady } from "./tournamentDataCache.js";
import { createAdminLiveVerifier, adminAuthoritySignature } from "./adminLiveVerification.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { writeAudioAssignment } from "./audioAssignmentTransaction.js";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as listenerPolicy from "./liveMatchListener.js";
import * as cacheUtils from "./tournamentDataCache.js";
import * as recovery from "./durableRecovery.js";
import * as deviceAuthority from "./deviceAuthority.js";
import * as pullStage from "./pullStage.js";
import * as scoreboardView from "./scoreboardView.js";
import * as updateHooks from "./useUpdateGate.js";
import * as updateSafety from "./updateSafety.js";

test("ordinary passive Standby never registers live listener; recovery exception and Active/Primary do", () => {
  let calls = 0, stops = 0, deliveries = 0, deliver;
  const subscribe = (_, options, callback) => { assert.equal(options.includeMetadataChanges, true); calls++; deliver = callback; return () => stops++; };
  const mount = (mode, recoveryPending, tabGranted = true) => subscribeToLiveMatch({ subscribe, ref: "private", mode, recoveryPending, tabGranted, onData: () => deliveries++ });
  mount("standby", false)(); mount("standby", true, false)(); assert.equal(calls, 0);
  for (const [mode, pending] of [["primary", false], ["active", false], ["standby", true]]) {
    const cleanup = mount(mode, pending); deliver({}); cleanup(); cleanup(); deliver({});
  }
  assert.deepEqual([calls, stops, deliveries], [3, 3, 3]);
  assert.equal(shouldWatchScoreboardLive({ mode: "standby", recoveryPending: false }), false);
});

test("Phase 7 lease remains Primary-only through Pull, confirmation, demotion and tournament switch", () => {
  const watches = [], stopped = [];
  const cache = createTournamentDataCache({ listen: (id, kind, receive) => { const watch = { id, kind, receive }; watches.push(watch); return () => stopped.push(watch); } });
  let release = () => {};
  const transition = (mode, authorityMatchesDevice, primaryAssignmentPending, recoveryReady, pullStatus, id) => {
    release();
    const ready = scoreboardPrimaryReady({ device: { mode, primaryAssignmentEpoch: 2 }, authorityMatchesDevice, primaryAssignmentPending, recoveryReady, pullStatus });
    release = cache.acquire(ready ? id : null, ALL_TOURNAMENT_DATA);
  };
  transition("standby", false, false, false, "confirmed", "a");
  transition("active", false, false, true, "confirmed", "a");
  transition("primary", true, true, false, "required", "a");
  transition("primary", true, true, false, "pulled", "a");
  assert.equal(watches.length, 0);
  transition("primary", true, false, true, "confirmed", "a");
  assert.equal(watches.length, 3);
  for (const w of watches) w.receive({ records: [{ id: "a-data" }], verified: true });
  assert.equal(tournamentDataReady(cache.read("a")), true);
  // Another Phase 7 consumer shares the existing leases; no duplicate Firestore watch.
  const shared = cache.acquire("a", ALL_TOURNAMENT_DATA); assert.equal(watches.length, 3); shared();
  transition("standby", false, false, true, "confirmed", "a");
  assert.equal(stopped.length, 3); assert.equal(tournamentDataReady(cache.read("a")), false);
  watches[0].receive({ records: [{ id: "late" }], verified: true });
  assert.equal(cache.read("a").teams.records[0].id, "a-data");
  transition("primary", true, false, true, "confirmed", "b"); assert.equal(watches.length, 6);
  assert.equal(cache.read("b").teams.records.length, 0);
  for (const w of watches.slice(3)) w.receive({ records: [], verified: false });
  assert.equal(tournamentDataReady(cache.read("b")), false);
  for (const w of watches.slice(3)) w.receive({ records: [], verified: true });
  assert.equal(tournamentDataReady(cache.read("b")), true);
  cache.expect("b", "results", "new", { winner: "teamA" }); assert.equal(tournamentDataReady(cache.read("b")), false);
  release(); assert.equal(stopped.length, 6);
});

const snap = (data, metadata = {}) => ({ data: () => data, metadata: { fromCache: false, hasPendingWrites: false, ...metadata } });
test("Admin verifier rejects cached, pending and cross-tournament state; accepts verified absence", async () => {
  const states = []; let current;
  const verifier = createAdminLiveVerifier({ read: async () => current, publish: s => states.push(s), now: () => 10 });
  for (const bad of [snap({}, { fromCache: true }), snap({}, { hasPendingWrites: true }), snap({ tournamentId: "b" })]) {
    current = bad; assert.equal(await verifier.verify("a"), null); assert.equal(states.at(-1).status, "error");
  }
  current = snap(undefined); assert.deepEqual(await verifier.verify("a"), { tournamentId: "a", data: {}, verified: true, status: "ready", verifiedAt: 10 });
});
test("Admin one-shot verification ignores outstanding reads after scope change or unmount", async () => {
  const states = [], resolvers = [];
  const verifier = createAdminLiveVerifier({ read: () => new Promise(resolve => resolvers.push(resolve)), publish: s => states.push(s) });
  const a = verifier.verify("a"), b = verifier.verify("b"); resolvers[1](snap({ tournamentId: "b" })); await b;
  resolvers[0](snap({ tournamentId: "a" })); assert.equal(await a, null); assert.equal(states.at(-1).tournamentId, "b");
  const c = verifier.verify("c"); verifier.cancel(); resolvers[2](snap({ tournamentId: "c" })); assert.equal(await c, null);
  assert.equal(states.at(-1).status, "loading");
});
test("Admin refresh signature changes on authority/mode, not heartbeat, nickname or list order", () => {
  const a = { id: "a", mode: "standby", lastHeartbeat: 1 }, b = { id: "b", mode: "primary", authorityEpoch: 1 };
  assert.equal(adminAuthoritySignature([a,b]), adminAuthoritySignature([b,{ ...a, lastHeartbeat: 2, nickName: "changed" }]));
  assert.notEqual(adminAuthoritySignature([a,b]), adminAuthoritySignature([a,{ ...b, authorityEpoch: 2 }]));
  assert.notEqual(adminAuthoritySignature([a,b]), adminAuthoritySignature([{ ...a, mode: "active" },b]));
});
test("Pull rejects mismatched revision or tournament identity", () => {
  assert.throws(() => validatePullServerData({ tournamentId: "a", serverData: { revision: 3, gameState: { revision: 2, matchStatus: "idle" } } }), /revision/);
  assert.throws(() => validatePullServerData({ tournamentId: "a", serverData: { gameState: { tournamentId: "b", matchStatus: "idle" } } }), /different tournament/);
});
test("Audio transaction refuses changed owner revision after Admin verification", async () => {
  const reads = { actor: { permissions: ["admin"], userId: "u" }, active: { tournamentId: "a" }, live: { audioAssignment: { revision: 4 } } };
  const tx = { get: async ref => snap(reads[ref]), set: () => assert.fail("stale transfer must not write") };
  await assert.rejects(writeAudioAssignment({ tx, actorRef: "actor", activeRef: "active", liveRef: "live", actorId: "admin", targetId: "p", uid: "u", tournamentId: "a", expectedAssignmentRevision: 3 }), /Audio assignment changed/);
});

test("actual ScoreboardScreen renders passive Standby instead of stale court and disables Phase 7 lease", () => {
  // Render actual JSX with isolated adapters. No browser, Firebase, timers or
  // effects are involved; the live SDK transition test exercises the listener.
  const source=readFileSync(new URL("../pages/ScoreboardScreen.jsx",import.meta.url),"utf8");
  const code=transformSync(source,{loader:"jsx",jsx:"automatic",format:"cjs"}).code;
  const require=createRequire(import.meta.url), module={exports:{}}, leases=[];
  const tournament={id:"outdoor",name:"Outdoor",_serverVerified:true};
  const game={matchStatus:"live",revision:999,score:{teamA:12,teamB:9},prematch:{tournamentMatchId:"old"}};
  const mocks={
    "react":react,"react-redux":{useSelector:selector=>selector({game}),useDispatch:()=>()=>{}},
    "../utils/tournament":{useActiveTournament:()=>tournament,useActiveTournamentError:()=>null},
    "../utils/device":{getDeviceId:()=>"standby-device"},"../utils/useMatchAudio":{useMatchAudio:()=>({selected:false,receive(){},invalidate(){}})},
    "../utils/matchCancellation":cancellation,
    "../utils/liveMatchListener":listenerPolicy,"../utils/tournamentDataCache":cacheUtils,"../utils/durableRecovery":recovery,
    "../utils/deviceAuthority":deviceAuthority,"../utils/pullStage":pullStage,"../utils/scoreboardView":scoreboardView,
    "../utils/useUpdateGate":updateHooks,"../utils/updateSafety":updateSafety,
    "../utils/useTournamentData":{useTournamentData:(id,kinds,enabled)=>{leases.push({id,kinds,enabled});return {data:{},cache:{}};}},
    "../components/PrimaryHandoverGuidance.js":handoverGuidance,
    "../components/ActiveTournamentBanner":{default:()=>react.createElement("p",null,"Outdoor")},
    "../components/ScoreboardLayout":{default:()=>{throw Error("Stale court must not be rendered on Standby");}},
  };
  new Function("require","module","exports",code)(name=>{
    if(Object.hasOwn(mocks,name))return name.startsWith("../components/")?{__esModule:true,...mocks[name]}:mocks[name];
    if(name.startsWith("../components/"))return {__esModule:true,default:()=>null};
    if(name.startsWith("firebase")||name.startsWith("../"))return {};
    return require(name);
  },module,module.exports);
  const html=renderToStaticMarkup(react.createElement(module.exports.default,{device:{mode:"standby",permissions:["referee"],_serverVerified:true},tabGranted:true,recoveryScope:{projectId:"demo",userId:"u",deviceId:"standby-device"}}));
  assert.match(html,/Standby Mode/);assert.match(html,/Outdoor/);assert.match(html,/Continuous score synchronization is inactive/);
  assert.doesNotMatch(html,/999|12-9/);assert.deepEqual(leases,[{id:"outdoor",kinds:ALL_TOURNAMENT_DATA,enabled:false}]);
});
