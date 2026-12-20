import test from "node:test";
import assert from "node:assert/strict";
import { getTournamentSwitchBlockReason, switchResultMatches } from "./tournamentSwitchValidation.js";

test("a completed and acknowledged match does not block tournament switching", () => {
  assert.equal(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", revision: 12 } },
  }), null);
});

test("switching is blocked for a live or paused match with an exact reason", () => {
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "live" } },
  }), /currently ongoing/i);
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "paused" } },
  }), /paused/i);
});

test("switching is blocked for unresolved live-state or result persistence", () => {
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", syncPending: true } },
  }), /live-state synchronization/i);
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", resultSyncStatus: "pending" } },
  }), /permanent result persistence/i);
});

test("legacy active-document liveMatch is checked without treating finished as active", () => {
  assert.equal(getTournamentSwitchBlockReason({
    activeData: { liveMatch: { matchStatus: "finished", syncPending: false } },
  }), null);
  assert.match(getTournamentSwitchBlockReason({
    activeData: { liveMatch: { matchStatus: "live" } },
  }), /currently ongoing/i);
});


test("10G recorded failed sync, recovery, result deletion and incomplete handover block switching", () => {
  for(const data of [{syncStatus:"failed"},{resultSyncStatus:"delete-failed"},{recoveryPending:true},{resultOperation:{type:"save"}},{handoverPending:true}]) assert.match(getTournamentSwitchBlockReason({liveData:data}),/blocked/);
  const authority={deviceId:"p",epoch:2,tournamentId:"T"}, primary={deviceId:"p",mode:"primary",authorityEpoch:2,authorityTournamentId:"T",primaryAssignmentEpoch:2,lastPulledAuthorityEpoch:2,manualPullConfirmedEpoch:2,requiresManualPull:false};
  const args={liveData:{authority},tournamentId:"T",verifyPrimary:true,primary};
  assert.equal(getTournamentSwitchBlockReason(args),null);
  assert.match(getTournamentSwitchBlockReason({...args,primary:{...primary,requiresManualPull:true}}),/Mandatory Pull/);
  assert.match(getTournamentSwitchBlockReason({...args,primary:null}),/Mandatory Pull/);
  assert.equal(getTournamentSwitchBlockReason({liveData:{gameState:null},activeData:{liveMatch:{matchStatus:"live"}}}),null);
});
test("10G completed result must match canonical participants, set scores and recovery history",()=>{
  const game={prematch:{matchId:"m",teamAId:"a",teamBId:"b"},gamesWon:{teamA:2,teamB:0},setResults:[{teamA:15,teamB:0}],rallyHistory:[{revision:1}],gameInitialStates:[]};
  const result={tournamentId:"T",resultDocumentId:"m",tournamentMatchId:"m",matchId:"m",teamAId:"a",teamBId:"b",winnerTeamId:"a",gamesWon:game.gamesWon,setResults:game.setResults,rallyHistory:game.rallyHistory,gameInitialStates:[]};
  assert.equal(switchResultMatches(game,result,"T"),true);
  for (const changed of [{tournamentId:"U"},{winnerTeamId:"b"},{setResults:[]},{rallyHistory:[]},{teamAId:"b"}]) assert.equal(switchResultMatches(game,{...result,...changed},"T"),false);
});
