import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
// Permanent Phase 10F regression derived from the Phase 10C diagnostic. Emulator only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, updateDoc, writeBatch, serverTimestamp, terminate, disableNetwork, enableNetwork } from "firebase/firestore";
import { registerApprovedDevice } from "../src/utils/deviceRegistration.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { projectLive, projectResult } from "../src/utils/publicProjections.js";
import { buildMatchResultPayload, getRoundWinnerTeams } from "../src/utils/utility.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { createRecoveryJournal, inspectRecovery, stateToken, resultIntent } from "../src/utils/durableRecovery.js";
import { resultExpectation } from "../src/utils/historyResultTransaction.js";
import { audioScope, createAudioController } from "../src/utils/audioManagement.js";

const projectId = "demo-badminton-security-tests";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099") throw Error("Isolated local emulator required");
process.env.VITE_USE_FIREBASE_EMULATOR = "true";
process.env.VITE_USE_FIREBASE_TEST_EMULATOR = "true";
const password = "local-probe-only-password";
const tournamentId = "phase10f-swap-regression";

test("scheduled team permutations: acknowledged scoring, recovery, handover, results and security", async () => {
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
  const {savePermanentMatchResult,deletePermanentMatchResult} = await vite.ssrLoadModule("/src/firebase/resultPersistence.js");
  const {assignMatchAudio} = await vite.ssrLoadModule("/src/firebase/audioAssignment.js");
  const {pullLatestMatchState,confirmLatestMatchState} = await vite.ssrLoadModule("/src/utils/syncMatchManually.js");

  async function account(a,d,role,label) {
    const email = "phase10f-"+label+"@test.invalid";
    const {user} = await createUserWithEmailAndPassword(a,email,password);
    // Only trusted account approval is seeded. Every match/authority write is rules-enforced.
    const response = await fetch("http://127.0.0.1:18080/v1/projects/"+projectId+"/databases/(default)/documents/appUsers/"+user.uid,{
      method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},
      body:JSON.stringify({fields:{roles:{arrayValue:{values:(Array.isArray(role)?role:[role]).map(stringValue=>({stringValue}))}},disabled:{booleanValue:false}}})
    });
    assert.ok(response.ok,await response.text());
    const deviceId="phase10f-"+label;
    await registerApprovedDevice({db:d,uid:user.uid,roles:Array.isArray(role)?role:[role],deviceId,systemName:"Diagnostic"});
    return {email,uid:user.uid,deviceId};
  }
  const admin=await account(auth,db,"admin","admin"); await signOut(auth);
  const ref=await account(auth,db,["admin","referee"],"ref"); await signOut(auth);
  const nextRef=await account(auth,db,"referee","next"); await signOut(auth);
  viewerApp=initializeApp({projectId,apiKey:"demo-test-only"},"phase10f-viewer");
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
  for(const team of teams) await saveRegisteredTeam(db,tournamentId,{action:"create",teamId:team.id,input:{teamName:team.teamName,player1:team.players[0],player2:team.players[1],ageGroup:"Open",address:""}});
  await as(ref);
  const pulled=await pullLatestMatchState({deviceId:ref.deviceId,tournamentId,dispatch:()=>{}});
  assert.equal(pulled.hasLiveMatch,false);
  await confirmLatestMatchState({deviceId:ref.deviceId,tournamentId,authorityEpoch:10});
  for(let i=0;i<4;i++) await saveTournamentMatch(tournamentId,{operation:"create",input:{label:"QF"+(i+1),round:"QF",teamAId:teams[2*i].id,teamBId:teams[2*i+1].id,gameFormat:i===2?21:15}});
  let engine=createScoringEngine();
  let primary=ref, epoch=10;
  const storageRecords=new Map();
  const storage={get:async key=>structuredClone(storageRecords.get(key)),put:async value=>{storageRecords.set(value.key,structuredClone(value));},delete:async key=>{storageRecords.delete(key);}};
  const scopeFor=user=>({projectId,userId:user.uid,deviceId:user.deviceId,tournamentId});
  let journal=createRecoveryJournal(scopeFor(primary),{storage});
  journal.initialize(engine.getState(),epoch,null,true); await journal.flush();
  const push=async(game,recovered=false)=>{
    const old=journal.get(), generation=journal.generation();
    journal.markSending(game); await journal.flush();
    const ack=await pushMatchState(game,primary.deviceId,tournamentId,epoch,{allowed:[old.baseline,old.inFlight],recovered});
    if(!ack.written) throw Error(ack.reason);
    journal.acknowledge(game,generation);await journal.flush();return ack;
  };
  let sync=createLatestStateSync({write:push});
  const read=async()=>({private:(await getDocFromServer(liveRef)).data(),public:(await getDocFromServer(doc(viewerDb,"tournaments",tournamentId,"livePublic","current"))).data()});
  const check=async()=>{
    const server=await read(), game=engine.getState();
    assert.equal(stateToken(server.private.gameState),stateToken(game));
    assert.deepEqual(server.public,projectLive(server.private));
    assert.equal(server.private.revision,game.revision);
    assert.equal(server.public.gameState.rallyHistory,undefined);
    return server;
  };
  const publish=async()=>{
    const game=engine.getState();journal.capture(game);await sync.enqueue(game);
    assert.equal(sync.getStatus().state,"synced");
    assert.equal(journal.get().pendingLive,false);
    return check();
  };
  const pair=game=>[game.prematch.teamAId,game.prematch.teamBId];
  const prep=i=>{
    const A=teams[2*i],B=teams[2*i+1],id="QF"+(i+1);
    engine.loadPrematchData({matchId:id,tournamentMatchId:id,matchLabel:id,round:"QF",teamAId:A.id,teamBId:B.id,teamA:{name:A.teamName,players:A.players},teamB:{name:B.teamName,players:B.players},gameFormat:i===2?21:15});
  };
  const point=(team="teamA")=>engine.addPoint(engine.getState().courtSides.left===team?"left":"right");
  const finishSet=(team="teamA")=>{
    // Bound the loop so any scoring regression fails rather than hanging.
    for(let i=0;i<31 && engine.getState().started && !engine.getState().matchFinished;i++) {
      if(engine.getState().thirdGameSwapPending)engine.confirmThirdSetSwap();
      point(team);
    }
    assert.ok(!engine.getState().started || engine.getState().matchFinished);
  };
  const nextSet=()=>{engine.clearLastSetResult();engine.startMatch();};
  const resultRef=id=>tournamentSubDoc(tournamentId,"matchResults",id);
  const summaryRef=id=>doc(viewerDb,"tournaments",tournamentId,"resultSummaries",id);
  const payload=()=>buildMatchResultPayload(engine.getState(),serverTimestamp());
  const save=async id=>savePermanentMatchResult({resultRef:resultRef(id),payload:payload(),tournamentId,resultDocumentId:id,deviceId:primary.deviceId,expectedEpoch:epoch,guardExisting:true});
  const results=[];
  async function checkResult(id,expectedWinner) {
    const stored=(await getDocFromServer(resultRef(id))).data();
    assert.equal(stored.winnerTeamId,expectedWinner);
    assert.equal(stored.matchId,id);assert.equal(stored.tournamentMatchId,id);
    assert.deepEqual([stored.teamAId,stored.teamBId],pair(engine.getState()));
    assert.deepEqual(stored.rallyHistory,engine.getState().rallyHistory);
    assert.deepEqual(stored.gameInitialStates,engine.getState().gameInitialStates);
    assert.deepEqual((await getDocFromServer(summaryRef(id))).data(),projectResult(stored));
    return {id,...stored};
  }
  const reject=async (promise,label)=>assert.rejects(promise,error=>error.code==="permission-denied",label);
  // Bypass client-side checks: exercise direct atomic writes against actual rules.
  async function direct(game,{client=db,wireEpoch=epoch,base,extra,changePublic}={}) {
    const current=base || (await getDocFromServer(liveRef)).data();
    const full={...current,gameState:{...game,syncAuthorityEpoch:wireEpoch},revision:game.revision,updatedBy:primary.deviceId,updatedAt:serverTimestamp()};
    const batch=writeBatch(client);
    batch.set(doc(client,"tournaments",tournamentId,"live","current"),full);
    const projection=projectLive(full);changePublic?.(projection);
    batch.set(doc(client,"tournaments",tournamentId,"livePublic","current"),projection);
    extra?.(batch);
    return batch.commit();
  }
  const modified=(change,source=engine.getState())=>{
    const game=structuredClone(source);game.revision++;change(game);return game;
  };
  const reverseIds=g=>{[g.prematch.teamAId,g.prematch.teamBId]=[g.prematch.teamBId,g.prematch.teamAId];};

  // Original ordering control.
  prep(0);await publish();engine.startMatch();await publish();point();await publish();
  assert.deepEqual(engine.getState().score,{teamA:1,teamB:0});
  finishSet();await publish();nextSet();await publish();finishSet();await publish();
  assert.equal((await save("QF1")).saved,true);
  results.push(await checkResult("QF1","team1"));
  engine.startNewMatch();await publish();
  console.log("PASS: original order, 15-point score and canonical/public result");

  // Post-transaction authoritative schedule cannot be altered and selected in
  // a single atomic batch, even by a confirmed scoring Referee.
  prep(1);
  const guard=tournamentSubDoc(tournamentId,"matchManagement","revision");
  const oldGuard=(await getDocFromServer(guard)).data();
  const guardRevision=oldGuard.revision;
  await reject(direct(modified(g=>{g.prematch.teamAId="team1";}),{extra:batch=>{
    batch.update(tournamentSubDoc(tournamentId,"tournamentMatches","QF2"),{teamAId:"team1"});
    const references=structuredClone(oldGuard.references);
    references.team3=references.team3.filter(id=>id!=="QF2");if(!references.team3.length)delete references.team3;
    references.team1=[...references.team1,"QF2"];
    batch.set(guard,{revision:guardRevision+1,matchId:"QF2",action:"update",references});
  }}),"atomic schedule substitution");
  const prepared=await publish();
  const beforeNegative=prepared.private;
  for (const [label,change] of [
    ["duplicate",g=>{g.prematch.teamBId=g.prematch.teamAId;}],
    ["unrelated registered team",g=>{g.prematch.teamAId="team1";}],
    ["unknown team",g=>{g.prematch.teamAId="never-registered";}],
    ["empty",g=>{g.prematch.teamAId="";}],
    ["missing",g=>{delete g.prematch.teamAId;}],
    ["null",g=>{g.prematch.teamBId=null;}],
    ["non-string",g=>{g.prematch.teamAId=3;}],
    ["malformed player array",g=>{g.players.teamA=[];}],
    ["invalid player name",g=>{g.players.teamA[0].name="x".repeat(251);}],
    ["unexpected prematch key",g=>{reverseIds(g);g.prematch.unexpected=true;}],
  ]) await reject(direct(modified(change)),label);
  await reject(direct(modified(reverseIds),{changePublic:p=>{p.revision--;}}),"mismatched public revision");
  await reject(direct(modified(reverseIds),{changePublic:p=>{p.gameState.prematch={...p.gameState.prematch,teamAId:"team1"};}}),"mismatched public pair");
  assert.deepEqual((await read()).private,beforeNegative);

  // Actual phase 10C UI sequence: confirmed prep; local-only multiple swaps;
  // selected server, receive positions; Start publishes the final reversed pair.
  engine.swapTeams();await publish(); console.log("PASS: reversed idle publication"); // also accept a reversed idle publication
  engine.swapTeams();await publish();engine.swapTeams();
  engine.setFirstServerTeam("teamB");
  engine.swapPlayers("teamB");engine.swapPlayers("teamA");
  assert.deepEqual(pair(engine.getState()),["team4","team3"]);
  assert.equal(audioScope(engine.getState()),audioScope(prepared.private.gameState));
  assert.deepEqual(engine.getState().players.teamA.map(p=>p.name),teams[3].players);
  assert.deepEqual(engine.getState().players.teamB.map(p=>p.name),teams[2].players);
  await as(admin);await assignMatchAudio({tournamentId,actorId:admin.deviceId,targetId:viewer.deviceId,expectedScope:audioScope(engine.getState())});await as(ref);console.log("PASS: audio assignment in swapped preparation");
  const announcements=[];
  const controller=createAudioController({play:text=>announcements.push(text),cancel:()=>{}});
  const observe=data=>controller.observe({data,verified:true,online:true,initialized:true,device:{id:viewer.deviceId,mode:"projector"},tournamentId});
  observe((await read()).public);
  engine.startMatch();let server=await publish();
  assert.deepEqual(server.private.gameState.teamInfo,{teamA:"Team 4",teamB:"Team 3"});
  assert.deepEqual(server.private.gameState.server,{team:"teamB",playerIndex:1});
  assert.equal(server.private.gameState.players.teamA[1].court,"RIGHT");
  assert.equal(server.private.gameState.gameInitialStates.length,1);
  observe(server.public);const startAnnouncements=announcements.length;
  assert.equal(startAnnouncements,1);
  point();server=await publish();observe(server.public);observe(server.public);
  assert.deepEqual(server.private.gameState.score,{teamA:1,teamB:0});
  assert.equal(announcements.length,startAnnouncements+1);
  await as(nextRef);assert.deepEqual((await getDocFromServer(liveRef)).data().gameState,server.private.gameState);
  await reject(direct(modified(()=>{}),{base:server.private}),"non-primary Active referee");
  await as(ref);
  await reject(direct(modified(()=>{}),{client:viewerDb,base:server.private}),"Viewer");
  await reject(direct(modified(()=>{}),{wireEpoch:epoch-1}),"stale epoch");
  await reject(direct({...server.private.gameState,score:{teamA:2,teamB:0}}),"stale revision");
  await reject(direct(modified(reverseIds)),"mid-match reversed logical identity");
  await reject(direct(modified(g=>{g.prematch.teamAId="team5";})),"mid-match substitution");
  await reject(direct(modified(g=>{g.matchStatus="idle";})),"reset to idle");
  await reject(direct(modified(g=>{g.prematch.matchId="QF3";g.prematch.tournamentMatchId="QF3";g.prematch.teamAId="team5";g.prematch.teamBId="team6";})),"changed match");
  await reject(direct(modified(g=>{g.prematch.matchId="QF3";})),"changed legacy match ID alias");
  await reject(direct(modified(g=>{g.prematch.matchLabel="QF3";g.prematch.round="SF";})),"changed match metadata");
  await reject(direct(modified(g=>{g.preparationSessionId="other-prep";})),"changed preparation");
  await reject(direct(modified(g=>{g.tournamentMatchNumber++;})),"changed match number");
  await check();
  engine.undo();server=await publish();assert.deepEqual(server.private.gameState.score,{teamA:0,teamB:0});
  observe(server.public);assert.equal(announcements.length,startAnnouncements+1);
  engine.pauseMatch();await publish();
  await reject(direct(modified(reverseIds)),"paused logical swap");
  engine.resumeMatch();await publish();
  console.log("PASS: repeated swaps, initial positions, projector/Active, Undo, pause/resume and direct rule rejection");

  // Offline local capture plus journal reload. Simulate the exact retained
  // Phase 10C failed-start data below on the 21-point match as a separate case.
  await disableNetwork(db);
  point();point();journal.capture(engine.getState());await journal.flush();
  // Scoreboard's offline gate captures locally without starting a transaction.
  // SDK disableNetwork alone does NOT guarantee that direct transaction RPCs
  // fail, so check the independently connected Projector remains unchanged.
  assert.equal(journal.get().pendingLive,true);
  const offlinePublic=(await getDocFromServer(doc(viewerDb,"tournaments",tournamentId,"livePublic","current"))).data();
  assert.deepEqual(offlinePublic.gameState.score,{teamA:0,teamB:0});
  await enableNetwork(db);
  const offlineRecord=await createRecoveryJournal(scopeFor(primary),{storage}).load();
  const offlineRemote=(await read()).private;
  const device=(await getDocFromServer(doc(db,"devices",primary.deviceId))).data();
  assert.equal(inspectRecovery(offlineRecord,{remote:offlineRemote.gameState,authority:offlineRemote.authority,device,scope:scopeFor(primary),verified:true,pullConfirmed:true}),"resume");
  assert.deepEqual(offlineRecord.game.score,{teamA:2,teamB:0});
  // Represents explicit operator acceptance; never automatically merge.
  journal=createRecoveryJournal(scopeFor(primary),{storage});await journal.load();
  engine=createScoringEngine();engine.setFullState(offlineRecord.game);
  await push(engine.getState(),true);sync=createLatestStateSync({write:push});
  server=await check();assert.equal(journal.get().pendingLive,false);
  observe(server.public);const recoveredCount=announcements.length;observe(server.public);
  assert.equal(announcements.length,recoveredCount);

  // Handover only after successful synchronization. New Primary must Pull and
  // explicitly confirm; old device retains its local record, without authority.
  const oldJournal=journal;
  await as(admin);await assign(nextRef.deviceId,11,ref.deviceId);await as(nextRef);
  primary=nextRef;epoch=11;
  await reject(direct(modified(()=>{})),"before confirmed Pull");
  const pulledNext=await pullLatestMatchState({deviceId:primary.deviceId,tournamentId,dispatch:()=>{}});
  assert.equal(stateToken(pulledNext.game),stateToken(engine.getState()));
  assert.deepEqual(pulledNext.game.rallyHistory,engine.getState().rallyHistory);
  assert.deepEqual(pulledNext.game.gameInitialStates,engine.getState().gameInitialStates);
  await confirmLatestMatchState({deviceId:primary.deviceId,tournamentId,authorityEpoch:epoch});
  await as(ref);
  const handoverRemote=(await read()).private;
  const oldDevice=(await getDocFromServer(doc(db,"devices",ref.deviceId))).data();
  const unresolvedOld={...oldJournal.get(),pendingLive:true};
  assert.equal(inspectRecovery(unresolvedOld,{remote:handoverRemote.gameState,authority:handoverRemote.authority,device:oldDevice,scope:scopeFor(ref),verified:true,pullConfirmed:false}),"authority-conflict");
  assert.equal((await pushMatchState(modified(()=>{}),ref.deviceId,tournamentId,10,{allowed:[oldJournal.get().baseline],recovered:true})).written,false);
  await as(primary);
  engine=createScoringEngine();engine.setFullState(pulledNext.game);
  journal=createRecoveryJournal(scopeFor(primary),{storage});
  journal.initialize(engine.getState(),epoch,pulledNext.game,true);await journal.flush();
  sync=createLatestStateSync({write:push});
  observe((await read()).public);const handoverCount=announcements.length;
  point();server=await publish();observe(server.public);observe(server.public);
  assert.equal(announcements.length,handoverCount+1);
  const oldSides=engine.getState().courtSides;
  finishSet();await publish();assert.equal(engine.getState().courtSides.left,oldSides.right);
  assert.deepEqual(pair(engine.getState()),["team4","team3"]);
  nextSet();await publish();finishSet();await publish();
  await reject(direct(modified(reverseIds)),"finished logical swap before result");
  await reject(direct(modified(g=>{g.matchStatus="idle";})),"finished reset before result");
  // Invalid canonical result identity and winner/order, paired with projection.
  for(const [label,alter] of [
    ["invalid identity",d=>{d.matchId="QF3";}],
    ["invalid winner",d=>{d.winnerTeamId="team3";}],
    ["reversed result pair",d=>{[d.teamAId,d.teamBId]=[d.teamBId,d.teamAId];}],
    ["unrelated result team",d=>{d.teamAId="team1";}],
  ]) {
    const data={...payload(),tournamentId,resultDocumentId:"QF2",writerDeviceId:primary.deviceId,authorityEpoch:epoch};
    alter(data);const batch=writeBatch(db);
    batch.set(resultRef("QF2"),data);batch.set(tournamentSubDoc(tournamentId,"resultSummaries","QF2"),projectResult(data));
    await reject(batch.commit(),label);
  }
  assert.equal((await save("QF2")).saved,true);
  await checkResult("QF2","team4");
  const completedExpectation=resultExpectation(payload());
  assert.equal((await save("QF2")).saved,true); // idempotent deduplication
  await reject(direct(modified(reverseIds)),"finished logical swap after result");
  engine.undo();await publish();
  assert.equal((await deletePermanentMatchResult({resultRef:resultRef("QF2"),tournamentId,deviceId:primary.deviceId,expectedEpoch:epoch,expectedResult:completedExpectation})).deleted,true);
  assert.equal((await getDocFromServer(resultRef("QF2"))).exists(),false);
  assert.equal((await getDocFromServer(summaryRef("QF2"))).exists(),false);
  point();await publish();assert.equal((await save("QF2")).saved,true);
  results.push(await checkResult("QF2","team4"));
  engine.startNewMatch();await publish();
  console.log("PASS: offline recovery, Pull/confirmation, handover, audio dedupe, result security, completed Undo and re-persistence");

  // Recreate the exact old denied-start journal (normal acknowledged idle,
  // reversed local start inFlight, additional unsent rallies) without changing
  // production rules/data or deliberately breaking the corrected emulator.
  prep(2);await publish();const oldBaseline=(await read()).private;
  engine.swapTeams();engine.startMatch();journal.capture(engine.getState());
  journal.markSending(engine.getState());await journal.flush();
  point();point();journal.capture(engine.getState());await journal.flush();
  const priorFailure=await createRecoveryJournal(scopeFor(primary),{storage}).load();
  assert.equal(priorFailure.pendingLive,true);
  const recoveryDevice=(await getDocFromServer(doc(db,"devices",primary.deviceId))).data();
  assert.equal(inspectRecovery(priorFailure,{remote:oldBaseline.gameState,authority:oldBaseline.authority,device:recoveryDevice,scope:scopeFor(primary),verified:true,pullConfirmed:true}),"resume");
  assert.equal(inspectRecovery(priorFailure,{remote:modified(()=>{},oldBaseline.gameState),authority:oldBaseline.authority,device:recoveryDevice,scope:scopeFor(primary),verified:true,pullConfirmed:true}),"conflict");
  journal=createRecoveryJournal(scopeFor(primary),{storage});await journal.load();
  engine=createScoringEngine();engine.setFullState(priorFailure.game);
  await push(engine.getState(),true);sync=createLatestStateSync({write:push});
  await check();assert.deepEqual(pair(engine.getState()),["team6","team5"]);
  assert.equal(engine.getState().gameFormat,21);
  finishSet("teamA");await publish();nextSet();await publish();
  finishSet("teamB");await publish();nextSet();await publish();
  const thirdSides=engine.getState().courtSides;
  for(let i=0;i<11;i++)point();
  assert.equal(engine.getState().thirdGameSwapPending,true);
  await publish();engine.confirmThirdSetSwap();await publish();
  assert.equal(engine.getState().courtSides.left,thirdSides.right);
  assert.deepEqual(pair(engine.getState()),["team6","team5"]);
  finishSet();await publish();
  assert.equal((await save("QF3")).saved,true);
  results.push(await checkResult("QF3","team6"));
  engine.startNewMatch();await publish();
  console.log("PASS: legacy rejected-start journal, 21-point three-game match and mid-game court change");

  // Also recover a completed but wholly unacknowledged swapped match with
  // a retained pending result intent (the other Phase 10C failure path).
  prep(3);await publish();
  const completionBaseline=(await read()).private;
  engine.swapTeams();engine.swapTeams();engine.swapTeams();engine.startMatch();
  journal.capture(engine.getState());journal.markSending(engine.getState());await journal.flush();
  // Worst-case projection transition: all three games were local, both
  // teams scored, court changed mid-third game, nothing reached the server.
  finishSet();nextSet();finishSet("teamB");nextSet();
  for(let i=0;i<3;i++){point();point("teamB");}
  finishSet();
  assert.equal(engine.getState().gameInitialStates.length,3);
  assert.equal(engine.getState().thirdGameSwapDone,true);
  assert.equal(engine.getState().matchFinished,true);
  const savedIntent=resultIntent("save","QF4",epoch,resultExpectation(payload()));
  journal.capture(engine.getState(),savedIntent);await journal.flush();
  const completedRecovery=await createRecoveryJournal(scopeFor(primary),{storage}).load();
  assert.equal(completedRecovery.pendingLive,true);assert.deepEqual(completedRecovery.resultOperation,savedIntent);
  assert.equal(inspectRecovery(completedRecovery,{remote:completionBaseline.gameState,authority:completionBaseline.authority,device:recoveryDevice,scope:scopeFor(primary),verified:true,pullConfirmed:true}),"resume");
  journal=createRecoveryJournal(scopeFor(primary),{storage});await journal.load();
  engine=createScoringEngine();engine.setFullState(completedRecovery.game);
  await push(engine.getState(),true);await check();
  console.log("PASS: completed legacy snapshot acknowledgement");
  assert.equal((await savePermanentMatchResult({resultRef:resultRef("QF4"),payload:payload(),tournamentId,resultDocumentId:"QF4",deviceId:primary.deviceId,expectedEpoch:epoch,guardExisting:true,recoveryGuard:{allowed:[stateToken(engine.getState())],recovered:true}})).saved,true);
  journal.setResult(null);await journal.flush();assert.equal(journal.get().pendingLive,false);assert.equal(journal.get().resultOperation,null);
  results.push(await checkResult("QF4","team8"));
  console.log("PASS: legacy journal with a complete swapped match and pending result");
  const matches=[];
  for(let i=1;i<=4;i++){const id="QF"+i;matches.push({id,...(await getDocFromServer(tournamentSubDoc(tournamentId,"tournamentMatches",id))).data()});}
  const winners=getRoundWinnerTeams("QF",results,matches,teams).map(w=>w.team.id);
  assert.deepEqual(winners,["team1","team4","team6","team8"]);
  await saveTournamentMatch(tournamentId,{operation:"create",input:{label:"SF1",round:"SF",teamAId:winners[0],teamBId:winners[1],gameFormat:15}});
  await saveTournamentMatch(tournamentId,{operation:"create",input:{label:"SF2",round:"SF",teamAId:winners[2],teamBId:winners[3],gameFormat:21}});
  for(const [i,expected] of [[1,winners.slice(0,2)],[2,winners.slice(2)]]){
    const sf=(await getDocFromServer(tournamentSubDoc(tournamentId,"tournamentMatches","SF"+i))).data();
    assert.deepEqual([sf.teamAId,sf.teamBId],expected);
  }
  console.log("PASS: immutable match IDs and actual subsequent-round winner advancement");
} finally {
  if(viewerDb)await terminate(viewerDb);if(viewerApp)await deleteApp(viewerApp);
  if(db)await terminate(db);if(app)await deleteApp(app);await vite.close();
}
});
