// Explicit opt-in diagnostic, not part of npm test; never connects to production.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, updateDoc, writeBatch, serverTimestamp, terminate } from "firebase/firestore";
import { registerApprovedDevice } from "../src/utils/deviceRegistration.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { createRecoveryJournal, inspectRecovery, stateToken, resultIntent } from "../src/utils/durableRecovery.js";
import { resultExpectation } from "../src/utils/historyResultTransaction.js";
import { audioScope, createAudioController } from "../src/utils/audioManagement.js";

const projectId = "demo-badminton-security-tests";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099") throw Error("Isolated local emulator required");
process.env.VITE_USE_FIREBASE_EMULATOR = "true";
process.env.VITE_USE_FIREBASE_TEST_EMULATOR = "true";
const password = "local-probe-only-password";
const tournamentId = "phase10c-sync-probe";
const log = (name, value) => console.log(name, JSON.stringify(value));
const fields = g => ({ revision:g.revision, status:g.matchStatus, score:g.score, teams:[g.prematch.teamAId,g.prematch.teamBId], rallies:g.rallyHistory?.length });
const vite = await createServer({ configFile:false, mode:"development", server:{ middlewareMode:true, watch:null, ws:false } });
let app, db, viewerApp, viewerDb;
try {
  const config = await vite.ssrLoadModule("/src/firebase/firebase.js");
  ({app,db} = config);
  assert.equal(config.usingTestEmulator,true); assert.equal(app.options.projectId,projectId);
  const {auth} = await vite.ssrLoadModule("/src/firebase/auth.js");
  const {createTournament,setActiveTournament,tournamentLiveDoc,tournamentSubDoc} = await vite.ssrLoadModule("/src/utils/tournament.js");
  const {saveTournamentMatch} = await vite.ssrLoadModule("/src/firebase/tournamentMatchManagement.js");
  const {pushMatchState} = await vite.ssrLoadModule("/src/firebase/matchSync.js");
  const {savePermanentMatchResult} = await vite.ssrLoadModule("/src/firebase/resultPersistence.js");
  const {assignMatchAudio} = await vite.ssrLoadModule("/src/firebase/audioAssignment.js");
  const {pullLatestMatchState,confirmLatestMatchState} = await vite.ssrLoadModule("/src/utils/syncMatchManually.js");

  async function account(a,d,role,label) {
    const email = "sync-probe-"+label+"@test.invalid";
    const {user} = await createUserWithEmailAndPassword(a,email,password);
    // Only trusted account approval is seeded. Every match/authority write is rules-enforced.
    const response = await fetch("http://127.0.0.1:18080/v1/projects/"+projectId+"/databases/(default)/documents/appUsers/"+user.uid,{
      method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},
      body:JSON.stringify({fields:{roles:{arrayValue:{values:[{stringValue:role}]}},disabled:{booleanValue:false}}})
    });
    assert.ok(response.ok,await response.text());
    const deviceId="sync-probe-"+label;
    await registerApprovedDevice({db:d,uid:user.uid,roles:[role],deviceId,systemName:"Diagnostic"});
    return {email,uid:user.uid,deviceId};
  }
  const admin=await account(auth,db,"admin","admin"); await signOut(auth);
  const ref=await account(auth,db,"referee","ref"); await signOut(auth);
  const nextRef=await account(auth,db,"referee","next"); await signOut(auth);
  viewerApp=initializeApp({projectId,apiKey:"demo-test-only"},"sync-probe-viewer");
  const viewerAuth=getAuth(viewerApp); connectAuthEmulator(viewerAuth,"http://127.0.0.1:19099",{disableWarnings:true});
  viewerDb=getFirestore(viewerApp); connectFirestoreEmulator(viewerDb,"127.0.0.1",18080);
  const viewer=await account(viewerAuth,viewerDb,"viewer","projector");
  const as=async user=>{ if(auth.currentUser?.uid!==user.uid){await signOut(auth);await signInWithEmailAndPassword(auth,user.email,password);} };
  await as(admin);
  await createTournament({id:tournamentId,name:"Sync diagnostic",teamCount:8,firstRound:"QF",gameFormat:15});
  await setActiveTournament(tournamentId);
  await updateDoc(doc(db,"devices",viewer.deviceId),{mode:"projector"});
  await updateDoc(doc(db,"devices",nextRef.deviceId),{mode:"active"});
  const liveRef=tournamentLiveDoc(tournamentId), publicRef=tournamentLiveDoc(tournamentId,true);
  const authPatch=(deviceId,epoch)=>({mode:"primary",authorityEpoch:epoch,primaryAssignmentEpoch:epoch,authorityTournamentId:tournamentId,requiresManualPull:true,manualPullConfirmedEpoch:null,authorityClaimedAt:serverTimestamp()});
  async function assign(deviceId,epoch,previous) {
    const current=(await getDocFromServer(liveRef)).data();
    const authority={deviceId,epoch,tournamentId,assignedAt:serverTimestamp()};
    const batch=writeBatch(db);
    if(previous) batch.update(doc(db,"devices",previous),{mode:"standby",authorityReleasedAt:serverTimestamp(),authorityRevokedAt:serverTimestamp(),manualPullConfirmedEpoch:null});
    batch.update(doc(db,"devices",deviceId),authPatch(deviceId,epoch));
    batch.set(liveRef,{...current,authority,tournamentId});
    batch.set(publicRef,projectLive({...current,authority,tournamentId}));
    await batch.commit();
  }
  await assign(ref.deviceId,10);
  const teams=Array.from({length:8},(_,i)=>({id:"team"+(i+1),teamName:"Team "+(i+1),players:["P"+(i+1)+"a","P"+(i+1)+"b"]}));
  for(const team of teams) await setDoc(tournamentSubDoc(tournamentId,"teams",team.id),{teamName:team.teamName,players:team.players});
  await as(ref);
  const pulled=await pullLatestMatchState({deviceId:ref.deviceId,tournamentId,dispatch:()=>{}});
  assert.equal(pulled.hasLiveMatch,false);
  await confirmLatestMatchState({deviceId:ref.deviceId,tournamentId,authorityEpoch:10});
  for(let i=0;i<2;i++) await saveTournamentMatch(tournamentId,{operation:"create",input:{label:"QF"+(i+1),round:"QF",teamAId:teams[2*i].id,teamBId:teams[2*i+1].id,gameFormat:15}});
  const engine=createScoringEngine();
  const scope={projectId,userId:ref.uid,deviceId:ref.deviceId,tournamentId};
  // Exercise production journal logic using a deterministic in-memory storage
  // adapter; no real browser recovery records are accessed.
  let stored;
  const storage={get:async()=>structuredClone(stored),put:async value=>{stored=structuredClone(value)},delete:async()=>{stored=undefined}};
  const journal=createRecoveryJournal(scope,{storage});
  journal.initialize(engine.getState(),10,null,true); await journal.flush();
  const sync=createLatestStateSync({write:async game=>{
    const old=journal.get(), generation=journal.generation();
    journal.markSending(game); await journal.flush();
    const ack=await pushMatchState(game,ref.deviceId,tournamentId,10,{allowed:[old.baseline,old.inFlight],recovered:false});
    if(!ack.written) throw Error(ack.reason);
    journal.acknowledge(game,generation); await journal.flush(); return ack;
  }});
  const publish=async()=>{const game=engine.getState();journal.capture(game);await sync.enqueue(game);assert.equal(sync.getStatus().state,"synced");};
  const rejectPublish=async label=>{
    const game=engine.getState();journal.capture(game);
    await assert.rejects(sync.enqueue(game),error=>{log(label,{code:error.code,message:error.message});return error.code==="permission-denied";});
    await journal.flush(); assert.equal(sync.getStatus().state,"failed");assert.equal(journal.get().pendingLive,true);
  };
  const prep=i=>{const A=teams[2*i],B=teams[2*i+1],id="QF"+(i+1);engine.loadPrematchData({matchId:id,tournamentMatchId:id,matchLabel:id,round:"QF",teamAId:A.id,teamBId:B.id,teamA:{name:A.teamName,players:A.players},teamB:{name:B.teamName,players:B.players},gameFormat:15});};
  const point=()=>engine.addPoint(engine.getState().courtSides.left==="teamA"?"left":"right");
  const read=async()=>({private:(await getDocFromServer(liveRef)).data(),public:(await getDocFromServer(doc(viewerDb,"tournaments",tournamentId,"livePublic","current"))).data()});
  const finishSet=()=>{while(engine.getState().started && !engine.getState().matchFinished)point();};
  const resultRef=id=>tournamentSubDoc(tournamentId,"matchResults",id);
  const save=async id=>savePermanentMatchResult({resultRef:resultRef(id),payload:buildMatchResultPayload(engine.getState(),serverTimestamp()),tournamentId,resultDocumentId:id,deviceId:ref.deviceId,expectedEpoch:10,guardExisting:true});
  // Control: normal preparation, start, first rally, and completed match/result.
  prep(0);await publish();engine.startMatch();await publish();point();await publish();
  let server=await read(); assert.deepEqual(server.private.gameState.score,{teamA:1,teamB:0});assert.deepEqual(server.public.gameState.score,server.private.gameState.score);
  log("CONTROL_LIVE",fields(server.private.gameState));
  finishSet();await publish();engine.clearLastSetResult();engine.startMatch();await publish();finishSet();await publish();
  assert.equal(engine.getState().matchFinished,true);assert.equal((await save("QF1")).saved,true);
  assert.equal((await getDocFromServer(resultRef("QF1"))).exists(),true);
  log("CONTROL_RESULT",fields(engine.getState()));
  engine.startNewMatch();await publish();

  // Reproduce the original Phase 10C sequence: confirmed prepared state, then
  // Swap Teams stays local (ScoreboardScreen idle scope gate), then Start Match.
  prep(1); await publish();
  await as(admin);await assignMatchAudio({tournamentId,actorId:admin.deviceId,targetId:viewer.deviceId,expectedScope:audioScope(engine.getState())});await as(ref);
  const prepared=await read();
  const announcements=[];
  const controller=createAudioController({play:value=>announcements.push(value),cancel:()=>{}});
  const observe=data=>controller.observe({data,verified:true,online:true,initialized:true,device:{id:viewer.deviceId,mode:"projector"},tournamentId});
  observe(prepared.public);
  const scheduled=(await getDocFromServer(tournamentSubDoc(tournamentId,"tournamentMatches","QF2"))).data();
  engine.swapTeams();journal.capture(engine.getState());await journal.flush(); // no idle publish
  assert.equal(engine.getState().prematch.teamAId,scheduled.teamBId);
  assert.equal(engine.getState().prematch.teamBId,scheduled.teamAId);
  assert.equal(audioScope(engine.getState()),audioScope(prepared.private.gameState));
  log("SWAPPED_PREPARATION",{schedule:[scheduled.teamAId,scheduled.teamBId],local:fields(engine.getState()),server:fields(prepared.private.gameState)});
  engine.startMatch();await rejectPublish("SWAPPED_START_DENIED");
  await assert.rejects(sync.retry(),error=>error.code==="permission-denied");log("RETRY_DENIED",sync.getStatus().error.code);
  point();await rejectPublish("SWAPPED_RALLY_DENIED");
  server=await read();assert.deepEqual(server.private,prepared.private);assert.deepEqual(server.public,prepared.public);observe(server.public);
  assert.equal(announcements.length,0);
  log("STALE_PROJECTION",{local:fields(engine.getState()),server:fields(server.private.gameState),public:fields(server.public.gameState),projectorAnnouncements:announcements.length});
  // Verify a reload-equivalent journal inspection and a same-epoch recovered
  // retry: the old server baseline is valid, but rules still deny the swapped write.
  const loaded=createRecoveryJournal(scope,{storage});const record=await loaded.load();
  const oldDevice=(await getDocFromServer(doc(db,"devices",ref.deviceId))).data();
  const verdict=inspectRecovery(record,{remote:server.private.gameState,authority:server.private.authority,device:oldDevice,scope,verified:true,pullConfirmed:true});
  assert.equal(verdict,"resume");
  await assert.rejects(pushMatchState(record.game,ref.deviceId,tournamentId,10,{allowed:[record.baseline,record.inFlight],recovered:true}),error=>error.code==="permission-denied");
  log("RECOVERY_RETRY",{verdict,pendingLive:record.pendingLive,localRallies:record.game.rallyHistory.length,rejected:true});
  finishSet();engine.clearLastSetResult();engine.startMatch();finishSet();
  const completed=engine.getState();assert.equal(completed.matchFinished,true);
  journal.capture(completed,resultIntent("save","QF2",10,resultExpectation(buildMatchResultPayload(completed,null))));await rejectPublish("SWAPPED_FINISH_DENIED");
  // A direct adapter call (UI normally refuses before this) is also denied.
  await assert.rejects(save("QF2"),error=>{log("RESULT_WRITE_DENIED",{code:error.code,message:error.message});return error.code==="permission-denied";});
  assert.equal((await getDocFromServer(resultRef("QF2"))).exists(),false);
  assert.equal((await getDocFromServer(doc(viewerDb,"tournaments",tournamentId,"resultSummaries","QF2"))).exists(),false);
  log("PENDING_COMPLETION",{local:fields(completed),pendingLive:journal.get().pendingLive,pendingResult:journal.get().resultOperation.type});
  // Active reads the same committed state; an Admin can transfer authority
  // while the cloud still reports idle. Successor's actual Pull sees no rallies.
  await as(nextRef); const activeView=(await getDocFromServer(liveRef)).data();assert.deepEqual(activeView.gameState,prepared.private.gameState);
  await as(admin);await assign(nextRef.deviceId,11,ref.deviceId);await as(nextRef);
  const nextPull=await pullLatestMatchState({deviceId:nextRef.deviceId,tournamentId,dispatch:()=>{}});
  assert.equal(nextPull.game.matchStatus,"idle");assert.equal(nextPull.game.rallyHistory.length,0);
  await confirmLatestMatchState({deviceId:nextRef.deviceId,tournamentId,authorityEpoch:11});
  const newLive=(await getDocFromServer(liveRef)).data();
  await as(ref);const demoted=(await getDocFromServer(doc(db,"devices",ref.deviceId))).data();
  const conflict=inspectRecovery(journal.get(),{remote:newLive.gameState,authority:newLive.authority,device:demoted,scope,verified:true,pullConfirmed:false});
  assert.equal(conflict,"authority-conflict");
  const oldAck=await pushMatchState(completed,ref.deviceId,tournamentId,10,{allowed:[journal.get().baseline],recovered:true});assert.equal(oldAck.written,false);
  log("HANDOVER",{successorPull:fields(nextPull.game),authorityEpoch:11,oldJournal:conflict,oldWrite:oldAck.reason});
  console.log("PROBE PASS: normal control and all expected failure/safety assertions reproduced.");
} finally {
  if(viewerDb)await terminate(viewerDb);if(viewerApp)await deleteApp(viewerApp);
  if(db)await terminate(db);if(app)await deleteApp(app);await vite.close();
}
