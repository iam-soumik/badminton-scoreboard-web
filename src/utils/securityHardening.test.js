import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRoles, permissionsFor, canOpenScreen } from "./rolePolicy.js";
import { bindDeviceToUser } from "./device.js";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { projectLive, projectResult, writeProjectedLive } from "./publicProjections.js";
import { buildMatchResultPayload } from "./utility.js";
import { newestAnnouncement } from "./audioManagement.js";
import { estimateHistoryBytes } from "./historyDocumentSize.js";
import { writeHistoryResult, removeHistoryResult } from "./historyResultTransaction.js";

const roleCases = [
  [[], false, false], [["viewer"], false, false],
  [["admin"], true, false], [["referee"], false, true], [["admin","referee"], true, true],
];
for (const [roles, admin, referee] of roleCases) test("trusted roles: " + (roles.join(",") || "unapproved"), () => {
  const p = permissionsFor(resolveRoles({ roles }));
  assert.equal(p.admin, admin); assert.equal(p.referee, referee);
  assert.equal(canOpenScreen("admin", p), admin);
  assert.equal(canOpenScreen("tournaments", p), admin);
  assert.equal(canOpenScreen("teams", p), admin || referee);
  assert.equal(canOpenScreen("match-history", p), admin || referee);
  assert.equal(canOpenScreen("create-match", p), admin || referee);
  assert.equal(canOpenScreen("local-recovery", p), referee);
  assert.equal(canOpenScreen("results", p), roles.length > 0);
});
test("disabled, legacy, malformed and unknown roles are not permissions", () => {
  for (const value of [undefined, {role:"admin"}, {roles:"admin"}, {roles:["admin","root"]}, {roles:["admin"],disabled:true}]) assert.deepEqual(resolveRoles(value), []);
});
test("device identity and recovery scope are separated on account changes", async () => {
  const entries = new Map([["deviceId","original"]]);
  const storage = { getItem: key => entries.get(key), setItem: (key,value) => entries.set(key,value) };
  assert.equal(await bindDeviceToUser("first",storage,()=> "new"), "original");
  assert.equal(await bindDeviceToUser("second",storage,()=> "new"), "new");
  assert.equal(await bindDeviceToUser("first",storage,()=> "other"), "original");
});

function match(format) {
  const e = createScoringEngine();
  e.loadPrematchData({ matchId:"QF1", tournamentMatchId:"QF1", matchLabel:"QF1", round:"QF", teamAId:"A", teamBId:"B", teamA:{name:"A",players:["A1","A2"]}, teamB:{name:"B",players:["B1","B2"]}, gameFormat:format });
  e.startMatch();
  return e;
}
function score(e,t) { e.addPoint(e.getState().courtSides.left === t ? "left" : "right"); }
function maxMatch(format) {
  const e = match(format), cap = format === 15 ? 21 : 30;
  for (const winner of ["teamA","teamB","teamA"]) {
    if (!e.getState().started) { e.clearLastSetResult(); e.startMatch(); }
    for(let i=0;i<cap-1;i++){ score(e,"teamA"); if(e.getState().thirdGameSwapPending)e.confirmThirdSetSwap(); score(e,"teamB"); if(e.getState().thirdGameSwapPending)e.confirmThirdSetSwap(); }
    score(e,winner);
  }
  return e.getState();
}
for(const format of [15,21]) test("maximum history stays private while public projection preserves court: " + format, () => {
  const game = maxMatch(format);
  assert.equal(game.rallyHistory.length, format === 15 ? 123 : 177);
  assert.equal(game.gameInitialStates.length, 3);
  const full = {gameState:game, revision:game.revision, tournamentId:"t"};
  const pub=projectLive(full);
  assert.deepEqual(pub.gameState.players, game.players);
  assert.deepEqual(pub.gameState.score, game.score);
  assert.deepEqual(pub.gameState.courtSides, game.courtSides);
  for(const k of ["history","rallyHistory","gameInitialStates","rallyRoster","syncAuthorityEpoch"]) assert.equal(Object.hasOwn(pub.gameState,k),false);
  assert.equal(newestAnnouncement(pub.gameState, -1).text, newestAnnouncement(game,-1).text);
  assert.equal(newestAnnouncement(pub.gameState, game.revision),null);
  const result = buildMatchResultPayload(game,null), summary=projectResult(result);
  assert.deepEqual(summary.setResults,result.setResults);
  assert.equal(Object.hasOwn(summary,"rallyHistory"),false);
  assert.equal(Object.hasOwn(summary,"gameInitialStates"),false);
  assert.ok(estimateHistoryBytes(pub)<5000);
  assert.ok(estimateHistoryBytes(summary)<3000);
  console.log("Phase 4A sizes",format, {full:estimateHistoryBytes(full),public:estimateHistoryBytes(pub),result:estimateHistoryBytes(result),summary:estimateHistoryBytes(summary)});
});
test("live publication atomically writes authority, state and private-free projection", () => {
  const calls=[];
  const game=match(15).getState(), patch={gameState:game,revision:game.revision,tournamentId:"t"};
  writeProjectedLive({set:(...x)=>calls.push(x)},"full","public",{authority:{deviceId:"d",epoch:1}},patch);
  assert.equal(calls.length,2);
  assert.equal(calls[0][0],"full");
  assert.deepEqual(calls[1][1],projectLive({...patch,authority:{deviceId:"d",epoch:1}}));
  assert.equal(calls[1].length,2,"public projection must replace old fields");
});
test("permanent result and summary are written and deleted in one transaction", async () => {
  const calls=[], tx={set:(...x)=>calls.push(["set",...x]),delete:(ref)=>calls.push(["delete",ref]),get:async()=>({exists:()=>false,data:()=>undefined})};
  const game=maxMatch(15),payload=buildMatchResultPayload(game,null),authority={deviceId:"d",epoch:1};
  const params={transaction:tx,resultRef:"private",summaryRef:"public",tournamentId:"t",deviceId:"d",expectedEpoch:1,validateAuthority:async()=>({authority,liveGame:game})};
  await writeHistoryResult({...params,payload,resultDocumentId:"QF1",guardExisting:true});
  assert.deepEqual(calls[1],["set","public",projectResult(calls[0][2])]);
  await removeHistoryResult(params);
  assert.deepEqual(calls.slice(2),[["delete","private"],["delete","public"]]);
});
