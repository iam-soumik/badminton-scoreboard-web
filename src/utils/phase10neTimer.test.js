import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { buildMatchResultPayload, formatDuration } from "./utility.js";
import { durationSeconds, matchClock } from "./matchClock.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { cancelledGame } from "./matchCancellation.js";
import { createRecoveryJournal } from "./durableRecovery.js";
import { writeHistoryResult } from "./historyResultTransaction.js";
import { projectLive } from "./publicProjections.js";
import { screen, setup, dialog } from "../../security-tests/phase10nd-screen.mjs";
import { getPrematchPayload } from "./prematchData.js";

function timed(t) {
  const c={wall:1800000000000,ticks:9000};
  c.advance=ms=>{ c.ticks+=ms;c.wall+=ms; };
  t.mock.method(Date,"now",()=>c.wall);
  t.mock.method(performance,"now",()=>c.ticks);
  const config=setup(15), e=createScoringEngine();
  e.loadPrematchData(getPrematchPayload(config.data,config.tournament,"QF1"));
  e.startMatch();
  return {c,e,config};
}
function win(e,side) { for(let i=0;i<15;i++)e.addPoint(side); }
function finish(e) {
  win(e,"left");e.clearLastSetResult();e.startMatch();win(e,"right");
  return e.getState();
}

test("monotonic duration tolerates repeated forward and backward jumps, pauses, own echoes and Undo",async t=>{
  const {c,e}=timed(t);
  const control=createScoringEngine();
  control.setFullState(e.getState());
  const start=c.wall;
  const projected=projectLive({gameState:e.getState()}).gameState;
  const display=matchClock(projected.matchTiming.startTime);
  for (const shift of [3600000,-7200000,10000]){
    for(const instance of [e,control])instance.pauseMatch();
    c.advance(1000);c.wall+=shift;
    for(const instance of [e,control])instance.resumeMatch();
    e.setFullState({...e.getState(),syncAuthorityEpoch:1});
  }
  c.advance(31001);
  assert.equal(durationSeconds(start,display()),34);
  const g=finish(e),reference=finish(control);
  assert.equal(g.matchTiming.startTime,start);
  assert.equal(g.matchTiming.endTime,start+34001);
  for(const key of ["score","server","players","gamesWon","setResults","courtSides"])assert.deepEqual(g[key],reference[key]);
  const rows=x=>x.rallyHistory.map(row=>({...row,eventId:null}));
  assert.deepEqual(rows(g),rows(reference));
  e.undo();assert.equal(e.getState().matchTiming.endTime,null);
  c.advance(2000);e.addPoint("right");
  const payload=buildMatchResultPayload(e.getState(),null);
  const writes={};
  await writeHistoryResult({transaction:{set:(key,value)=>{writes[key]=value;},get:async()=>({data:()=>null})},
    resultRef:"full",summaryRef:"public",payload,tournamentId:"cup",resultDocumentId:"QF1",deviceId:"d",
    validateAuthority:async()=>({authority:{epoch:1}})});
  assert.equal(writes.full.durationSeconds,36);
  assert.equal(writes.public.durationSeconds,36);
  assert.equal(writes.full.winnerTeamId,"Alpha");
});

test("offline review and both later games retain the original elapsed clock",async t=>{
  const {c,e,config}=timed(t);
  const start=c.wall;
  const h=await screen({...config,initial:e.getState(),push:()=>new Promise(()=>{})});
  await h.offline();
  for(const number of [2,3]){
    c.advance(10000);await h.finishGame();
    c.advance(5000);c.wall-=3600000;
    dialog(await h.open()).confirm();await h.settle();
    assert.equal(h.game().gameNumber,number);
    assert.equal(h.game().matchTiming.startTime,start);
  }
  assert.equal(h.game().started,true);
  assert.equal(h.journal.get().game.matchTiming.startTime,start);
});

test("journal restore and mandatory Pull on a new Primary use epoch milliseconds across new tick origins",async t=>{
  const {c,e}=timed(t);
  const scope={projectId:"demo",userId:"u",tournamentId:"cup",deviceId:"d"};
  let saved;
  const storage={put:async r=>{saved=structuredClone(r);},get:async()=>saved};
  const journal=createRecoveryJournal(scope,{storage});
  journal.initialize(e.getState(),1);
  await journal.flush();
  c.advance(18000);c.ticks=5;
  const restored=createScoringEngine();
  restored.setFullState((await createRecoveryJournal(scope,{storage}).load()).game);
  c.advance(22000);c.ticks=0;
  const remote=restored.getState();
  const pull=validatePullServerData({serverData:{tournamentId:"cup",revision:remote.revision,gameState:remote},tournamentId:"cup"});
  const next=createScoringEngine();next.setFullState(pull.serverGame);
  c.advance(3000);c.wall+=3600000;
  const game=finish(next);
  assert.equal(buildMatchResultPayload(game,null).durationSeconds,43);
  assert.deepEqual(Object.keys(game.matchTiming).sort(),["endTime","startTime"]);
});

test("impossible recovered interval stays unavailable and a cancelled restart gets a fresh origin",t=>{
  const {c,e}=timed(t);
  const active=e.getState();
  c.wall-=60000;
  const next=createScoringEngine();next.setFullState(active);
  c.advance(90000);
  const unknown=finish(next);
  assert.equal(unknown.matchTiming.endTime,null);
  assert.equal(buildMatchResultPayload(unknown,null).durationSeconds,null);
  const legacy={...unknown,matchTiming:{startTime:3000,endTime:1000}};
  assert.equal(buildMatchResultPayload(legacy,null).durationSeconds,null);
  assert.equal(legacy.matchTiming.endTime,1000);
  e.setFullState(cancelledGame(active,"fresh"));
  c.advance(90000);e.startMatch();c.advance(4500);
  assert.equal(buildMatchResultPayload(finish(e),null).durationSeconds,4);
});

test("a legitimate 1392:45 is not capped and subsecond units are floored only once",t=>{
  const {c,e}=timed(t);
  c.advance(83565999);
  const g=finish(e);
  const result=buildMatchResultPayload(g,null);
  assert.equal(result.durationSeconds,83565);
  assert.equal(formatDuration(result.durationSeconds),"1392:45");
});
