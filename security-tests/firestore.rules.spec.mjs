import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, terminate } from "firebase/firestore";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { projectLive, projectResult } from "../src/utils/publicProjections.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";

// No production credentials or project ID. The owner token is recognized only
// by the local emulator. This suite refuses to run against any remote host.
const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
const project="demo-badminton-security-tests";
if (!endpoint || !/^(127\.0\.0\.1|localhost):18080$/.test(endpoint)) throw new Error("Local Firestore emulator required; refusing all remote targets.");
const [host,port]=endpoint.split(":"); const apps=[], databases=[];
function client(uid,provider="password") {
  const app=initializeApp({projectId:project}, "test-"+apps.length); apps.push(app);
  const db=getFirestore(app); databases.push(db);
  connectFirestoreEmulator(db,host,Number(port),uid?{mockUserToken:{sub:uid,firebase:{sign_in_provider:provider}}}:{});
  return db;
}
const admin=client("admin"), ref=client("ref"), viewer=client("viewer"), both=client("both"), outsider=client("unknown"), anonymous=client("viewer","anonymous"), guest=client(null), former=client("former");
const enc=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path,value){
 const response=await fetch("http://"+endpoint+"/v1/projects/"+project+"/databases/(default)/documents/"+path,{method:"PATCH",headers:{"Authorization":"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,enc(v)]))})});
 assert.ok(response.ok, await response.text());
}
const t="tournaments/T/", t2="tournaments/U/", schedule="tournamentMatches/QF1", live=t+"live/current", pub=t+"livePublic/current", result=t+"matchResults/QF1", summary=t+"resultSummaries/QF1";
const authority={deviceId:"d",epoch:1,tournamentId:"T",assignedAt:1};
function primary(uid,id="d",epoch=1){return {userId:uid,deviceId:id,mode:"primary",authorityTournamentId:"T",authorityEpoch:epoch,primaryAssignmentEpoch:epoch,requiresManualPull:false,lastPulledAuthorityEpoch:epoch,manualPullConfirmedEpoch:epoch};}
const e=createScoringEngine();
e.loadPrematchData({matchId:"QF1",tournamentMatchId:"QF1",matchLabel:"QF1",round:"QF",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["A1","A2"]},teamB:{name:"B",players:["B1","B2"]}});
e.startMatch();
const state=e.getState();
const full={gameState:state,authority,revision:state.revision,tournamentId:"T",updatedBy:"d"};
const scheduleDoc={round:"QF",label:"QF1",teamAId:"A",teamBId:"B",gameFormat:15,createdAt:1};
const denied=async promise=>assert.rejects(promise,error=>error.code==="permission-denied");
const read=(db,path)=>getDoc(doc(db,path));
const put=(db,path,data)=>setDoc(doc(db,path),data);
before(async()=>{
  for(const [uid,roles] of [["admin",["admin"]],["ref",["referee"]],["both",["admin","referee"]],["viewer",["viewer"]],["former",["referee"]]])await seed("appUsers/"+uid,{roles});
  await seed("devices/d",primary("ref"));
  await seed("devices/old",primary("former","old",0));
  await seed("devices/a",{userId:"admin",deviceId:"a",mode:"standby"});
  await seed("devices/v",{userId:"viewer",deviceId:"v",mode:"projector"});
  await seed("devices/b",{userId:"both",deviceId:"b",mode:"standby"});
  await seed("appConfig/activeTournament",{tournamentId:"T"});
  await seed("tournaments/T",{name:"Test",firstRound:"QF",teamCount:8,gameFormat:15,registrationIntegrityVersion:1});await seed(t+"rosterIntegrity/verified",{version:1});
  await seed("tournaments/U",{name:"Other",firstRound:"QF"});
  for(const id of ["A","B","C","D"]) await seed(t+"teams/"+id,{teamName:id,players:[id+"1",id+"2"]});
  await seed(t+schedule,scheduleDoc);
  await seed(t+"matchManagement/revision",{revision:1,matchId:"QF1",action:"migration",references:{A:["QF1"],B:["QF1"]}});
  await seed(live,full);await seed(pub,projectLive(full));
});
after(async()=>{await Promise.all(databases.map(terminate));await Promise.all(apps.map(deleteApp));});
test("approved role boundaries, viewer can read projection but not history",async()=>{
  for(const db of [admin,ref,both,viewer])assert.ok((await read(db,pub)).exists());
  for(const db of [admin,ref,both])assert.ok((await read(db,live)).exists());
  for(const db of [viewer,outsider,anonymous,guest])await denied(read(db,live));
  for(const db of [outsider,anonymous,guest])await denied(read(db,pub));
  await denied(read(viewer,result));await denied(read(viewer,t+"teams/A"));
  await denied(read(viewer,"devices/d"));await denied(read(ref,"appUsers/admin"));
});
test("no self-promotion, Admin cannot grant roles from client, no foreign device writes",async()=>{
  for(const db of [admin,ref,viewer,outsider])await denied(put(db,"appUsers/"+(db===admin?"admin":db===ref?"ref":db===viewer?"viewer":"unknown"),{roles:["admin","referee"]}));
  await denied(updateDoc(doc(viewer,"devices/v"),{permissions:["admin","referee"]}));
  await denied(updateDoc(doc(ref,"devices/d"),{mode:"projector"}));
  await denied(updateDoc(doc(viewer,"devices/d"),{lastHeartbeat:serverTimestamp()}));
  await denied(put(ref,"devices/evil",{...primary("ref","evil"),permissions:["referee"],createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp()}));
  await updateDoc(doc(ref,"devices/d"),{lastHeartbeat:serverTimestamp()});
});
test("Referee pending match creation succeeds without Primary; direct deletion and config changes fail",async()=>{
  const b=writeBatch(ref);b.set(doc(ref,t+"tournamentMatches/QF2"),{...scheduleDoc,label:"QF2",teamAId:"C",teamBId:"D",createdAt:serverTimestamp()});b.set(doc(ref,t+"matchManagement/revision"),{revision:2,matchId:"QF2",action:"create",references:{A:["QF1"],B:["QF1"],C:["QF2"],D:["QF2"]}});await b.commit();
  await denied(deleteDoc(doc(ref,t+"tournamentMatches/QF2")));
  await denied(updateDoc(doc(ref,"tournaments/T"),{name:"tampered"}));
  await denied(put(ref,t+"teams/new",{teamName:"new"}));
  await denied(put(viewer,t+"tournamentMatches/QF3",{...scheduleDoc,label:"QF3"}));
  const update=writeBatch(ref);update.update(doc(ref,t+schedule),{teamAId:"C"});update.set(doc(ref,t+"matchManagement/revision"),{revision:3,matchId:"QF1",action:"update",references:{B:["QF1"],C:["QF1","QF2"],D:["QF2"]}});await denied(update.commit());
  const del=writeBatch(admin);del.delete(doc(admin,t+"tournamentMatches/QF2"));del.set(doc(admin,t+"matchManagement/revision"),{revision:3,matchId:"QF2",action:"delete",references:{A:["QF1"],B:["QF1"]}});await del.commit();
});
test("Primary-only scoring, atomic projection, active tournament, revision and history privacy",async()=>{
  e.addPoint("left");const next=e.getState();
  function commit(db,game,overrides={}){const b=writeBatch(db);const data={...full,gameState:{...game,syncAuthorityEpoch:1},revision:game.revision,updatedAt:serverTimestamp(),...overrides};b.set(doc(db,live),data);b.set(doc(db,pub),projectLive(data));return b.commit();}
  for(const db of [admin,viewer,both,former])await denied(commit(db,next));
  await denied(put(ref,live,{...full,gameState:next,revision:next.revision,updatedAt:serverTimestamp()}));
  // A valid Primary with the right epoch still cannot omit the public write.
  const validPrivate={...full,gameState:{...next,syncAuthorityEpoch:1},revision:next.revision,updatedAt:serverTimestamp()};
  await denied(put(ref,live,validPrivate));
  const leaked={...next,players:{...next.players,teamA:[{...next.players.teamA[0],privateHistory:["secret"]},next.players.teamA[1]]}};
  await denied(commit(ref,leaked));
  const inconsistent=writeBatch(ref);
  inconsistent.set(doc(ref,live),validPrivate);
  inconsistent.set(doc(ref,pub),{...projectLive(validPrivate),gameState:{...projectLive(validPrivate).gameState,score:{teamA:7,teamB:0}}});
  await denied(inconsistent.commit());
  await commit(ref,next);
  await denied(commit(ref,state));
  await denied(put(ref,pub,{...projectLive({...full,gameState:next,revision:next.revision}),history:["leak"]}));
  await denied(put(admin,pub,projectLive({...full,gameState:next,revision:next.revision})));
  await denied(put(ref,t2+"live/current",full));
  const snapshot=(await read(viewer,pub)).data();assert.equal(snapshot.gameState.score.teamA,1);assert.equal(snapshot.gameState.rallyHistory,undefined);
  await denied(put(admin,"appConfig/activeTournament",{tournamentId:"U",updatedAt:serverTimestamp()}));
});
test("Result is accepted only for acknowledged completion; immutable history, atomic summary, Undo",async()=>{
  await denied(put(ref,result,{tournamentMatchId:"QF1",writerDeviceId:"d",authorityEpoch:1}));
  while(!e.getState().matchFinished){if(!e.getState().started){e.clearLastSetResult();e.startMatch();}e.addPoint(e.getState().courtSides.left==="teamA"?"left":"right");}
  const g=e.getState(),data={...full,gameState:{...g,syncAuthorityEpoch:1},revision:g.revision,updatedAt:serverTimestamp()};
  const liveBatch=writeBatch(ref);liveBatch.set(doc(ref,live),data);liveBatch.set(doc(ref,pub),projectLive(data));await liveBatch.commit();
  const payload={...buildMatchResultPayload(g,serverTimestamp()),tournamentId:"T",resultDocumentId:"QF1",writerDeviceId:"d",authorityEpoch:1};
  const save=db=>{const b=writeBatch(db);b.set(doc(db,result),payload);b.set(doc(db,summary),projectResult(payload));return b.commit();};
  await denied(save(admin));await denied(save(former));await denied(put(ref,result,payload));await save(ref);
  assert.ok((await read(viewer,summary)).exists());await denied(read(viewer,result));
  await denied(save(ref));await denied(deleteDoc(doc(ref,result)));await denied(deleteDoc(doc(admin,result)));
  // Undo live first, then delete both atomically.
  e.undo();const undo=e.getState(),u={...full,gameState:{...undo,syncAuthorityEpoch:1},revision:undo.revision,updatedAt:serverTimestamp()};
  const undoBatch=writeBatch(ref);undoBatch.set(doc(ref,live),u);undoBatch.set(doc(ref,pub),projectLive(u));await undoBatch.commit();
  const del=writeBatch(ref);del.delete(doc(ref,result));del.delete(doc(ref,summary));await del.commit();
  assert.equal((await read(viewer,summary)).exists(),false);
});
test("deny unknown paths",async()=>{for(const db of [admin,ref,viewer]){await denied(put(db,"unknown/x",{x:1}));await denied(put(db,"matches/live",{gameState:state}));}});
test("atomic Primary handover requires a trusted Referee, epoch and Pull",async()=>{
  const old=(await read(admin,live)).data(), a={deviceId:"b",epoch:2,tournamentId:"T",assignedAt:serverTimestamp()}, next={...old,authority:a};
  const promotion={mode:"primary",authorityEpoch:2,primaryAssignmentEpoch:2,authorityTournamentId:"T",requiresManualPull:true,manualPullConfirmedEpoch:null,authorityClaimedAt:serverTimestamp()};
  await denied(updateDoc(doc(admin,"devices/b"),promotion));
  const h=writeBatch(admin);
  h.update(doc(admin,"devices/d"),{mode:"standby",manualPullConfirmedEpoch:null,authorityReleasedAt:serverTimestamp(),authorityRevokedAt:serverTimestamp()});
  h.update(doc(admin,"devices/b"),promotion);
  h.set(doc(admin,live),next);h.set(doc(admin,pub),projectLive(next));await h.commit();
  const remote=(await read(both,live)).data();
  const g={...remote.gameState,revision:remote.revision+1};
  const publish=db=>{const b=writeBatch(db);const n={...remote,gameState:{...g,syncAuthorityEpoch:2},revision:g.revision,updatedBy:"b",updatedAt:serverTimestamp()};b.set(doc(db,live),n);b.set(doc(db,pub),projectLive(n));return b.commit();};
  await denied(publish(ref));await denied(publish(both));
  await denied(updateDoc(doc(both,"devices/b"),{requiresManualPull:false,manualPullConfirmedEpoch:1,lastPulledAuthorityEpoch:1,manualPullConfirmedAt:serverTimestamp()}));
  await updateDoc(doc(both,"devices/b"),{requiresManualPull:false,manualPullConfirmedEpoch:2,lastPulledAuthorityEpoch:2,manualPullConfirmedAt:serverTimestamp(),authorityTournamentId:"T"});
  await publish(both);
});
test("Final slot is atomic and prevents a second Final",async()=>{
  const b=writeBatch(ref);
  b.set(doc(ref,t+"tournamentMatches/final"),{...scheduleDoc,round:"F",label:"Final",createdAt:serverTimestamp()});
  b.set(doc(ref,t+"matchSlots/final"),{matchId:"final"});
  b.set(doc(ref,t+"matchManagement/revision"),{revision:4,matchId:"final",action:"create",references:{A:["QF1","final"],B:["QF1","final"]}});
  await b.commit();
  const bad=writeBatch(ref);bad.set(doc(ref,t+"tournamentMatches/another-final"),{...scheduleDoc,round:"F",label:"Final",createdAt:serverTimestamp()});bad.set(doc(ref,t+"matchManagement/revision"),{revision:5,matchId:"another-final",action:"create",references:{A:["QF1","final","another-final"],B:["QF1","final","another-final"]}});await denied(bad.commit());
});
test("switch from a safe idle tournament and reject former tournament writes",async()=>{
  const old=(await read(both,live)).data();
  // Model a separate, already empty tournament using the trusted emulator seed;
  // production never has an unrestricted client to manufacture this fixture.
  await seed("appConfig/activeTournament",{tournamentId:"U"});
  await setDoc(doc(admin,"appConfig/activeTournament"),{tournamentId:"T",updatedAt:serverTimestamp()});
  assert.equal((await read(viewer,"appConfig/activeTournament")).data().tournamentId,"T");
  await denied(setDoc(doc(ref,"appConfig/activeTournament"),{tournamentId:"U",updatedAt:serverTimestamp()}));
  await denied(setDoc(doc(both,t2+"live/current"),old));
});

test("new tournament authority, first live state, maximum 21-point history and next match", async()=>{
  // Isolated second-tournament fixture. The client performs authority setup,
  // Pull confirmation, live publication and results through actual rules.
  await seed("appConfig/activeTournament",{tournamentId:"U"});
  for(const id of ["A","B","C","D"]) await seed(t2+"teams/"+id,{teamName:id,players:[id+"1",id+"2"]});
  await seed(t2+schedule,{...scheduleDoc,gameFormat:21});
  await seed(t2+"tournamentMatches/QF2",{...scheduleDoc,label:"QF2",teamAId:"C",teamBId:"D"});
  const lp=t2+"live/current", pp=t2+"livePublic/current", rp=t2+"matchResults/QF1", sp=t2+"resultSummaries/QF1";
  const a={deviceId:"b",epoch:3,tournamentId:"U",assignedAt:serverTimestamp()};
  const init=writeBatch(both);
  init.update(doc(both,"devices/b"),{authorityEpoch:3,primaryAssignmentEpoch:3,authorityTournamentId:"U",requiresManualPull:true,manualPullConfirmedEpoch:null});
  init.set(doc(both,lp),{authority:a,tournamentId:"U"});
  init.set(doc(both,pp),projectLive({authority:a,tournamentId:"U"}));
  await init.commit();
  const remote=(await read(both,lp)).data();
  assert.equal((await read(viewer,pp)).data().gameState,null);
  await updateDoc(doc(both,"devices/b"),{requiresManualPull:false,manualPullConfirmedEpoch:3,lastPulledAuthorityEpoch:3,manualPullConfirmedAt:serverTimestamp(),authorityTournamentId:"U"});
  const engine=createScoringEngine();
  const prepare=(id,A,B,format)=>engine.loadPrematchData({matchId:id,tournamentMatchId:id,matchLabel:id,round:"QF",teamAId:A,teamBId:B,teamA:{name:A,players:[A+"1",A+"2"]},teamB:{name:B,players:[B+"1",B+"2"]},gameFormat:format});
  const publish=async()=>{
    const g=engine.getState(), data={...remote,gameState:{...g,syncAuthorityEpoch:3,tournamentId:"U"},revision:g.revision,updatedBy:"b",updatedAt:serverTimestamp()};
    const b=writeBatch(both);b.set(doc(both,lp),data);b.set(doc(both,pp),projectLive(data));await b.commit();
  };
  prepare("QF1","A","B",21);await publish();engine.startMatch();await publish();
  const score=team=>engine.addPoint(engine.getState().courtSides.left===team?"left":"right");
  for(const winner of ["teamA","teamB","teamA"]){
    if(!engine.getState().started){engine.clearLastSetResult();engine.startMatch();await publish();}
    for(let i=0;i<29;i++){
      score("teamA");if(engine.getState().thirdGameSwapPending)engine.confirmThirdSetSwap();
      score("teamB");if(engine.getState().thirdGameSwapPending)engine.confirmThirdSetSwap();
    }
    score(winner);await publish();
  }
  const g=engine.getState();assert.equal(g.rallyHistory.length,177);assert.equal(g.gameInitialStates.length,3);assert.equal(g.matchFinished,true);
  const payload={...buildMatchResultPayload(g,serverTimestamp()),tournamentId:"U",resultDocumentId:"QF1",writerDeviceId:"b",authorityEpoch:3};
  const save=writeBatch(both);save.set(doc(both,rp),payload);save.set(doc(both,sp),projectResult(payload));await save.commit();
  assert.equal((await read(both,rp)).data().rallyHistory.length,177);await denied(read(viewer,rp));
  assert.equal((await read(viewer,sp)).data().rallyHistory,undefined);
  prepare("QF2","C","D",15);await publish();
  assert.equal((await read(viewer,pp)).data().gameState.prematch.matchId,"QF2");
  assert.equal((await read(both,rp)).data().rallyHistory.length,177);
});
