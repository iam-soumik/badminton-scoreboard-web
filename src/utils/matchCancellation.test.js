import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { createRecoveryJournal, stateToken, unresolved, inspectRecovery } from "./durableRecovery.js";
import { cancellationReason, cancelledGame, cancellationOutcome } from "./matchCancellation.js";
import { hasDisplayedMatch } from "./scoreboardView.js";
import { projectLive } from "./publicProjections.js";
import { reviewStillCurrent, startReview } from "./startReview.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { getPrematchPayload } from "./prematchData.js";

const config = {id:"t",name:"Cup",gameFormat:15,teamCount:8,firstRound:"QF",_serverVerified:true};
const ready = records => ({records,status:"ready"});
const data = {teams:ready(["A","B"].map(id=>({id,teamName:id,players:[id+"1",id+"2"]}))),
  matches:ready([{id:"QF1",label:"QF1",round:"QF",teamAId:"A",teamBId:"B",gameFormat:21}]),results:ready([])};
function prepared() {
  const e = createScoringEngine();
  e.loadPrematchData(getPrematchPayload(data,config,"QF1"));
  return e;
}
function live(a=0,b=0) {
  const e = prepared();
  e.startMatch();
  while (a-->0) e.addPoint("left");
  while (b-->0) e.addPoint("right");
  return e;
}

for (const [a,b] of [[0,0],[3,2],[5,0],[3,3],[5,1],[6,0]]) test("Game 1 current score "+a+"-"+b,()=>{
  const e = live(a,b);
  if (a+b>5) {
    assert.throws(()=>cancelledGame(e.getState(),"fresh"));
    e.undo();
  }
  assert.equal(cancellationReason(e.getState()),"");
  e.pauseMatch();
  const old = e.getState(), idle = cancelledGame(old,"fresh");
  assert.equal(idle.revision,old.revision+1);
  assert.equal(idle.lastCancellationRevision,idle.revision);
  assert.deepEqual(idle.prematch,old.prematch);
  assert.deepEqual(idle.players,old.players);
  assert.deepEqual(idle.matchTiming,{startTime:null,endTime:null});
  assert.deepEqual([idle.history,idle.rallyHistory,idle.gameInitialStates],[[],[],[]]);
  const pub = projectLive({gameState:idle}).gameState;
  assert.equal(pub.latestAnnouncement,null);
  assert.equal(hasDisplayedMatch(pub),false);
  e.setFullState(idle);
  assert.ok(startReview(e.getState(),config,data));
  e.startMatch();
  const restart = e.getState();
  assert.equal(hasDisplayedMatch(restart),true);
  assert.equal(restart.gameInitialStates.length,1);
  assert.deepEqual(restart.gameInitialStates[0].score,{teamA:0,teamB:0});
  assert.ok(restart.matchTiming.startTime);
  e.addPoint("left"); e.undo();
  assert.equal(e.getState().lastCancellationRevision,idle.revision);
  e.startNewMatch();
  assert.equal(e.getState().lastCancellationRevision,idle.revision);
});

test("later games and completed matches cannot be cancelled",()=>{
  const g = live().getState();
  for(const patch of [{gameNumber:2},{gameNumber:3},{matchFinished:true},{gamesWon:{teamA:1,teamB:0}},
    {matchStatus:"finished"},{setResults:[{teamA:21,teamB:1}]},{started:false}])
    assert.ok(cancellationReason({...g,...patch}));
});

test("durable intent before transmission, lost acknowledgement, refresh and reconciliation",async()=>{
  const scope = {projectId:"p",userId:"u",deviceId:"d",tournamentId:"t"};
  const authority = {deviceId:"d",tournamentId:"t",epoch:3};
  let stored, broken=false;
  const storage = {get:async()=>structuredClone(stored),put:async value=>{
    if (broken) throw Error("disk");
    stored=structuredClone(value);
  }};
  const j = createRecoveryJournal(scope,{storage}), e = live(3,2), g = e.getState();
  j.initialize(g,3);
  assert.throws(()=>j.beginCancellation("new"));
  await j.flush();
  j.setResult({type:"delete"}); await j.flush();
  assert.throws(()=>j.beginCancellation("new"));
  j.setResult(null); await j.flush();
  e.addPoint("left"); j.capture(e.getState()); await j.flush();
  assert.throws(()=>j.beginCancellation("new"));
  j.initialize(g,3); await j.flush();
  const generation = j.generation();
  j.beginCancellation("new"); await j.flush();
  assert.throws(()=>j.beginCancellation("again"));
  assert.throws(()=>j.discard());
  j.acknowledge(e.getState(),generation);
  j.capture(e.getState());
  assert.equal(stateToken(stored.game),stateToken(g));
  const refreshed = createRecoveryJournal(scope,{storage});
  const pending = await refreshed.load();
  assert.equal(unresolved(pending),true);
  assert.equal(cancellationOutcome(pending,g,authority),"retry");
  assert.equal(cancellationOutcome(pending,null,authority),"blocked");
  assert.equal(cancellationOutcome(pending,g,{...authority,epoch:4}),"superseded");
  assert.equal(cancellationOutcome(pending,e.getState(),authority),"superseded");
  const next = cancelledGame(g,"new");
  assert.equal(cancellationOutcome(pending,next,authority),"committed");
  broken=true;
  await assert.rejects(refreshed.resolveCancellation(pending,next,3));
  assert.ok(refreshed.get().pendingCancellation);
  broken=false;
  await refreshed.resolveCancellation(pending,next,3);
  assert.equal(unresolved(stored),false);
  assert.equal(stored.baseline,stateToken(next));
});

test("review matches physical court and actual first serve without mutating setup",()=>{
  const e=prepared();
  e.swapTeams(); e.swapPlayers("teamA"); e.setFirstServerTeam("teamB");
  const g=e.getState(), review=startReview(g,config,data);
  assert.equal(review.points,21);
  assert.equal(review.format,15);
  assert.deepEqual(review.court.map(c=>[c.team,c.role,...c.players.map(p=>p.name)]),
    [["B","Receiver","B1","B2"],["A","Server","A1","A2"]]);
  assert.deepEqual(e.getState(),g);
  assert.equal(g.matchTiming.startTime,null);
  assert.deepEqual(g.gameInitialStates,[]);
  assert.equal(startReview(g,{...config,_serverVerified:false},data),null);
  assert.equal(startReview(g,config,{...data,matches:ready([])}),null);
  e.setGameFormat(15);
  assert.equal(startReview(e.getState(),config,data).points,15);
  e.startMatch();
  assert.equal(e.getState().server.team,"teamB");
  for(const side of ["left","left"]) {
    for(let i=0;i<15;i++) e.addPoint(side);
    e.clearLastSetResult();
    e.swapPlayers("teamB");
    const waiting=e.getState(), preview=startReview(waiting,config,data);
    assert.equal(preview.number,waiting.gameNumber);
    assert.equal(preview.court[1].role,"Server");
    e.startMatch();
    const {players,server}=e.getState();
    assert.equal(players[server.team][server.playerIndex].name,preview.court[1].players[0].name);
  }
});

test("a start review expires on authority, preparation, sync or format change",()=>{
  const details = startReview(prepared().getState(),config,data);
  const review = {key:"scope",epoch:4,token:"setup",details};
  const current = {...review,ready:true};
  assert.equal(reviewStillCurrent(review,current),true);
  for(const patch of [{epoch:5},{key:"other"},{token:"other"},{ready:false},
    {details:{...details,format:21}},{details:null}])
    assert.equal(reviewStillCurrent(review,{...current,...patch}),false);
});

test("an old journal cannot replay across a cancellation even with higher revision",async()=>{
  const scope={projectId:"p",userId:"u",deviceId:"d",tournamentId:"t"};
  const journal=createRecoveryJournal(scope,{storage:{put:async()=>{}}});
  const old=live().getState(), next=cancelledGame(old,"fresh");
  journal.initialize(old,3); journal.capture({...old,revision:100}); await journal.flush();
  assert.equal(inspectRecovery(journal.get(),{scope,remote:next,authority:{deviceId:"d",epoch:3},
    device:{mode:"primary",authorityEpoch:3},verified:true,pullConfirmed:true}),"conflict");
  const pull=gameState=>validatePullServerData({serverData:{gameState,revision:gameState.revision},tournamentId:"t"});
  assert.equal(pull(next).serverGame.lastCancellationRevision,next.revision);
  assert.throws(()=>pull({...next,lastCancellationRevision:100}));
  assert.equal(pull(old).serverGame.lastCancellationRevision,undefined);
  let writes=0;
  const sync=createLatestStateSync({write:async()=>{writes++;}});
  await sync.enqueue({...old,revision:100});
  await sync.enqueue(next);
  await sync.enqueue({...next,syncAuthorityEpoch:4});
  assert.equal(writes,3);
});
