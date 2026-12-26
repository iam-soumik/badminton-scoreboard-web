import test from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./phase8-fixture.mjs";
import * as sdk from "./phase8-firestore.mjs";
import {PROJECT,until} from "./phase8-metrics.mjs";
import {screen,setup,dialog} from "./phase10nd-screen.mjs";
import {saveRegisteredTeam} from "../src/firebase/teamRegistration.js";
import {createScoringEngine} from "../src/logic/scoringEngine.js";
import {getPrematchPayload} from "../src/utils/prematchData.js";
import {createRecoveryJournal,inspectRecovery,stateToken} from "../src/utils/durableRecovery.js";
import {createAudioController} from "../src/utils/audioManagement.js";
import {projectLive} from "../src/utils/publicProjections.js";
import {cancelledGame} from "../src/utils/matchCancellation.js";

// Only the isolated emulator fixture uses owner access to arrange contradictory
// predecessors. All requests under test use the actual authenticated SDK.
async function seed(path, fields) {
  const response=await fetch(`http://127.0.0.1:18080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,{
    method:fields?"PATCH":"DELETE",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},
    body:fields?JSON.stringify({fields}):undefined
  });
  assert.ok(response.ok,await response.text());
}

test("10ND authenticated continuation through offline Game 2 and Game 3, guarded cancellation and reconnect",async()=>{
  const f=await fixture("continuation");
  try {
    const a=await f.account(["admin","referee"],"ref",f.main);
    const viewer=await f.account(["viewer"],"display");
    const t=f.prefix,config=setup(21,t);
    const {data,tournament}=config;
    await f.tournament.createTournament({id:t,name:"Cup",teamCount:8,firstRound:"QF",gameFormat:21});
    await f.tournament.setActiveTournament(t);
    const epoch=await f.assign(a,t,a,[a]);
    const owner={deviceId:a.deviceId,tournamentId:t};
    await f.pull.pullLatestMatchState({...owner,dispatch:()=>{}});
    await f.pull.confirmLatestMatchState({...owner,authorityEpoch:epoch});
    for(const {id,players} of data.teams.records) await saveRegisteredTeam(a.db,t,{action:"create",teamId:id,
      input:{teamName:id,player1:players[0],player2:players[1],ageGroup:"Open",address:""}});
    const {label,round,teamAId,teamBId,gameFormat}=data.matches.records[0];
    await f.schedule.saveTournamentMatch(t,{operation:"create",input:{label,round,teamAId,teamBId,gameFormat}});
    const live=sdk.doc(a.db,"tournaments",t,"live","current");
    const pub=sdk.doc(a.db,"tournaments",t,"livePublic","current");
    const read=async ref=>(await sdk.getDocFromServer(ref)).data();
    const display=()=>read(sdk.doc(viewer.db,"tournaments",t,"livePublic","current"));
    const e=createScoringEngine();
    e.loadPrematchData(getPrematchPayload(data,tournament,"QF1"));
    const initial=e.getState();
    assert.ok((await f.sync.pushMatchState(initial,a.deviceId,t,epoch)).written);
    // Hold the in-flight write until transport is restored. The controller's
    // real latest-state queue must retain and publish the final local snapshot.
    let disconnected=false, release;
    const gate=new Promise(resolve=>{release=resolve;});
    const {cancelMatch}=await f.load("firebase/matchCancellation.js");
    const h=await screen({...config,initial,epoch,userId:a.uid,deviceId:a.deviceId,
      cancel:args=>cancelMatch({...args,db:a.db,auth:a.auth}),push:async(...args)=>{
      if(disconnected) await gate;
      return f.sync.pushMatchState(...args);
    }});
    dialog(await h.open()).confirm();
    await h.settle();
    await until(()=>h.sync().getStatus().state==="synced","online start");
    await h.settle();
    const first=await read(live), game=first.gameState;
    assert.ok(game.started);assert.equal(game.gameNumber,1);
    const candidate=cancelledGame(game,crypto.randomUUID());
    const cancel=()=>cancelMatch({...a,active:()=>true,record:{scope:{...owner,userId:a.uid},epoch,game,
      baseline:stateToken(game),pendingCancellation:{previous:stateToken(game),session:candidate.preparationSessionId}}});
    async function denied(reset) {
      const next={...first,gameState:reset,revision:reset.revision,updatedAt:sdk.serverTimestamp()};
      const batch=sdk.writeBatch(a.db);
      batch.set(live,next);batch.set(pub,projectLive(next));
      await assert.rejects(batch.commit(),{code:"permission-denied"});
    }
    for(const collection of ["matchResults","resultSummaries"]) for(const id of ["QF1","match_"+game.tournamentMatchNumber]){
      const path=`tournaments/${t}/${collection}/${id}`;
      await seed(path,{matchId:{stringValue:id}});
      try {await assert.rejects(cancel());await denied(candidate);}
      finally {await seed(path);}
    }
    const pointer="appConfig/activeTournament";
    await seed(pointer,{tournamentId:{stringValue:t+"-other"}});
    try {await assert.rejects(cancel());await denied(candidate);}
    finally {await seed(pointer,{tournamentId:{stringValue:t}});}
    await denied({...candidate,matchTiming:game.matchTiming});
    await denied({...candidate,preparationSessionId:game.preparationSessionId});
    assert.deepEqual(await read(live),first);

    // Positive control on the same predecessor. Continue the corrected
    // attempt, so every subsequent game also crosses the cancellation fence.
    for(const points of [0,3]){
      for(let i=0;i<points;i++){
        h.layout().score("left");await h.settle();
        await until(()=>h.sync().getStatus().state==="synced","rally acknowledged");await h.settle();
      }
      assert.equal(h.game().score.teamA,points);
      const before=h.game(), calls=h.calls.cancel;
      assert.equal(h.cancel().disabled,false);
      h.cancel().onClick();await h.settle();dialog(h.modal()).cancel();await h.settle();
      await until(()=>!h.journal.get().pendingCancellation,"cancellation resolved");
      await h.settle();
      assert.equal(h.calls.cancel,calls+1);
      assert.equal(h.game().matchStatus,"idle",h.notices().join(" "));
      assert.equal(h.game().lastCancellationRevision,before.revision+1);
      assert.equal(h.layout().tournamentData.restartLocked,true);
      assert.equal((await display()).gameState.matchStatus,"idle");
      assert.equal((await read(live)).gameState.preparationSessionId,h.game().preparationSessionId);
      assert.ok((await read(sdk.doc(a.db,"tournaments",t,"tournamentMatches","QF1"))).teamAId);
      assert.equal(await read(sdk.doc(a.db,"tournaments",t,"matchResults","QF1")),undefined);
      assert.equal(await read(sdk.doc(a.db,"tournaments",t,"resultSummaries","QF1")),undefined);
      if(!points){
        dialog(await h.open()).confirm();await h.settle();
        await until(()=>h.sync().getStatus().state==="synced","first restart");await h.settle();
      }
    }
    const correctedSession=h.game().preparationSessionId;
    dialog(await h.open()).confirm();await h.settle();
    await until(()=>h.sync().getStatus().state==="synced","corrected start");
    await h.settle();
    const restarted=await read(live);
    assert.equal(restarted.gameState.started,true);
    assert.equal(restarted.gameState.preparationSessionId,correctedSession);

    const spoken=[];
    const audio=createAudioController({play:text=>spoken.push(text),cancel:()=>{}});
    const observe=data=>audio.observe({data,verified:true,online:true,initialized:true,
      tournamentId:t,device:{id:viewer.deviceId,mode:"projector"},publicView:true});
    observe(await display());
    disconnected=true;await sdk.disableNetwork(a.db);await h.offline();
    for(const number of [2,3]){
      await h.finishGame();
      const review=await h.open();assert.equal(review.details.number,number);
      dialog(review).confirm();await h.settle();
      assert.equal(h.game().started,true);
      assert.equal(h.game().gameInitialStates.length,number);
      assert.deepEqual(h.game().gameInitialStates.at(-1).score,{teamA:0,teamB:0});
    }
    h.layout().score("right");await h.settle();
    const local=h.game();
    assert.equal(local.setResults.length,2);assert.equal(local.rallyHistory.length,43);
    assert.deepEqual(local.matchTiming,restarted.gameState.matchTiming);
    assert.deepEqual(await display(),projectLive(restarted));
    const saved=await createRecoveryJournal(h.scope,{storage:h.storage}).load();
    assert.deepEqual(saved.game,local);assert.ok(saved.pendingLive);
    await sdk.enableNetwork(a.db);
    const remote=(await read(live)).gameState;
    assert.equal(inspectRecovery(saved,{scope:h.scope,remote,device:h.props.device,authority:first.authority,
      verified:true,pullConfirmed:true}),"resume");
    disconnected=false;h.browser.onLine=true;release();
    await until(()=>h.sync().getStatus().state==="synced","reconnection");
    await h.journal.flush();
    assert.equal(h.journal.get().pendingLive,false);
    const final=await read(live);
    assert.equal(stateToken(final.gameState),stateToken(local));
    assert.deepEqual(await display(),projectLive(final));
    observe(await display());observe(await display());
    assert.equal(spoken.length,1);assert.doesNotMatch(spoken[0],/Game [23]|Love all/);
    const stale=await f.sync.pushMatchState({...remote,revision:999},a.deviceId,t,epoch,{allowed:[stateToken(remote)],recovered:true});
    assert.equal(stale.written,false);assert.equal(stale.reason,"recovery-lineage-conflict");
    assert.deepEqual(await read(live),final);
    await denied({...final.gameState,revision:local.revision+1,lastCancellationRevision:local.revision+1,
      preparationSessionId:crypto.randomUUID(),started:false,matchStatus:"idle",score:{teamA:0,teamB:0},
      matchTiming:{startTime:null,endTime:null},history:[],rallyHistory:[],gameInitialStates:[]});
    console.log("10ND emulator confirmed 43 rallies, 3 starts, 2 results, 1 fresh announcement");
  } finally {await f.close();}
});
