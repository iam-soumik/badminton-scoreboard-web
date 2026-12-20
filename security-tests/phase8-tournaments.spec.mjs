import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";
import { until, stats, metricFile, documentBytes, wait } from "./phase8-metrics.mjs";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { createRecoveryJournal, stateToken } from "../src/utils/durableRecovery.js";
import { getMatchLabels, getSelectableMatches, buildMatchResultPayload } from "../src/utils/utility.js";
import { decodeCourtState, buildRallyHistoryPayload } from "../src/utils/rallyHistory.js";
import { audioScope, createAudioController } from "../src/utils/audioManagement.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { subscribeToLiveMatch, scoreboardPrimaryReady } from "../src/utils/liveMatchListener.js";
import { createAdminLiveVerifier } from "../src/utils/adminLiveVerification.js";
import { createTournamentDataCache } from "../src/utils/tournamentDataCache.js";
import { watchActiveTournament } from "../src/utils/activeTournamentSubscription.js";
import { writeAudioAssignment } from "../src/utils/audioAssignmentTransaction.js";

const scenario=process.env.PHASE8_WORKLOAD||"normal15";
if(!["normal15","normal21","max15","max21"].includes(scenario))throw Error("Unknown workload");
const counts=process.env.PHASE8_TEAM_COUNT?[Number(process.env.PHASE8_TEAM_COUNT)]:[16,8];
if(counts.some(n=>![16,8].includes(n)))throw Error("Unknown team count");
const format=scenario.endsWith("21")?21:15, maximum=scenario.startsWith("max"), cap=format===15?21:30;
const optimized=process.env.PHASE8B_OPTIMIZED==="true", metricPrefix=optimized?"phase8b-":"";
const scoreTeam=(engine,team)=>engine.addPoint(engine.getState().courtSides.left===team?"left":"right");
function sequence(winner,loserPoints,winnerPoints){const other=winner==="teamA"?"teamB":"teamA",list=[];for(let i=0;i<loserPoints;i++)list.push(winner,other);for(let i=loserPoints;i<winnerPoints;i++)list.push(winner);return list;}
async function drain(sync){while(sync.getStatus().state==="syncing")await sync.flush();assert.equal(sync.getStatus().state,"synced",String(sync.getStatus().error));}

test(`Phase8 ${scenario}: complete 16 and 8 team tournaments`,{timeout:900000},async()=>{
  const start=performance.now(),f=await fixture(scenario);let stop=()=>{};
  const summary={scenario,format,defaultFormat:15,accelerated:true,burstSize:maximum?24:1,tournaments:[],elapsedMs:0};
  try{
    const {saveRegisteredTeam}=await f.load("firebase/teamRegistration.js");
    const primary=await f.account(["admin","referee"],"primary",f.main), viewer=await f.account(["viewer"],"projector");
    const standby=optimized?await f.account(["referee"],"standby"):null, admin=optimized?await f.account(["admin"],"admin"):null;
    await fs.updateDoc(fs.doc(primary.db,"devices",viewer.deviceId),{mode:"projector"});
    let first=true;
    for(const count of counts){
      const tid=`${f.prefix}-${count}`,firstRound=count===16?"PREQF":"QF",msStart=performance.now();
      const t={id:tid,teamCount:count,expectedMatches:count-1,matches:0,scoringEvents:0,effectiveRallies:0,undos:0,pauses:0,liveWriteCalls:0,resultSaves:0,resultDeletes:0,publicCallbacks:0,privateMaxBytes:0,publicMaxBytes:0,privateSteadyPayloadBytes:0,publicSteadyPayloadBytes:0,resultMaxBytes:0,summaryMaxBytes:0,recoveryMaxBytes:0,historyMaxBytes:0,retainedResultBytes:0,announcements:0,localLatencyMs:[],ackLatencyMs:[],convergenceMs:[],coalescedEnqueues:0};
      await f.tournament.createTournament({id:tid,name:tid,teamCount:count,firstRound,gameFormat:15});
      const cfg=(await fs.getDocFromServer(f.tournament.tournamentDoc(tid))).data();assert.equal(cfg.teamCount,count);assert.equal(cfg.gameFormat,15);assert.equal(cfg.firstRound,firstRound);
      await f.tournament.setActiveTournament(tid);
      if(first)await f.assign(primary,tid,primary,[primary]);first=false;
      const pulled=await f.pull.pullLatestMatchState({tournamentId:tid,deviceId:primary.deviceId,dispatch:()=>{}});assert.equal(pulled.hasLiveMatch,false);const epoch=pulled.authorityEpoch;
      await f.pull.confirmLatestMatchState({tournamentId:tid,deviceId:primary.deviceId,authorityEpoch:epoch});
      const teams=Array.from({length:count},(_,i)=>({id:`team${i+1}`,teamName:`Team ${i+1}`,players:[`P${i+1}a`,`P${i+1}b`]}));
      for(const team of teams)await saveRegisteredTeam(primary.db,tid,{action:"create",teamId:team.id,input:{teamName:team.teamName,player1:team.players[0],player2:team.players[1],ageGroup:"Open",address:""}});
      let projection,listenerError;const ctrl=createAudioController({play:()=>t.announcements++,cancel:()=>{}});
      const pubRef=fs.doc(viewer.db,"tournaments",tid,"livePublic","current");stop=fs.onSnapshot(pubRef,{includeMetadataChanges:true},snap=>{if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;projection=snap.data();t.publicCallbacks++;if(projection)t.publicMaxBytes=Math.max(t.publicMaxBytes,documentBytes(pubRef.path,projection));ctrl.observe({data:projection,verified:true,online:true,initialized:true,device:{id:viewer.deviceId,mode:"projector"},tournamentId:tid});},e=>listenerError=e);
      const publicStop=stop, extraStops=[];stop=()=>{publicStop();for(const close of extraStops.splice(0))close();};
      let verifier,verifiedStatus,privateRevision;
      if(optimized){
        t.optimization={standbyCallbacks:0,primaryCallbacks:0,adminOnDemand:0,commonConfirmed:0,phase7Confirmed:0};
        const verified=s=>!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
        const common=new Set();
        for(const client of [primary,standby,admin,viewer]){
          for(const [kind,ref] of [["account",fs.doc(client.db,"appUsers",client.uid)],["device",fs.doc(client.db,"devices",client.deviceId)]])extraStops.push(fs.onSnapshot(ref,{includeMetadataChanges:true},s=>{if(verified(s))common.add(`${client.deviceId}:${kind}`);}));
          extraStops.push(watchActiveTournament({watchPointer:(receive,error)=>fs.onSnapshot(fs.doc(client.db,"appConfig","activeTournament"),{includeMetadataChanges:true},receive,error),watchConfig:(id,receive,error)=>fs.onSnapshot(fs.doc(client.db,"tournaments",id),{includeMetadataChanges:true},receive,error),onChange:cfg=>{if(cfg?.id===tid&&cfg._serverVerified)common.add(`${client.deviceId}:tournament`);}}));
        }
        const watch=(client,mode,callback)=>subscribeToLiveMatch({subscribe:fs.onSnapshot,ref:fs.doc(client.db,"tournaments",tid,"live","current"),mode,onData:s=>{if(verified(s))callback(s);},onError:e=>listenerError=e});
        extraStops.push(watch(primary,"primary",s=>{t.optimization.primaryCallbacks++;privateRevision=s.data()?.revision;}));
        extraStops.push(watch(standby,"standby",()=>t.optimization.standbyCallbacks++));
        verifier=createAdminLiveVerifier({read:id=>{t.optimization.adminOnDemand++;return fs.getDocFromServer(fs.doc(admin.db,"tournaments",id,"live","current"));},publish:s=>verifiedStatus=s});
        extraStops.push(()=>verifier.cancel());assert.ok(await verifier.verify(tid));
        const collections={teams:"teams",matches:"tournamentMatches",results:"resultSummaries"};
        const cache=createTournamentDataCache({listen:(id,kind,receive,error)=>fs.onSnapshot(fs.collection(primary.db,"tournaments",id,collections[kind]),{includeMetadataChanges:true},s=>{if(verified(s))t.optimization.phase7Confirmed++;receive({records:s.docs.map(d=>({...d.data(),id:d.id})),verified:verified(s)});},error)});
        const eligible=scoreboardPrimaryReady({device:{mode:"primary",primaryAssignmentEpoch:epoch},recoveryReady:true,authorityMatchesDevice:true,primaryAssignmentPending:false,pullStatus:"confirmed"});
        extraStops.push(cache.acquire(eligible?tid:null));
        await until(()=>common.size===12,"common account/device/pointer/config watches");t.optimization.commonConfirmed=common.size;
      }
      const engine=createScoringEngine(),matches=[],results=[];let baseline=stateToken(null);
      const sync=createLatestStateSync({write:async game=>{const before=performance.now();t.liveWriteCalls++;const ack=await f.sync.pushMatchState(game,primary.deviceId,tid,epoch,{allowed:[baseline],recovered:false});assert.equal(ack.written,true,ack.reason);baseline=stateToken(game);t.ackLatencyMs.push(performance.now()-before);return ack;}});
      const path=`tournaments/${tid}/live/current`,publicPath=`tournaments/${tid}/livePublic/current`;
      function measure(game){const full={gameState:{...game,syncAuthorityEpoch:epoch},authority:{deviceId:primary.deviceId,epoch,tournamentId:tid,assignedAt:{seconds:0,nanoseconds:0}},tournamentId:tid,updatedAt:{seconds:0,nanoseconds:0},updatedBy:primary.deviceId,revision:game.revision};const bytes=documentBytes(path,full);t.privateMaxBytes=Math.max(t.privateMaxBytes,bytes);t.privateSteadyPayloadBytes+=bytes;t.publicSteadyPayloadBytes+=documentBytes(publicPath,projectLive(full));}
      const publish=async()=>{const game=engine.getState();measure(game);await sync.enqueue(game);await drain(sync);};
      let entrants=teams;
      for(const round of (count===16?["PREQF","QF","SF","F"]:["QF","SF","F"])){
        const scheduled=[];for(let i=0;i<entrants.length;i+=2){const input={label:getMatchLabels(round)[i/2],round,teamAId:entrants[i].id,teamBId:entrants[i+1].id,gameFormat:format};const created=await f.schedule.saveTournamentMatch(tid,{operation:"create",input});scheduled.push({...created.expected,id:created.id});}matches.push(...scheduled);const winners=[];
        for(const match of scheduled){assert.equal(getSelectableMatches(matches,results,teams,firstRound)[0].id,match.id);const A=teams.find(team=>team.id===match.teamAId),B=teams.find(team=>team.id===match.teamBId);
          engine.loadPrematchData({matchId:match.id,tournamentMatchId:match.id,matchLabel:match.label,round,teamAId:A.id,teamBId:B.id,teamA:{name:A.teamName,players:A.players},teamB:{name:B.teamName,players:B.players},gameFormat:format});await publish();
          const special=t.matches===0;
          if(optimized){const fresh=await verifier.verify(tid);assert.equal(audioScope(fresh.data.gameState),audioScope(engine.getState()));}
          if(special){if(optimized){await fs.runTransaction(admin.db,tx=>writeAudioAssignment({tx,actorId:admin.deviceId,actorRef:fs.doc(admin.db,"devices",admin.deviceId),activeRef:fs.doc(admin.db,"appConfig","activeTournament"),liveRef:fs.doc(admin.db,"tournaments",tid,"live","current"),publicRef:fs.doc(admin.db,"tournaments",tid,"livePublic","current"),targetRef:fs.doc(admin.db,"devices",viewer.deviceId),uid:admin.uid,targetId:viewer.deviceId,tournamentId:tid,expectedScope:audioScope(engine.getState()),expectedAssignmentRevision:Number(verifiedStatus.data.audioAssignment?.revision)||0,timestamp:fs.serverTimestamp(),requireTrustedRoles:true}));assert.ok(await verifier.verify(tid));}else await f.audio.assignMatchAudio({tournamentId:tid,actorId:primary.deviceId,targetId:viewer.deviceId,expectedScope:audioScope(engine.getState())});await until(()=>projection?.audioAssignment?.deviceId===viewer.deviceId,"prepared audio assignment");}
          const gameWinners=maximum||t.matches%3===1?["teamA","teamB","teamA"]:["teamA","teamA"];
          for(const [g,winner] of gameWinners.entries()){
            engine.clearLastSetResult();engine.startMatch();await publish();
            if(special&&g===0){engine.pauseMatch();await publish();t.pauses++;engine.resumeMatch();await publish();}
            const loserPoints=maximum?cap-1:(t.matches%3===0?Math.max(0,format-2):3+g),winnerPoints=maximum?cap:format;
            const list=sequence(winner,loserPoints,winnerPoints);let pending=[];
            for(const [i,team]of list.entries()){
              const now=performance.now();scoreTeam(engine,team);t.localLatencyMs.push(performance.now()-now);t.scoringEvents++;
              if(special&&g===0&&i===4){engine.undo();t.undos++;scoreTeam(engine,team);t.scoringEvents++;}
              const game=engine.getState();measure(game);pending.push(sync.enqueue(game));t.coalescedEnqueues++;
              if(game.thirdGameSwapPending||pending.length>=summary.burstSize||i===list.length-1){await Promise.all(pending);pending=[];await drain(sync);if(game.thirdGameSwapPending){engine.confirmThirdSetSwap();await publish();}}
            }
            assert.equal(engine.getState().setResults[g][winner],winnerPoints);
          }
          let completed=engine.getState();assert.equal(completed.matchFinished,true);const hist=buildRallyHistoryPayload(completed);assert.equal(hist.historyComplete,true);assert.equal(hist.stateHistoryComplete,true);assert.equal(hist.rallyHistory.length,hist.rallyCount);assert.equal(hist.gameInitialStates.length,gameWinners.length);if(maximum)assert.equal(hist.rallyCount,format===15?123:177);
          for(const rally of hist.rallyHistory)assert.ok(decodeCourtState(rally.after));
          const resultRef=f.tournament.tournamentSubDoc(tid,"matchResults",match.id);
          async function save(){const payload=buildMatchResultPayload(engine.getState(),fs.serverTimestamp());assert.equal((await f.result.savePermanentMatchResult({resultRef,payload,tournamentId:tid,resultDocumentId:match.id,deviceId:primary.deviceId,expectedEpoch:epoch,guardExisting:true})).saved,true);t.resultSaves++;}
          await save();
          if(special){engine.undo();t.undos++;await publish();assert.equal((await f.result.deletePermanentMatchResult({resultRef,tournamentId:tid,deviceId:primary.deviceId,expectedEpoch:epoch})).deleted,true);t.resultDeletes++;scoreTeam(engine,"teamA");t.scoringEvents++;await publish();await save();completed=engine.getState();}
          const persisted=(await fs.getDocFromServer(resultRef)).data();assert.deepEqual(persisted.rallyHistory,completed.rallyHistory);assert.deepEqual(persisted.gameInitialStates,completed.gameInitialStates);assert.equal(persisted.winnerTeamId,A.id);
          const resultBytes=documentBytes(resultRef.path,persisted);t.resultMaxBytes=Math.max(t.resultMaxBytes,resultBytes);t.retainedResultBytes+=resultBytes;t.historyMaxBytes=Math.max(t.historyMaxBytes,documentBytes(resultRef.path,{rallyHistory:persisted.rallyHistory,gameInitialStates:persisted.gameInitialStates}));
          const summaryRef=fs.doc(viewer.db,"tournaments",tid,"resultSummaries",match.id),publicResult=(await fs.getDocFromServer(summaryRef)).data();assert.equal(publicResult.rallyHistory,undefined);t.summaryMaxBytes=Math.max(t.summaryMaxBytes,documentBytes(summaryRef.path,publicResult));
          const at=performance.now();await until(()=>projection?.revision===completed.revision,"public convergence");t.convergenceMs.push(performance.now()-at);assert.deepEqual(projection.gameState.setResults,completed.setResults);assert.equal(projection.gameState.rallyHistory,undefined);
          if(optimized){await until(()=>privateRevision===completed.revision,"private Primary convergence");assert.equal(t.optimization.standbyCallbacks,0);assert.ok(await verifier.verify(tid));}
          if(special){const memory=new Map();const journal=createRecoveryJournal({projectId:primary.app.options.projectId,userId:primary.uid,deviceId:primary.deviceId,tournamentId:tid},{storage:{async put(record){memory.set(record.key,structuredClone(record));},async get(key){return memory.get(key);},async delete(key){memory.delete(key);}}});journal.initialize(completed,epoch);journal.capture(completed);await journal.flush();t.recoveryMaxBytes=Buffer.byteLength(JSON.stringify(journal.get()));}
          results.push({...persisted,id:match.id});winners.push(A);t.matches++;t.effectiveRallies+=persisted.rallyCount;engine.startNewMatch();await publish();if(special)await until(()=>projection?.revision===engine.getState().revision&&projection.audioAssignment?.deviceId===null,"New Match audio reset");
        }entrants=winners;
      }
      assert.equal(t.matches,count-1);assert.equal(matches.filter(m=>m.round==="F").length,1);assert.equal(getSelectableMatches(matches,results,teams,firstRound).length,0);assert.equal((await fs.getDocsFromServer(f.tournament.tournamentCollection(tid,"matchResults"))).size,count-1);assert.equal(listenerError,undefined);assert.ok(t.announcements>0);
      const before=t.liveWriteCalls;await sync.enqueue(engine.getState());await wait(100);assert.equal(t.liveWriteCalls,before);stop();stop=()=>{};
      t.localLatencyMs=stats(t.localLatencyMs);t.ackLatencyMs=stats(t.ackLatencyMs);t.convergenceMs=stats(t.convergenceMs);t.elapsedMs=Math.round(performance.now()-msStart);summary.tournaments.push(t);metricFile(`${metricPrefix}${scenario}-${count}`,{...t,sdkCumulative:fs.metrics()});
    }
    if(counts.length===2)await f.tournament.setActiveTournament(summary.tournaments[0].id);for(const t of summary.tournaments)assert.equal((await fs.getDocsFromServer(f.tournament.tournamentCollection(t.id,"matchResults"))).size,t.expectedMatches);
    summary.elapsedMs=Math.round(performance.now()-start);summary.sdk=fs.metrics();assert.equal(summary.sdk.activeListeners,0);assert.ok(summary.sdk.transactionCalls>0);assert.equal(summary.tournaments.reduce((n,t)=>n+t.matches,0),counts.reduce((n,c)=>n+c-1,0));metricFile(`${metricPrefix}${counts.length===2?scenario:`${scenario}-${counts[0]}-run`}`,summary);
  }finally{stop();await f.close();}
});
