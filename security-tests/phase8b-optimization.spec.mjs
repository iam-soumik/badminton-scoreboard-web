import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";
import { until, metricFile } from "./phase8-metrics.mjs";
import { subscribeToLiveMatch, scoreboardPrimaryReady } from "../src/utils/liveMatchListener.js";
import { createAdminLiveVerifier } from "../src/utils/adminLiveVerification.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { createRecoveryJournal, inspectRecovery, stateToken } from "../src/utils/durableRecovery.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { audioScope } from "../src/utils/audioManagement.js";
import { writeAudioAssignment } from "../src/utils/audioAssignmentTransaction.js";
import { validatePullServerData } from "../src/utils/pullStateValidation.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";
import { isPrimaryPullConfirmed } from "../src/utils/deviceAuthority.js";

const verified=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
const point=e=>e.addPoint(e.getState().courtSides.left==="teamA"?"left":"right");

test("Phase 8B four authenticated devices: real subscription policy, promotion, recovery, audio, result and cleanup",{timeout:240000},async()=>{
  const f=await fixture("phase8b-modes"), stops=[]; const stats={handover:0,adminReads:0,standbyOrdinaryCallbacks:0,activeCallbacks:0,primaryCallbacks:0,exceptionCallbacks:0};
  try{
    const {saveRegisteredTeam}=await f.load("firebase/teamRegistration.js");
    const a=await f.account(["admin","referee"],"referee-main",f.main), b=await f.account(["referee"],"referee-second"), admin=await f.account(["admin"],"admin"), viewer=await f.account(["viewer"],"projector");
    const clients=[a,b,admin,viewer], tid=`${f.prefix}-outdoor`, other=`${f.prefix}-semi`;
    for(const [id,teamCount,format] of [[tid,16,15],[other,8,21]])await f.tournament.createTournament({id,name:id,teamCount,firstRound:teamCount===16?"PREQF":"QF",gameFormat:format});
    await f.tournament.setActiveTournament(tid);await fs.updateDoc(fs.doc(admin.db,"devices",viewer.deviceId),{mode:"projector"});
    const live=c=>fs.doc(c.db,"tournaments",tid,"live","current"), device=c=>fs.doc(c.db,"devices",c.deviceId), pub=c=>fs.doc(c.db,"tournaments",tid,"livePublic","current");
    const local=new Map(), observed=new Map(), watchErrors=[];let projection, pendingRecovery=false;
    function mount(c){let stopLive=()=>{}, previous;
      const reconcile=d=>{const mode=d.mode, exceptional=c===a&&pendingRecovery, key=`${mode}:${exceptional}`;if(previous===key)return;previous=key;stopLive();observed.delete(c.deviceId);
        stopLive=subscribeToLiveMatch({subscribe:fs.onSnapshot,ref:live(c),mode,recoveryPending:exceptional,onData:s=>{if(!verified(s))return;observed.set(c.deviceId,s.data());if(mode==="standby"){if(exceptional)stats.exceptionCallbacks++;else stats.standbyOrdinaryCallbacks++;}else if(mode==="active")stats.activeCallbacks++;else stats.primaryCallbacks++;},onError:e=>watchErrors.push(e.code)});};
      const stopDevice=fs.onSnapshot(device(c),{includeMetadataChanges:true},s=>{if(verified(s)){local.set(c.deviceId,s.data());reconcile(s.data());}});
      stops.push(()=>{stopLive();stopDevice();});return ()=>{if(local.has(c.deviceId))reconcile(local.get(c.deviceId));};
    }
    const reconcileA=mount(a);mount(b);
    stops.push(fs.onSnapshot(pub(viewer),{includeMetadataChanges:true},s=>{if(verified(s))projection=s.data();}));
    let lastAdmin;const verifier=createAdminLiveVerifier({read:id=>{stats.adminReads++;return fs.getDocFromServer(fs.doc(admin.db,"tournaments",id,"live","current"));},publish:s=>lastAdmin=s});stops.push(()=>verifier.cancel());
    await until(()=>local.size===2,"own device initial modes");assert.equal(fs.metrics().activeListeners,3);assert.equal((await verifier.verify(tid)).data.gameState,undefined);
    let epoch=await f.assign(admin,tid,a,clients);await until(()=>local.get(a.deviceId)?.mode==="primary"&&observed.get(a.deviceId)?.authority?.epoch===epoch,"first promotion with no game");
    const p=await f.pull.pullLatestMatchState({deviceId:a.deviceId,tournamentId:tid,dispatch:()=>{}});assert.equal(p.hasLiveMatch,false);assert.equal(p.authorityEpoch,epoch);assert.equal(isPrimaryPullConfirmed(local.get(a.deviceId),tid),false);
    assert.equal(scoreboardPrimaryReady({device:local.get(a.deviceId),recoveryReady:true,authorityMatchesDevice:true,primaryAssignmentPending:true,pullStatus:"pulled"}),false);
    await f.pull.confirmLatestMatchState({deviceId:a.deviceId,tournamentId:tid,authorityEpoch:epoch});await until(()=>isPrimaryPullConfirmed(local.get(a.deviceId),tid),"operator confirmation");
    for(const team of ["A","B"])await saveRegisteredTeam(admin.db,tid,{action:"create",teamId:team,input:{teamName:team,player1:team+"1",player2:team+"2",ageGroup:"Open",address:""}});
    const match=await f.schedule.saveTournamentMatch(tid,{operation:"create",input:{round:"PREQF",label:"PQF1",teamAId:"A",teamBId:"B",gameFormat:15}});
    const engine=createScoringEngine();engine.loadPrematchData({matchId:match.id,tournamentMatchId:match.id,matchLabel:match.expected.label,round:"PREQF",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["A1","A2"]},teamB:{name:"B",players:["B1","B2"]},gameFormat:15});
    let owner=a,base=stateToken(null);const publish=async(game=engine.getState())=>{const ack=await f.liveWriter.writeMatchState(owner,game,owner.deviceId,tid,epoch,{allowed:[base],recovered:false});assert.equal(ack.written,true,ack.reason);base=stateToken(game);return ack;};
    await publish();const prepared=await verifier.verify(tid);assert.equal(audioScope(prepared.data.gameState),audioScope(engine.getState()));
    const audio=(target,scope,revision)=>fs.runTransaction(admin.db,tx=>writeAudioAssignment({tx,actorRef:device(admin),activeRef:fs.doc(admin.db,"appConfig","activeTournament"),liveRef:live(admin),publicRef:pub(admin),targetRef:target?fs.doc(admin.db,"devices",target.deviceId):null,actorId:admin.deviceId,targetId:target?.deviceId,uid:admin.uid,tournamentId:tid,expectedScope:scope,expectedAssignmentRevision:revision,timestamp:fs.serverTimestamp(),requireTrustedRoles:true}));
    await audio(a,audioScope(engine.getState()),0);await assert.rejects(audio(viewer,audioScope(engine.getState()),0),/assignment changed/);await until(()=>projection?.audioAssignment?.deviceId===a.deviceId,"prepared primary audio");
    // Another tab of this Primary must not mutate the device, authority or
    // audio assignment, even with different optional detected metadata.
    const primaryBefore=(await fs.getDocFromServer(device(a))).data(), liveBefore=(await fs.getDocFromServer(live(a))).data();
    await f.registration.registerApprovedDevice({db:a.db,uid:a.uid,roles:a.roles,deviceId:a.deviceId,deviceInfo:{deviceModel:"Pixel 9"},refreshExisting:()=>false,allowMetadataRefresh:()=>false});
    assert.deepEqual((await fs.getDocFromServer(device(a))).data(),primaryBefore);
    assert.deepEqual((await fs.getDocFromServer(live(a))).data(),liveBefore);

    engine.startMatch();await publish();const liveRead=await verifier.verify(tid);await assert.rejects(audio(viewer,"stale-session",liveRead.data.audioAssignment.revision),/Match preparation changed/);await audio(viewer,audioScope(engine.getState()),liveRead.data.audioAssignment.revision);await until(()=>projection?.audioAssignment?.deviceId===viewer.deviceId,"live projector audio");
    const before=fs.metrics();const adminReads=stats.adminReads;
    for(let i=0;i<6;i++){point(engine);await publish();await until(()=>projection?.revision===engine.getState().revision,"projector rally");}
    assert.equal(stats.adminReads,adminReads);assert.equal(stats.standbyOrdinaryCallbacks,0);assert.equal(observed.has(b.deviceId),false);assert.equal(fs.metrics().writes.live-before.writes.live,6);assert.equal(fs.metrics().writes.livePublic-before.writes.livePublic,6);stats.rallyWindow={private:fs.metrics().deliveries.live-before.deliveries.live,public:fs.metrics().deliveries.livePublic-before.deliveries.livePublic,adminReads:0,standbyReads:0};
    await fs.updateDoc(fs.doc(admin.db,"devices",b.deviceId),{mode:"active"});await until(()=>observed.get(b.deviceId)?.gameState?.revision===engine.getState().revision,"Active receives full state");point(engine);await publish();await until(()=>observed.get(b.deviceId)?.revision===engine.getState().revision,"Active receives rally");assert.ok(observed.get(b.deviceId).gameState.rallyHistory.length);
    await fs.updateDoc(fs.doc(admin.db,"devices",b.deviceId),{mode:"standby"});await until(()=>local.get(b.deviceId)?.mode==="standby"&&!observed.has(b.deviceId),"Active demotion");
    engine.pauseMatch();await publish();const paused=await verifier.verify(tid);await audio(a,audioScope(engine.getState()),paused.data.audioAssignment.revision);await until(()=>projection?.audioAssignment?.deviceId===a.deviceId,"paused primary audio");
    // Offline former Primary preserves its unsynchronized journal, while the new Primary pulls the server truth.
    const memory=new Map(), scope={projectId:a.app.options.projectId,userId:a.uid,deviceId:a.deviceId,tournamentId:tid};const journal=createRecoveryJournal(scope,{storage:{async put(r){memory.set(r.key,structuredClone(r));},async get(k){return memory.get(k);},async delete(k){memory.delete(k);}}});journal.initialize(engine.getState(),epoch,engine.getState(),true);await journal.flush();
    await fs.disableNetwork(a.db);engine.resumeMatch();point(engine);journal.capture(engine.getState());await journal.flush();pendingRecovery=true;
    const oldEpoch=epoch;epoch=await f.assign(admin,tid,b,clients);stats.handover++;await fs.enableNetwork(a.db);await until(()=>local.get(a.deviceId)?.mode==="standby"&&observed.get(a.deviceId)?.authority?.epoch===epoch,"exceptional former Primary validation");
    assert.equal(inspectRecovery(journal.get(),{scope,remote:observed.get(a.deviceId).gameState,authority:observed.get(a.deviceId).authority,device:local.get(a.deviceId),verified:true,pullConfirmed:false}),"authority-conflict");assert.ok(memory.get(journal.key).pendingLive);assert.equal((await f.liveWriter.writeMatchState(a,engine.getState(),a.deviceId,tid,oldEpoch)).written,false);
    await until(()=>local.get(b.deviceId)?.mode==="primary"&&observed.get(b.deviceId)?.authority?.epoch===epoch,"second promotion");
    const beforePull=await f.liveWriter.writeMatchState(b,engine.getState(),b.deviceId,tid,epoch);assert.equal(beforePull.reason,"manual-pull-required");
    const restored=validatePullServerData({serverData:(await fs.getDocFromServer(live(b))).data(),tournamentId:tid});engine.setFullState(restored.serverGame);assert.equal(engine.getState().rallyHistory.length,7);assert.equal(isPrimaryPullConfirmed(local.get(b.deviceId),tid),false);
    await fs.updateDoc(device(b),{requiresManualPull:false,lastPulledAuthorityEpoch:epoch,manualPullConfirmedEpoch:epoch,manualPullConfirmedAt:fs.serverTimestamp(),authorityTournamentId:tid});owner=b;base=stateToken(engine.getState());engine.resumeMatch();engine.undo();await publish();
    // Explicit operator resolution in the synthetic in-memory journal only,
    // retaining an exported copy. No real device recovery records are touched.
    const exported=structuredClone(memory.get(journal.key));assert.ok(exported.pendingLive);
    await journal.discard();pendingRecovery=false;reconcileA();assert.equal(observed.has(a.deviceId),false);assert.ok(exported.pendingLive);
    // Repeat handover and use the real application Pull and confirmation on the main client.
    epoch=await f.assign(admin,tid,a,clients);stats.handover++;await until(()=>local.get(a.deviceId)?.mode==="primary"&&observed.get(a.deviceId)?.authority?.epoch===epoch,"return handover");
    const pulled=await f.pull.pullLatestMatchState({deviceId:a.deviceId,tournamentId:tid,dispatch:()=>{}});assert.deepEqual(pulled.game.rallyHistory,engine.getState().rallyHistory);assert.equal(isPrimaryPullConfirmed(local.get(a.deviceId),tid),false);
    await f.pull.confirmLatestMatchState({deviceId:a.deviceId,tournamentId:tid,authorityEpoch:epoch});owner=a;base=stateToken(engine.getState());
    const sync=createLatestStateSync({write:publish});engine.resumeMatch();for(let i=0;i<4;i++){point(engine);void sync.enqueue(engine.getState());}await sync.flush();await until(()=>projection?.revision===engine.getState().revision,"rapid scoring");engine.undo();await publish();
    const current=await verifier.verify(tid);await audio(null,audioScope(engine.getState()),current.data.audioAssignment?.revision);await until(()=>projection?.audioAssignment?.deviceId===null,"disable all");
    while(!engine.getState().setResults.length)point(engine);engine.clearLastSetResult();engine.startMatch();while(!engine.getState().matchFinished)point(engine);await publish();const resultRef=f.tournament.tournamentSubDoc(tid,"matchResults",match.id);await assert.rejects(f.tournament.setActiveTournament(other),/acknowledg|result|persist/i);
    assert.equal((await f.result.savePermanentMatchResult({resultRef,payload:buildMatchResultPayload(engine.getState(),fs.serverTimestamp()),tournamentId:tid,resultDocumentId:match.id,deviceId:a.deviceId,expectedEpoch:epoch,guardExisting:true})).saved,true);
    await assert.rejects(fs.getDocFromServer(live(viewer)),e=>e.code==="permission-denied");await assert.rejects(audio(b,audioScope(engine.getState()),undefined),/eligible|prepared/);
    engine.startNewMatch();await publish();await f.tournament.setActiveTournament(other);const otherStatus=await verifier.verify(other);assert.equal(otherStatus.data.gameState,undefined);assert.equal(lastAdmin.tournamentId,other);assert.ok((await fs.getDocFromServer(resultRef)).exists());
    assert.equal(stats.standbyOrdinaryCallbacks,0);assert.ok(stats.exceptionCallbacks>0&&stats.activeCallbacks>0);assert.deepEqual(watchErrors,[]);
    for(const stop of stops.splice(0))stop();assert.equal(fs.metrics().activeListeners,0);
    // Concurrent authenticated assignments after switching to a fresh tournament.
    const concurrent=await Promise.allSettled([f.assign(admin,other,a,clients),f.assign(a,other,b,clients)]);
    assert.ok(concurrent.some(r=>r.status==="fulfilled"));const currentAuthority=(await fs.getDocFromServer(fs.doc(admin.db,"tournaments",other,"live","current"))).data().authority;
    const primaries=(await fs.getDocsFromServer(fs.collection(admin.db,"devices"))).docs.filter(d=>d.data().mode==="primary");assert.equal(primaries.length,1);assert.equal(primaries[0].id,currentAuthority.deviceId);stats.concurrentPrimary={fulfilled:concurrent.filter(r=>r.status==="fulfilled").length,primary:primaries.length};
    if(currentAuthority.deviceId===b.deviceId)await f.assign(admin,other,a,clients);
    // Revocation from an independent Admin account: actual protected Firestore
    // read fails, and the account subscription sees the new status for App cleanup.
    const managed=await f.load("firebase/userManagement.js");let accountDisabled=false;
    const stopAccount=fs.onSnapshot(fs.doc(b.db,"appUsers",b.uid),{includeMetadataChanges:true},s=>{if(verified(s))accountDisabled=s.data()?.disabled===true;});stops.push(stopAccount);
    await managed.manageAccount(admin.db,admin.uid,b.uid,{action:"update",roles:["referee"],disabled:true});await until(()=>accountDisabled,"revoked account subscription");
    await assert.rejects(fs.getDocFromServer(fs.doc(b.db,"tournaments",other,"live","current")),e=>e.code==="permission-denied");stats.revocationConfirmed=true;
    for(const stop of stops.splice(0))stop();assert.equal(fs.metrics().activeListeners,0);metricFile("phase8b-modes",{...stats,sdk:fs.metrics()});
  }finally{for(const stop of stops)stop();await f.close();}
});
