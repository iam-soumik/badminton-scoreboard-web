import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";
import { until, wait, stats, metricFile } from "./phase8-metrics.mjs";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { createRecoveryJournal, inspectRecovery, stateToken, resultIntent } from "../src/utils/durableRecovery.js";
import { buildMatchResultPayload, getMatchLabels } from "../src/utils/utility.js";
import { createTournamentDataCache, compactResult } from "../src/utils/tournamentDataCache.js";
import { validatePullServerData } from "../src/utils/pullStateValidation.js";
import { audioScope, createAudioController } from "../src/utils/audioManagement.js";
import { resultExpectation } from "../src/utils/historyResultTransaction.js";

const denied=promise=>assert.rejects(promise,e=>e.code==="permission-denied");
const sum=obj=>Object.values(obj).reduce((a,b)=>a+b,0);
const elapsed=at=>Math.round(performance.now()-at);
const score=(e,team)=>e.addPoint(e.getState().courtSides.left===team?"left":"right");
async function drain(s){while(s.getStatus().state==="syncing")await s.flush();assert.equal(s.getStatus().state,"synced",String(s.getStatus().error));}

test("Phase8 concurrent SDK clients, idle, pressure, recovery, handover, audio and security",{timeout:900000},async()=>{
  const started=performance.now(),f=await fixture("devices"),stops=[],metrics={populations:[],handover:[],securityDenials:0,offlineCycles:0,rapid:{},idle:{},memory:[],audioTransfers:0};
  const checkpoint=()=>metricFile("devices-progress",{...metrics,sdk:fs.metrics(),elapsedMs:elapsed(started)});
  let primary,engine,epoch,tid,liveRef,publicRef,baseline;
  try {
    const {saveRegisteredTeam}=await f.load("firebase/teamRegistration.js");
    const admin=await f.account(["admin","referee"],"primary",f.main);primary=admin;admin.mode="primary";
    const roster=[admin];tid=`${f.prefix}-outdoor`;const otherTid=`${f.prefix}-semi-indoor`;
    for(const [id,n]of [[tid,16],[otherTid,8]])await f.tournament.createTournament({id,name:id,teamCount:n,firstRound:n===16?"PREQF":"QF",gameFormat:15});
    await f.tournament.setActiveTournament(tid);epoch=await f.assign(admin,tid,admin,roster);
    liveRef=fs.doc(admin.db,"tournaments",tid,"live","current");publicRef=fs.doc(admin.db,"tournaments",tid,"livePublic","current");
    const pulled=await f.pull.pullLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,dispatch:()=>{}});assert.equal(pulled.authorityEpoch,epoch);await f.pull.confirmLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,authorityEpoch:epoch});
    for(const team of ["A","B"])await saveRegisteredTeam(admin.db,tid,{action:"create",teamId:team,input:{teamName:team,player1:team+"1",player2:team+"2",ageGroup:"Open",address:""}});
    const created=await f.schedule.saveTournamentMatch(tid,{operation:"create",input:{round:"PREQF",label:getMatchLabels("PREQF")[0],teamAId:"A",teamBId:"B",gameFormat:15}});
    const matchId=created.id;engine=createScoringEngine();engine.loadPrematchData({matchId,tournamentMatchId:matchId,matchLabel:created.expected.label,round:"PREQF",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["A1","A2"]},teamB:{name:"B",players:["B1","B2"]},gameFormat:15});baseline=stateToken(null);
    const ackMs=[];let calls=0;
    async function publish(game=engine.getState(),recovered=false){const at=performance.now();calls++;const response=await f.liveWriter.writeMatchState(primary,game,primary.deviceId,tid,epoch,{allowed:[baseline],recovered});assert.equal(response.written,true,response.reason);baseline=stateToken(game);ackMs.push(performance.now()-at);return response;}
    await publish();
    const planned=[["referee","active"],["referee","standby"],["viewer","projector"],["viewer","standby"],["admin","standby"],["referee","standby"],["viewer","projector"],["viewer","standby"],["referee","standby"],["admin","standby"],["referee","standby"],["viewer","projector"],["viewer","projector"],["viewer","standby"],["viewer","standby"],["referee","standby"],["viewer","projector"],["viewer","standby"],["viewer","projector"]];
    async function addClients(n){while(roster.length<n){const [role,mode]=planned[roster.length-1],d=await f.account([role],`device-${roster.length+1}`);d.mode=mode;if(mode!=="standby")await fs.updateDoc(fs.doc(admin.db,"devices",d.deviceId),{mode});roster.push(d);}}
    const subscriptionErrors=[];
    function subscribe(ref,callback){const stop=fs.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)callback(s);},e=>subscriptionErrors.push(e.code));stops.push(stop);return stop;}
    const observed=new Map(),ready=new Set(),playedKeys=new Set();const localEnabled=new Set();let latestAudio;
    function mountDevice(d){const prefix=d.deviceId;const child=(name,ref)=>subscribe(ref,()=>ready.add(`${prefix}:${name}`));child("account",fs.doc(d.db,"appUsers",d.uid));child("device",fs.doc(d.db,"devices",d.deviceId));child("pointer",fs.doc(d.db,"appConfig","activeTournament"));child("config",fs.doc(d.db,"tournaments",tid));
      const privateView=d.roles.some(role=>role==="admin"||role==="referee")&&d.mode!=="projector";
      const controller=d.mode==="projector"?createAudioController({play:()=>{d.announcements=(d.announcements||0)+1;const key=observed.get(prefix)?.gameState?.latestAnnouncement?.key;if(key){const deviceEvent=prefix+":"+key;assert.ok(!playedKeys.has(deviceEvent),"duplicate event on one device");playedKeys.add(deviceEvent);}},cancel:()=>{}}):null;
      subscribe(fs.doc(d.db,"tournaments",tid,privateView?"live":"livePublic","current"),snap=>{const data=snap.data();observed.set(prefix,data);ready.add(`${prefix}:live`);if(!privateView){assert.equal(data?.gameState?.rallyHistory,undefined);if(d.mode==="projector")latestAudio=data?.audioAssignment;controller?.observe({data,enabled:localEnabled.has(prefix),verified:true,online:true,initialized:true,device:{id:d.deviceId,mode:d.mode},tournamentId:tid});}});
      if(d!==admin&&d.roles.includes("admin")){child("devices",fs.collection(d.db,"devices"));child("accounts",fs.collection(d.db,"appUsers"));}
    }
    // Exercise the actual tournament cache leasing implementation for the scoring client's bracket.
    const cache=createTournamentDataCache({listen:(id,kind,next,error)=>fs.onSnapshot(fs.collection(admin.db,"tournaments",id,{teams:"teams",matches:"tournamentMatches",results:"resultSummaries"}[kind]),{includeMetadataChanges:true},s=>next({records:s.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>kind==="results"?compactResult({...d.data(),id:d.id}):({...d.data(),id:d.id})),verified:!s.metadata.fromCache&&!s.metadata.hasPendingWrites}),error)});
    let releaseCache=cache.acquire(tid);stops.push(()=>releaseCache());
    for(const n of [1,5,10,20]){
      const before=fs.metrics(),at=performance.now();await addClients(n);for(const d of roster)if(!ready.has(`${d.deviceId}:account`))mountDevice(d);
      await until(()=>roster.every(d=>["account","device","pointer","config","live"].every(k=>ready.has(`${d.deviceId}:${k}`))),"all independent SDK client snapshots",30000);
      if(n===1){engine.startMatch();await publish();}
      for(let i=0;i<4;i++){score(engine,i%2?"teamB":"teamA");await publish();}
      const final=engine.getState(),convergeAt=performance.now();await until(()=>roster.every(d=>observed.get(d.deviceId)?.revision===final.revision),`population ${n} convergence`);const convergence=elapsed(convergeAt);
      for(const d of roster)assert.deepEqual(observed.get(d.deviceId).gameState.score,final.score);
      const liveDevices=(await fs.getDocsFromServer(fs.collection(admin.db,"devices"))).docs;assert.equal(liveDevices.filter(s=>s.data().mode==="primary").length,1);
      if(n>1){const viewer=roster[4],active=roster[1];await denied(fs.getDocFromServer(fs.doc(viewer.db,"tournaments",tid,"live","current")));metrics.securityDenials++;await denied(fs.getDocFromServer(fs.doc(viewer.db,"appUsers",admin.uid)));metrics.securityDenials++;await denied(fs.getDocsFromServer(fs.collection(viewer.db,"tournaments",tid,"matchResults")));metrics.securityDenials++;await denied(fs.updateDoc(fs.doc(active.db,"tournaments",tid,"live","current"),{revision:final.revision+1}));metrics.securityDenials++;assert.equal((await f.liveWriter.writeMatchState(active,final,active.deviceId,tid,epoch)).written,false);}
      const after=fs.metrics();metrics.populations.push({n,elapsedMs:elapsed(at),convergenceAfterAckMs:convergence,roles:roster.map(d=>({roles:d.roles,mode:d.mode})),listeners:after.activeListeners,initialDeliveries:after.initialDeliveries-before.initialDeliveries,deliveries:sum(after.deliveries)-sum(before.deliveries),attempts:after.attempts-before.attempts,failedOperations:after.failedOperations-before.failedOperations});checkpoint();
    }
    assert.equal(subscriptionErrors.length,0);const projector=roster[3],active=roster[1];
    // Adapter-level real idle observation; 90-second heartbeat is modeled
    // separately with real SDK writes under the same live/mode condition.
    engine.pauseMatch();await publish();await until(()=>observed.get(projector.deviceId)?.revision===engine.getState().revision,"pause projection");await wait(300);
    const idleBefore=fs.metrics(),idleStart=performance.now();metrics.memory.push({at:"idleStart",...process.memoryUsage()});
    await wait(120000);
    const idleAfter=fs.metrics();metrics.memory.push({at:"idleEnd",...process.memoryUsage()});metrics.idle={elapsedMs:elapsed(idleStart),listeners:idleAfter.activeListeners,transactionAttempts:idleAfter.attempts-idleBefore.attempts,reads:sum(idleAfter.directReads)-sum(idleBefore.directReads),writes:sum(idleAfter.writes)-sum(idleBefore.writes),deliveries:sum(idleAfter.deliveries)-sum(idleBefore.deliveries),cacheEntries:cache.size(),note:"paused adapter listeners; no browser UI timers exercised"};assert.equal(metrics.idle.writes,0);assert.equal(metrics.idle.transactionAttempts,0);assert.equal(metrics.idle.listeners,idleBefore.activeListeners);checkpoint();
    // Real SDK heartbeat writes at the production 90-second cadence; this is an adapter model, not a mounted React timer.
    engine.resumeMatch();await publish();const heartbeatBefore=fs.metrics(),heartbeatStart=performance.now();await wait(90000);for(const device of [admin,active])await fs.updateDoc(fs.doc(device.db,"devices",device.deviceId),{lastHeartbeat:fs.serverTimestamp()});const heartbeatAfter=fs.metrics();metrics.heartbeat={elapsedMs:elapsed(heartbeatStart),eligibleDevices:2,writes:sum(heartbeatAfter.writes)-sum(heartbeatBefore.writes),modeled:true};assert.equal(metrics.heartbeat.writes,2);engine.pauseMatch();await publish();checkpoint();
    // Rapid pressure: first write delayed, subsequent local snapshots accumulate
    // behind one in-flight and one latest slot. Undo and re-score preserve history.
    await assert.rejects(f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:active.deviceId,expectedScope:audioScope(engine.getState())}),/eligible/);
    await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:projector.deviceId,expectedScope:audioScope(engine.getState())});metrics.audioTransfers++;localEnabled.add(projector.deviceId);await until(()=>latestAudio?.deviceId===projector.deviceId,"rapid audio assignment");
    engine.resumeMatch();await publish();const localMs=[],priorCalls=calls,beforeRally=engine.getState().rallyHistory.length;let depthMax=0;
    const sync=createLatestStateSync({write:async game=>{await wait(80);return publish(game);},onStatus:s=>{if(s.state==="syncing")depthMax=Math.max(depthMax,s.latestRevision>s.acknowledgedRevision?2:1);}});
    const burstAt=performance.now(),pending=[];for(let i=0;i<8;i++){const at=performance.now();score(engine,i%2?"teamB":"teamA");pending.push(sync.enqueue(engine.getState()));if(i===3){engine.undo();pending.push(sync.enqueue(engine.getState()));score(engine,"teamB");pending.push(sync.enqueue(engine.getState()));}localMs.push(performance.now()-at);}await Promise.all(pending);await drain(sync);
    const afterBurst=engine.getState();assert.equal(afterBurst.rallyHistory.length,beforeRally+8);assert.equal(stateToken((await fs.getDocFromServer(liveRef)).data().gameState),stateToken(afterBurst));metrics.rapid={localEvents:10,scoringRallies:9,liveWriteCalls:calls-priorCalls,localLatencyMs:stats(localMs),totalConvergenceMs:elapsed(burstAt),modeledMaxSlots:depthMax};assert.ok(metrics.rapid.liveWriteCalls<10);
    await until(()=>observed.get(projector.deviceId)?.revision===afterBurst.revision,"audio pressure convergence");assert.ok(projector.announcements>0);assert.equal(roster.filter(d=>d!==projector).reduce((n,d)=>n+(d.announcements||0),0),0);metrics.projectorAnnouncements=projector.announcements;const secondProjector=roster[7];localEnabled.delete(projector.deviceId);localEnabled.add(secondProjector.deviceId);await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:secondProjector.deviceId,expectedScope:audioScope(engine.getState())});metrics.audioTransfers++;await until(()=>latestAudio?.deviceId===secondProjector.deviceId,"audio transfer");assert.equal(secondProjector.announcements||0,0);
    const stale=await f.liveWriter.writeMatchState(primary,{...afterBurst,revision:afterBurst.revision-1},primary.deviceId,tid,epoch);assert.equal(stale.written,false);metrics.rapid.staleReason=stale.reason;
    const failAt=performance.now();let fail=true;const retry=createLatestStateSync({write:async game=>{if(fail){fail=false;throw Error("injected transient acknowledgement failure");}return publish(game);}});engine.pauseMatch();await assert.rejects(retry.enqueue(engine.getState()),/transient/);assert.equal(retry.getStatus().state,"failed");await retry.retry();await drain(retry);metrics.rapid.retryMs=elapsed(failAt);checkpoint();
    // Actual SDK network disable/enable with durable journal storage injection.
    const storageMap=new Map(),storage={async put(r){storageMap.set(r.key,structuredClone(r));},async get(k){return storageMap.get(k);},async delete(k){storageMap.delete(k);}};
    const scope={projectId:admin.app.options.projectId,userId:admin.uid,deviceId:admin.deviceId,tournamentId:tid};const journal=createRecoveryJournal(scope,{storage});journal.initialize(engine.getState(),epoch,engine.getState(),true);await journal.flush();
    for(let i=0;i<3;i++){await fs.disableNetwork(admin.db);engine.resumeMatch();score(engine,i%2?"teamB":"teamA");engine.undo();score(engine,i%2?"teamB":"teamA");engine.pauseMatch();journal.capture(engine.getState());await journal.flush();assert.equal(journal.get().pendingLive,true);await fs.enableNetwork(admin.db);
      const remote=(await fs.getDocFromServer(liveRef)).data(),device=(await fs.getDocFromServer(fs.doc(admin.db,"devices",admin.deviceId))).data();assert.equal(inspectRecovery(journal.get(),{scope,remote:remote.gameState,authority:remote.authority,device,verified:true,pullConfirmed:true}),"resume");await publish(engine.getState(),true);journal.acknowledge(engine.getState());await journal.flush();assert.equal(journal.get().pendingLive,false);metrics.offlineCycles++;}
    // Repeat handover across paused and live matches with exclusive assignment and mandatory
    // confirmation. Main uses real Pull adapter; other SDK client performs the
    // equivalent fresh read/validation and confirmation write under rules.
    await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:projector.deviceId,expectedScope:audioScope(engine.getState())});metrics.audioTransfers++;
    let previousEpoch=epoch;
    for(let i=0;i<20;i++){
      if(i%2===0){engine.resumeMatch();await publish();}else{engine.pauseMatch();await publish();}
      const old=primary,target=primary===admin?active:admin,at=performance.now();const oldState=engine.getState();
      let conflictJournal,conflictScope,conflictStorage;
      if(i===0){conflictScope={...scope};const records=new Map();conflictStorage={async put(r){records.set(r.key,structuredClone(r));},async get(k){return records.get(k);},async delete(k){records.delete(k);}};conflictJournal=createRecoveryJournal(conflictScope,{storage:conflictStorage});conflictJournal.initialize(oldState,epoch,oldState,true);await fs.disableNetwork(old.db);score(engine,"teamA");conflictJournal.capture(engine.getState());await conflictJournal.flush();}
      if(i%4===0&&i!==0){await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:old.deviceId,expectedScope:audioScope(oldState)});metrics.audioTransfers++;}
      epoch=await f.assign(i===0?roster[5]:admin,tid,target,[admin,active]);assert.equal(epoch,previousEpoch+1);previousEpoch=epoch;
      if(conflictJournal){await fs.enableNetwork(old.db);const remote=(await fs.getDocFromServer(liveRef)).data(),device=(await fs.getDocFromServer(fs.doc(old.db,"devices",old.deviceId))).data();assert.equal(inspectRecovery(conflictJournal.get(),{scope:conflictScope,remote:remote.gameState,authority:remote.authority,device,verified:true,pullConfirmed:false}),"authority-conflict");assert.ok((await conflictStorage.get(conflictJournal.key)).pendingLive);metrics.retainedAuthorityConflict=true;}
      const staleWrite=await f.liveWriter.writeMatchState(old,oldState,old.deviceId,tid,epoch-1);assert.equal(staleWrite.written,false);
      assert.equal((await f.liveWriter.writeMatchState(target,oldState,target.deviceId,tid,epoch)).reason,"manual-pull-required");
      if(target===admin){const p=await f.pull.pullLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,dispatch:()=>{}});assert.equal(p.authorityEpoch,epoch);engine.setFullState(p.game);await f.pull.confirmLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,authorityEpoch:epoch});}
      else {const [ds,ls]=await Promise.all([fs.getDocFromServer(fs.doc(active.db,"devices",active.deviceId)),fs.getDocFromServer(fs.doc(active.db,"tournaments",tid,"live","current"))]);assert.equal(ds.data().authorityEpoch,epoch);const data=validatePullServerData({serverData:ls.data(),tournamentId:tid});engine.setFullState(data.serverGame);await fs.updateDoc(ds.ref,{requiresManualPull:false,lastPulledAuthorityEpoch:epoch,manualPullConfirmedEpoch:epoch,manualPullConfirmedAt:fs.serverTimestamp(),authorityTournamentId:tid});}
      primary=target;baseline=stateToken(engine.getState());await publish();const live=(await fs.getDocFromServer(liveRef)).data();assert.equal(live.authority.deviceId,target.deviceId);if(i%4===0&&i!==0)assert.equal(live.audioAssignment.deviceId,null);metrics.handover.push({cycle:i+1,epoch,ms:elapsed(at),status:oldState.matchStatus,staleRejected:staleWrite.reason,offlineOldPrimary:i===0});
    }
    assert.equal(primary,admin);
    const contentionAt=performance.now(),beforeContention=epoch;const contenders=await Promise.allSettled([f.assign(admin,tid,active,[admin,active]),f.assign(roster[5],tid,admin,[admin,active])]);const contentionLive=(await fs.getDocFromServer(liveRef)).data(),contentionDevices=(await fs.getDocsFromServer(fs.collection(admin.db,"devices"))).docs.filter(d=>d.data().mode==="primary");assert.ok(contenders.some(r=>r.status==="fulfilled"));assert.equal(contentionDevices.length,1);assert.equal(contentionDevices[0].id,contentionLive.authority.deviceId);assert.ok(contentionLive.authority.epoch>beforeContention);metrics.concurrentAssignment={fulfilled:contenders.filter(r=>r.status==="fulfilled").length,rejected:contenders.filter(r=>r.status==="rejected").length,epochBefore:beforeContention,epochAfter:contentionLive.authority.epoch,ms:elapsed(contentionAt)};epoch=contentionLive.authority.deviceId===admin.deviceId?contentionLive.authority.epoch:await f.assign(admin,tid,admin,[admin,active]);const restored=await f.pull.pullLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,dispatch:()=>{}});engine.setFullState(restored.game);await f.pull.confirmLatestMatchState({deviceId:admin.deviceId,tournamentId:tid,authorityEpoch:epoch});baseline=stateToken(engine.getState());
    await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:projector.deviceId,expectedScope:audioScope(engine.getState())});metrics.audioTransfers++;await until(()=>latestAudio?.deviceId===projector.deviceId,"projector assignment");await f.audio.assignMatchAudio({tournamentId:tid,actorId:admin.deviceId,targetId:null,expectedScope:audioScope(engine.getState())});await until(()=>latestAudio?.deviceId===null,"disable all");metrics.audioTransfers++;
    // Refresh the clean journal base after authority handover; retain any unresolved record.
    assert.equal(journal.get().pendingLive,false);journal.initialize(engine.getState(),epoch,engine.getState(),true);await journal.flush();
    // Extended offline completion and journal intent, result persistence.
    await fs.disableNetwork(admin.db);engine.resumeMatch();while(!engine.getState().setResults.length){score(engine,"teamA");}engine.clearLastSetResult();engine.startMatch();while(!engine.getState().matchFinished)score(engine,"teamA");const complete=engine.getState();const payload=buildMatchResultPayload(complete,fs.serverTimestamp());journal.capture(complete,resultIntent("save",matchId,epoch,resultExpectation(payload)));await journal.flush();assert.ok(journal.get().resultOperation);await fs.enableNetwork(admin.db);await publish(complete,true);const resultRef=f.tournament.tournamentSubDoc(tid,"matchResults",matchId);await assert.rejects(f.tournament.setActiveTournament(otherTid),/acknowledg|result|persist/i);await f.result.savePermanentMatchResult({resultRef,payload,tournamentId:tid,resultDocumentId:matchId,deviceId:admin.deviceId,expectedEpoch:epoch,guardExisting:true});journal.acknowledge(complete);journal.setResult(null);await journal.flush();assert.equal(journal.get().pendingLive,false);metrics.offlineCompletionRallies=complete.rallyHistory.length;
    // Result remains canonical after switch; an unauthorized Viewer cannot mutate it.
    await denied(fs.updateDoc(fs.doc(projector.db,"tournaments",tid,"matchResults",matchId),{winner:"teamB"}));metrics.securityDenials++;engine.startNewMatch();await publish();await f.tournament.setActiveTournament(otherTid);assert.equal((await fs.getDocFromServer(resultRef)).data().rallyHistory.length,complete.rallyHistory.length);
    for(const stop of stops.splice(0))stop();metrics.cacheEntriesAfterRelease=cache.size();metrics.ackLatencyMs=stats(ackMs);metrics.elapsedMs=elapsed(started);metrics.memory.push({at:"cleanup",...process.memoryUsage()});metrics.sdk=fs.metrics();assert.equal(metrics.sdk.activeListeners,0);assert.equal(metrics.handover.length,20);metricFile("devices",metrics);
  }finally{for(const stop of stops)stop();await f.close();}
});
