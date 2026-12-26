import test from "node:test";
import assert from "node:assert/strict";
import {screen,setup,dialog} from "../../security-tests/phase10nd-screen.mjs";
import {createScoringEngine} from "../logic/scoringEngine.js";
import {getPrematchPayload} from "./prematchData.js";
import {createRecoveryJournal,inspectRecovery,stateToken} from "./durableRecovery.js";
import {decodeCourtState} from "./rallyHistory.js";
import {cancelledGame} from "./matchCancellation.js";
import {buildMatchResultPayload} from "./utility.js";

function fixture(format=15, start=true) {
  const config=setup(format), e=createScoringEngine();
  e.loadPrematchData(getPrematchPayload(config.data,config.tournament,"QF1"));
  if(start) e.startMatch();
  return {...config,initial:e.getState()};
}
const stalled=()=>new Promise(()=>{});
test("10ND match timer includes pauses and both game breaks across restoration, with a fresh clock after cancellation",t=>{
  let time=100000;
  t.mock.method(Date,"now",()=>time);
  t.mock.method(performance,"now",()=>time-100000);
  const e=createScoringEngine();
  e.setFullState(cancelledGame(fixture().initial,"new"));
  time+=5000;e.startMatch();
  const start=time;
  time+=2500;e.pauseMatch();time+=10000;e.resumeMatch();
  for(let i=0;i<2;i++){
    for(let point=0;point<15;point++)e.addPoint("left");
    e.clearLastSetResult();time+=5000;
    e.setFullState(e.getState());e.startMatch();
    assert.equal(e.getState().matchTiming.startTime,start);
  }
  for(let point=0;point<15;point++){
    time+=1000;
    e.addPoint(e.getState().courtSides.left==="teamA"?"left":"right");
    if(e.getState().thirdGameSwapPending)e.confirmThirdSetSwap();
  }
  assert.deepEqual(e.getState().matchTiming,{startTime:start,endTime:time});
  assert.equal(buildMatchResultPayload(e.getState(),null).durationSeconds,37);
});
async function waiting() {
  const h=await screen({...fixture(),push:stalled});
  await h.offline(); await h.finishGame();
  return h;
}
for(const format of [15,21]) for(const offline of [false,true]) {
  test(`10ND ${format} ${offline?"offline":"online"} Games 2 and 3 review, edit, dismiss, confirm once and score`, async()=>{
    const config=fixture(format);
    const h=await screen({...config,push:offline?stalled:undefined});
    if(offline) await h.offline();
    for(const number of [2,3]) {
      const winner=h.game().courtSides.left;
      await h.finishGame();
      const before=h.game(), counts={...h.calls}, saved=structuredClone(h.journal.get());
      assert.equal(before.gameNumber,number);
      assert.equal(before.server.team,winner);
      const review=await h.open();
      assert.equal(review.details.number,number);
      assert.equal(review.details.points,format);
      for(const side of review.details.court) {
        const id=before.courtSides[side.side];
        assert.equal(side.team,before.teamInfo[id]);
        assert.equal(side.role,id===winner?"Server":"Receiver");
        const right=side.side==="left"?1:0;
        assert.equal(side.players[right].name,before.players[id].find(p=>p.court==="RIGHT").name);
        assert.equal(side.players[1-right].court,"LEFT");
      }
      dialog(review).back();await h.settle();assert.equal(h.modal(),undefined);
      dialog(await h.open()).dismiss();await h.settle();assert.equal(h.modal(),undefined);
      assert.equal(h.game(),before);
      assert.deepEqual(h.calls,counts);
      assert.deepEqual(h.journal.get(),saved);
      assert.equal(h.game().gameInitialStates.length,number-1);
      dialog(await h.open()).confirm();await h.settle();
      const after=h.game(), entry=after.gameInitialStates.at(-1);
      assert.equal(after.started,true);
      assert.equal(after.revision,before.revision+1);
      assert.equal(after.gameInitialStates.length,number);
      assert.equal(entry.gameNumber,number);
      assert.deepEqual(entry.score,{teamA:0,teamB:0});
      const court=decodeCourtState(entry.court);
      assert.deepEqual(court.server,after.server);
      assert.equal(court.server.team,winner);
      for(const id of ["teamA","teamB"]) assert.equal(before.players[id][court.positions[id]].court,"RIGHT");
      assert.deepEqual(after.players,before.players);
      assert.deepEqual(after.setResults,before.setResults);
      assert.deepEqual(after.matchTiming,config.initial.matchTiming);
      assert.deepEqual(after.rallyHistory,before.rallyHistory);
      assert.deepEqual(h.journal.get().game,after);
    }
    h.layout().score("right");await h.settle();
    assert.equal(h.game().rallyHistory.length,format*2+1);
    if(offline) {
      const restored=await createRecoveryJournal(h.scope,{storage:h.storage}).load();
      assert.deepEqual(restored.game,h.game());
      const evidence={scope:h.scope,remote:config.initial,authority:h.live.authority,device:h.props.device,pullConfirmed:true};
      assert.equal(inspectRecovery(restored,{...evidence,verified:false}),"waiting");
      assert.equal(inspectRecovery(restored,{...evidence,verified:true}),"resume");
      assert.equal(inspectRecovery(restored,{...evidence,verified:true,remote:{...config.initial,revision:999}}),"conflict");
      assert.equal(inspectRecovery(restored,{...evidence,verified:true,authority:{...h.live.authority,epoch:2}}),"authority-conflict");
    }
  });
}

test("10ND only an already verified ready session can continue, including a cached network outage",async()=>{
  const cold=await screen({...fixture(),verified:false});
  assert.ok(!cold.layout()?.canScore);
  const h=await waiting();
  h.browser.onLine=true; // SDK cache can be offline with an available network interface
  const modal=await h.open();
  assert.ok(modal);
  h.props.tabGranted=false;await h.settle();
  assert.equal(h.modal(),undefined);
  // The read-only view can rehydrate the remote Game 1. A stale callback
  // must neither start a game nor overwrite the owner's saved Game 2 setup.
  const prior=h.game(), actions=h.calls.actions;
  modal.onConfirm();
  assert.equal(h.game(),prior);assert.equal(h.calls.actions,actions);
  const saved=await h.storage.get();
  assert.equal(saved.game.gameNumber,2);assert.equal(saved.game.started,false);
});

test("10ND offline continuation rejects mandatory Pull, obsolete epoch, wrong device and lost authority",async()=>{
  for(const patch of [{requiresManualPull:true},{manualPullConfirmedEpoch:null},{authorityEpoch:2},
    {deviceId:"other"},{userId:"other"},{retired:true},{mode:"standby"}]){
    const h=await waiting(), review=await h.open();
    h.props.device={...h.props.device,...patch};await h.settle();
    review.onConfirm();assert.equal(h.game().started,false);
    if(h.layout()) assert.equal(await h.open(),undefined);
  }
  const h=await waiting(),review=await h.open();
  h.live.authority={...h.live.authority,epoch:2,deviceId:"new"};
  h.emit();review.onConfirm();await h.settle();
  assert.equal(h.game().started,false);
  assert.equal(h.modal(),undefined);
});

test("10ND unrelated attempt, cancellation marker, divergent history or unsaved state cannot authorize continuation",async()=>{
  for(const patch of [{preparationSessionId:"other"},{lastCancellationRevision:1},{revision:999},{score:{teamA:1,teamB:0}}]){
    const h=await waiting();
    h.live.gameState={...h.live.gameState,...patch};h.emit();await h.settle();
    assert.equal(await h.open(),undefined);
  }
  const h=await waiting();
  h.storage.fail=true;h.layout().onSwap("teamA");await h.settle();
  assert.equal(await h.open(),undefined);
});

test("10ND allow failed offline transport, reject permission and lineage errors, retry the latest state once",async()=>{
  for(const code of ["permission-denied","recovery-lineage-conflict","unavailable"]){
    let down=true;
    const published=[];
    const h=await screen({...fixture(),push:async state=>{
      if(down)throw Object.assign(Error(code),{code,simulated:true});
      published.push(state);
      return {written:true};
    }});
    await h.offline();await h.finishGame();
    assert.equal(h.sync().getStatus().state,"failed");
    const review=await h.open();
    if(code!=="unavailable"){assert.equal(review,undefined);continue;}
    dialog(review).confirm();await h.settle();
    h.layout().score("right");await h.settle();
    assert.equal(h.game().gameNumber,2);
    down=false;h.browser.onLine=true;
    h.layout().onRetrySync();await h.settle();
    assert.equal(published.length,1);
    assert.equal(stateToken(published[0]),stateToken(h.game()));
    assert.equal(h.journal.get().pendingLive,false);
  }
});

test("10ND B4 parent rejects changed setup, cache, authority and recovery generation at confirmation",async()=>{
  for(const change of ["position","format","authority","generation","pending"]){
    const config=fixture(15,false),h=await screen(config);
    const modal=await h.open();assert.ok(modal);
    if(change==="position") h.layout().onSwap("teamA");
    if(change==="format") config.data.matches.records[0].gameFormat=21;
    if(change==="authority") {h.live.authority={...h.live.authority,epoch:3};h.emit();}
    if(change==="generation") h.journal.initialize(h.game(),1);
    if(change==="pending") h.journal.setResult({type:"delete"});
    await h.settle();
    if(["position","format","authority"].includes(change)) assert.equal(h.modal(),undefined);
    modal.onConfirm(); assert.equal(h.game().started,false);
  }
});

test("10ND B4 opening and dismissing Game 1 performs no dispatch, journal, audio, publication or bracket mutation",async()=>{
  const config=fixture(21,false), h=await screen(config);
  const calls={...h.calls},before=structuredClone(config.data), token=stateToken(h.game());
  dialog(await h.open()).dismiss();await h.settle();
  assert.deepEqual(h.calls,calls);assert.deepEqual(config.data,before);
  assert.equal(stateToken(h.game()),token);
  assert.equal(h.game().matchTiming.startTime,null);
  assert.deepEqual(h.game().gameInitialStates,[]);
  assert.equal(h.journal.get().pendingLive,false);
});

test("10ND Game 1 and cancelled restart cannot start offline or with a pending online publication",async()=>{
  const restart=fixture();restart.initial=cancelledGame(restart.initial,"rotated");
  for(const config of [fixture(15,false),restart]){
    const h=await screen(config),review=await h.open();assert.ok(review);
    await h.offline();review.onConfirm();
    assert.equal(await h.open(),undefined);
    assert.equal(h.game().started,false);
  }
  const h=await screen(fixture(15,false));
  h.journal.markSending(h.game());await h.settle();
  assert.equal(await h.open(),undefined);
});

test("10ND B2 parent blocks offline, cached, tab loss, pending recovery, storage failure and in-flight cancellation",async()=>{
  for(const mode of ["offline","cached","tab","result","storage","queue"]){
    const h=await screen({...fixture(),push:stalled});
    const button=h.cancel();assert.equal(button.disabled,false);
    button.onClick();await h.settle();
    const review=h.modal();assert.ok(review);
    if(mode==="offline")h.browser.onLine=false;
    if(mode==="cached"){await h.offline();h.browser.onLine=true;}
    if(mode==="tab")h.props.tabGranted=false;
    if(mode==="result")h.journal.setResult({type:"save"});
    if(mode==="storage"){h.storage.fail=true;h.journal.initialize(h.game(),1);}
    if(mode==="queue")h.layout().score("left");
    await h.settle();
    review.onConfirm();await h.settle();
    h.cancel()?.onClick();await h.settle();
    assert.equal(h.modal(),undefined,mode);assert.equal(h.calls.cancel,0);
    assert.equal(h.game().started,true);
  }
});
