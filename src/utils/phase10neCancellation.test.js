import test from "node:test";
import assert from "node:assert/strict";
import { dialog, screen, setup } from "../../security-tests/phase10nd-screen.mjs";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { getPrematchPayload } from "./prematchData.js";
import { cancellationSession, cancelledGame } from "./matchCancellation.js";
import { createRecoveryJournal, unresolved } from "./durableRecovery.js";
import { projectLive } from "./publicProjections.js";
import { hasDisplayedMatch } from "./scoreboardView.js";

function fixture() {
  const config = setup(15);
  const e = createScoringEngine();
  e.loadPrematchData(getPrematchPayload(config.data, config.tournament, "QF1"));
  e.startMatch();
  return { e, config };
}
async function open(h) {
  assert.equal(h.cancel().disabled, false);
  h.cancel().onClick();
  await h.settle();
  return dialog(h.modal());
}
const reset = ({record}) => cancelledGame(record.game, record.pendingCancellation.session);

test("cancel after scoring without randomUUID, dismiss, confirm twice, refresh and restart", async t => {
  const { e, config } = fixture();
  for (const side of ["left","right","right"]) e.addPoint(side);
  const initial = e.getState();
  // Keep Web Crypto random bytes available as on browsers without randomUUID.
  const descriptor = Object.getOwnPropertyDescriptor(crypto,"randomUUID");
  Object.defineProperty(crypto,"randomUUID",{configurable:true,value:undefined});
  t.after(()=>{ if(descriptor) Object.defineProperty(crypto,"randomUUID",descriptor); else delete crypto.randomUUID; });
  assert.throws(()=>cancellationSession({}), /supported secure browser/);
  let release;
  const h = await screen({...config,initial,cancel:args=>new Promise(resolve=>{release=()=>resolve(reset(args));})});
  (await open(h)).keep(); await h.settle();
  assert.equal(h.calls.cancel,0);
  assert.deepEqual(h.game(),initial);
  (await open(h)).cancel(); await h.settle();
  assert.match(h.notices().join(" "),/Verifying cancellation/);
  assert.equal(h.calls.cancel,1);
  assert.equal(h.layout(),undefined);
  const stops=h.calls.stops||0;
  release(); await h.settle();
  assert.ok(h.calls.stops>stops);
  assert.match(h.notices().join(" "),/Match cancelled.*Prematch/);
  const idle=h.game();
  assert.equal(idle.matchStatus,"idle");
  assert.match(idle.preparationSessionId,/^[0-9a-f]{32}$/);
  assert.deepEqual(idle.score,{teamA:0,teamB:0});
  assert.deepEqual(idle.matchTiming,{startTime:null,endTime:null});
  assert.deepEqual([idle.history,idle.rallyHistory,idle.gameInitialStates],[[],[],[]]);
  assert.equal(h.layout().tournamentData.restartLocked,true);
  assert.equal(hasDisplayedMatch(projectLive({gameState:idle}).gameState),false);
  const saved=await createRecoveryJournal(h.scope,{storage:h.storage}).load();
  assert.equal(unresolved(saved),false);
  assert.deepEqual(saved.game,idle);
  const fresh=await screen({...config,initial:saved.game});
  assert.equal(fresh.game().matchStatus,"idle");
  dialog(await fresh.open()).confirm(); await fresh.settle();
  assert.equal(fresh.game().started,true);
  assert.equal(fresh.game().prematch.matchId,initial.prematch.matchId);
  assert.deepEqual(fresh.game().score,idle.score);
  assert.deepEqual(config.data.results.records,[]);
});

test("definite server denial keeps the score, gives feedback and permits an authorized retry",async()=>{
  const { e, config }=fixture();
  e.addPoint("right");
  const initial=e.getState();
  let deny=true;
  const h=await screen({...config,initial,cancel:args=>{
    args.onSubmit();
    if(deny)throw Object.assign(Error("denied"),{code:"permission-denied"});
    return reset(args);
  }});
  (await open(h)).cancel();await h.settle();
  assert.deepEqual(h.game(),initial);
  assert.match(h.notices().join(" "),/Score preserved.*Server denied.*Primary Pull/);
  assert.equal(unresolved(h.journal.get()),false);
  deny=false;
  (await open(h)).cancel();await h.settle();
  assert.equal(h.game().matchStatus,"idle");
});

test("lost cancellation acknowledgement locks scoring until verified server reconciliation",async()=>{
  const { e, config }=fixture();
  e.addPoint("left");
  const initial=e.getState();
  let committed;
  const h=await screen({...config,initial,cancel:args=>{
    args.onSubmit();committed=reset(args);
    throw Object.assign(Error("disconnected"),{code:"unavailable"});
  }});
  (await open(h)).cancel();await h.settle();
  assert.deepEqual(h.game(),initial);
  assert.equal(h.layout(),undefined);
  assert.ok(h.journal.get().pendingCancellation);
  assert.match(h.notices().join(" "),/Check cancellation/);
  h.live.gameState=committed;
  h.emit();await h.settle();
  await h.check().onClick();await h.settle();
  assert.equal(h.calls.cancel,1);
  assert.equal(h.game().matchStatus,"idle");
  assert.equal(unresolved(h.journal.get()),false);
});

test("mandatory Pull, lost authority, Game 2, Game 3 and changed ends never allow cancellation",async()=>{
  const { e, config }=fixture();
  for(const patch of [{requiresManualPull:true},{mode:"standby"},{authorityEpoch:2}]){
    const h=await screen({...config,initial:e.getState()});
    const confirmation=await open(h);
    h.props.device={...h.props.device,...patch};await h.settle();
    confirmation.cancel();await h.settle();
    assert.equal(h.calls.cancel,0);
  }
  for(let game=2;game<=3;game++){
    for(let p=0;p<15;p++)e.addPoint("left");
    e.clearLastSetResult();e.startMatch();
    assert.equal(e.getState().gameNumber,game);
    const h=await screen({...config,initial:e.getState()});
    assert.ok(h.cancel().disabled);
  }
  for(let p=0;p<8;p++)e.addPoint("left");
  e.confirmThirdSetSwap();
  assert.equal(e.getState().thirdGameSwapDone,true);
  const h=await screen({...config,initial:e.getState()});
  assert.ok(h.cancel().disabled);
});
