// Isolated supplemental rollout verification; never contact production.
// Uses the archived pre-10H rules and then hot-loads current rules into the
// same demo emulator, keeping user/device/tournament documents intact.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fixture } from "../security-tests/phase8-fixture.mjs";
import { PROJECT,requireEmulator } from "../security-tests/phase8-metrics.mjs";
import * as fs from "../security-tests/phase8-firestore.mjs";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";
import { createRecoveryJournal,stateToken,unresolved } from "../src/utils/durableRecovery.js";
import { audioScope } from "../src/utils/audioManagement.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { getPrematchPayload } from "../src/utils/prematchData.js";
import { registrationStep,matchIntegrityStep } from "../src/utils/registrationIntegrity.js";

requireEmulator();
async function loadRules(content,label) {
  requireEmulator();
  const response=await fetch("http://127.0.0.1:18080/emulator/v1/projects/"+PROJECT+":securityRules",{
    method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({ignore_errors:false,rules:{files:[{name:"firestore.rules",content}]}})
  });
  const text=await response.text();
  assert.ok(response.ok,text);
  const body=text?JSON.parse(text):{};
  assert.deepEqual((body.issues||[]).filter(i=>i.severity==="ERROR"),[]);
  console.log("RULES LOADED",label);
}
const oldRules=execFileSync("git",["show","9fe420e00756bd278620e42868c4a18287319355:firestore.rules"],{encoding:"utf8"});
const newRules=readFileSync(new URL("../firestore.rules",import.meta.url),"utf8");
await loadRules(oldRules,"pre-10H");
const f=await fixture("fresh-10h-rollout");
try {
  const primary=await f.account(["admin","referee"],"primary",f.main);
  const referee=await f.account(["referee"],"standby");
  const admin=await f.account(["admin"],"admin");
  const viewer=await f.account(["viewer"],"projector");
  const clients=[primary,referee,admin,viewer];
  const legacy=f.prefix+"-legacy", outdoor=f.prefix+"-outdoor", indoor=f.prefix+"-indoor";
  const device=c=>fs.doc(c.db,"devices",c.deviceId);
  const account=c=>fs.doc(admin.db,"appUsers",c.uid);
  const config=t=>fs.doc(admin.db,"tournaments",t);
  const sub=(t,kind,id,c=admin)=>fs.doc(c.db,"tournaments",t,kind,id);
  const pointer=fs.doc(admin.db,"appConfig","activeTournament");
  const get=async ref=>(await fs.getDocFromServer(ref)).data();
  const rows=async(t,kind,c=admin)=>(await fs.getDocsFromServer(fs.collection(c.db,"tournaments",t,kind))).docs.map(s=>({id:s.id,...s.data()}));
  const absent=async ref=>assert.equal((await fs.getDocFromServer(ref)).exists(),false);
  const deny=promise=>assert.rejects(promise,e=>e.code==="permission-denied");
  const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
  const input=id=>({teamName:"Team "+id,player1:id+" One",player2:id+" Two",ageGroup:"Open",address:""});
  const oldTeam=id=>({teamName:"Team "+id,players:[id+" One",id+" Two"],ageGroup:"Open",address:"",createdAt:fs.serverTimestamp()});
  const live=t=>sub(t,"live","current");
  const publicRef=t=>sub(t,"livePublic","current",viewer);
  for(const [i,c] of clients.entries()) await fs.updateDoc(fs.doc(admin.db,"devices",c.deviceId),{nickName:"Existing device "+i});
  await fs.updateDoc(fs.doc(admin.db,"devices",viewer.deviceId),{mode:"projector"});
  // Actual old-rule permitted config + legacy guard write protocol.
  await fs.setDoc(config(legacy),{name:"Legacy test tournament",teamCount:4,firstRound:"SF",gameFormat:15,configurationSafetyVersion:1,createdAt:fs.serverTimestamp(),updatedAt:fs.serverTimestamp()});
  await f.tournament.setActiveTournament(legacy);
  for(const [i,id] of ["A","B","C","D"].entries()){
    const batch=fs.writeBatch(admin.db);
    batch.set(sub(legacy,"teams",id),oldTeam(id));
    batch.set(sub(legacy,"teamRegistration","revision"),{revision:i+1,teamId:id,action:"create"});
    await batch.commit();
  }
  for(const [i,[id,teamAId,teamBId]] of [["SF1","A","B"],["SF2","C","D"]].entries()){
    const batch=fs.writeBatch(admin.db);
    batch.set(sub(legacy,"tournamentMatches",id),{label:id,round:"SF",teamAId,teamBId,gameFormat:15,createdAt:fs.serverTimestamp()});
    batch.set(sub(legacy,"matchManagement","revision"),{revision:i+1});
    await batch.commit();
  }
  await deny(f.tournament.createTournament({id:outdoor,name:"New before rules",teamCount:16}));
  await absent(config(outdoor));
  // Use the real scoring, Pull, result and audio adapters. Admin assignment
  // uses the existing fixture's verified transaction matching AdminPanel.
  let epoch,tid,engine,baseline,journal;
  const journals=new Map();
  const storage={async get(k){return structuredClone(journals.get(k));},async put(v){journals.set(v.key,structuredClone(v));},async delete(k){journals.delete(k);}};
  const localSafe=async()=>{if([...journals.values()].some(r=>unresolved(r)||r.inFlight))throw Error("Unresolved local recovery");};
  const assign=async t=>{
    tid=t;epoch=await f.assign(admin,t,primary,clients);
    engine=createScoringEngine();baseline=stateToken(null);
    journal=createRecoveryJournal({projectId:PROJECT,userId:primary.uid,deviceId:primary.deviceId,tournamentId:t},{storage});
  };
  const pull=async()=>{
    const p=await f.pull.pullLatestMatchState({deviceId:primary.deviceId,tournamentId:tid,dispatch:()=>{}});
    assert.equal(p.authorityEpoch,epoch);
    assert.equal(p.hasLiveMatch,false);
    const blocked=await f.sync.pushMatchState(engine.getState(),primary.deviceId,tid,epoch,{allowed:[baseline],recovered:false});
    assert.equal(blocked.written,false);assert.equal(blocked.reason,"manual-pull-required");
    await f.pull.confirmLatestMatchState({deviceId:primary.deviceId,tournamentId:tid,authorityEpoch:epoch});
    journal.initialize(engine.getState(),epoch,null,true);await journal.flush();
  };
  const publish=async()=>{
    const game=engine.getState();journal.capture(game);const generation=journal.generation();
    journal.markSending(game);await journal.flush();
    const ack=await f.sync.pushMatchState(game,primary.deviceId,tid,epoch,{allowed:[baseline],recovered:false});
    assert.equal(ack.written,true,ack.reason);baseline=stateToken(game);
    journal.acknowledge(game,generation);await journal.flush();
    const server=await get(live(tid));assert.equal(stateToken(server.gameState),stateToken(game));
    assert.deepEqual(await get(publicRef(tid)),projectLive(server));
    return server;
  };
  const prep=async id=>{
    const data=await get(config(tid));
    const payload=getPrematchPayload({
      teams:{records:await rows(tid,"teams"),status:"ready"},
      matches:{records:await rows(tid,"tournamentMatches"),status:"ready"},
      results:{records:await rows(tid,"matchResults"),status:"ready"}
    },{id:tid,...data,_serverVerified:true},id);
    assert.ok(payload);
    engine.loadPrematchData(payload);await publish();
    engine.startMatch();await publish();
  };
  const point=()=>engine.addPoint(engine.getState().courtSides.left==="teamA"?"left":"right");
  const complete=async()=>{
    for(let i=0;i<100&&!engine.getState().matchFinished;i++){
      if(engine.getState().lastSetResult){engine.clearLastSetResult();engine.startMatch();await publish();}
      else point();
    }
    assert.equal(engine.getState().matchFinished,true);
    assert.deepEqual(engine.getState().gamesWon,{teamA:2,teamB:0});
    await publish();
  };
  const persist=async id=>{
    const resultRef=f.tournament.tournamentSubDoc(tid,"matchResults",id);
    const outcome=await f.result.savePermanentMatchResult({resultRef,payload:buildMatchResultPayload(engine.getState(),fs.serverTimestamp()),tournamentId:tid,resultDocumentId:id,deviceId:primary.deviceId,expectedEpoch:epoch,guardExisting:true});
    assert.equal(outcome.saved,true);
    const result=await get(resultRef);
    assert.equal(result.winnerTeamId,engine.getState().prematch.teamAId);
    assert.equal(result.rallyHistory.length,engine.getState().rallyHistory.length);
    assert.equal((await get(sub(tid,"resultSummaries",id,viewer))).winnerTeamId,result.winnerTeamId);
    return result;
  };
  await assign(legacy);await pull();await prep("SF1");await complete();
  const legacyResult=await persist("SF1");
  engine.startNewMatch();await publish();await prep("SF2");
  await f.audio.assignMatchAudio({tournamentId:legacy,actorId:primary.deviceId,targetId:viewer.deviceId,expectedScope:audioScope(engine.getState()),expectedAssignmentRevision:0});
  point();await publish();engine.pauseMatch();await publish();
  const preservedAccounts=await Promise.all(clients.map(account).map(get));
  const preservedDevices=await Promise.all(clients.map(device).map(get));
  const legacyRoster=await rows(legacy,"teams"),legacyMatches=await rows(legacy,"tournamentMatches");
  // Rule replacement on same emulator: no data import/reset or migration.
  await loadRules(newRules,"Phase 10H");
  assert.deepEqual(await Promise.all(clients.map(account).map(get)),preservedAccounts);
  assert.deepEqual(await Promise.all(clients.map(device).map(get)),preservedDevices);
  for(const [i,c] of clients.entries()){
    assert.equal(c.auth.currentUser.uid,c.uid);
    await f.registration.registerApprovedDevice({db:c.db,uid:c.uid,roles:c.roles,deviceId:c.deviceId,systemName:"Refresh must preserve nickname"});
    const record=await get(device(c));assert.equal(record.nickName,"Existing device "+i);
    assert.equal(record.mode,preservedDevices[i].mode);assert.equal(record.userId,c.uid);
  }
  assert.deepEqual(await get(sub(legacy,"matchResults","SF1")),legacyResult);
  // Active unverified old roster and bracket blocked, including direct old
  // protocol. The guard must not be rewritten to fake verified provenance.
  await assert.rejects(save(referee.db,legacy,{action:"create",input:input("E")}),/migration/);
  await assert.rejects(f.schedule.saveTournamentMatch(legacy,{operation:"create",input:{round:"SF",label:"SF2",teamAId:"C",teamBId:"D",gameFormat:15}}),/migration/);
  await deny(fs.updateDoc(sub(legacy,"teams","A"),{teamName:"tamper"}));
  await deny(fs.setDoc(sub(legacy,"rosterIntegrity","verified"),{version:1}));
  const oldBatch=fs.writeBatch(admin.db);oldBatch.set(sub(legacy,"teams","E"),oldTeam("E"));oldBatch.set(sub(legacy,"teamRegistration","revision"),{revision:5,teamId:"E",action:"create"});await deny(oldBatch.commit());
  await absent(sub(legacy,"rosterIntegrity","verified"));
  for(const [t,n] of [[outdoor,16],[indoor,8]]){
    await f.tournament.createTournament({id:t,name:t,teamCount:n});
    assert.equal((await get(config(t))).registrationIntegrityVersion,1);
    assert.equal((await get(config(t))).gameFormat,15);
    assert.deepEqual(await get(sub(t,"rosterIntegrity","verified")),{version:1});
    await absent(sub(t,"teamRegistration","revision"));await absent(sub(t,"matchManagement","revision"));
  }
  await assert.rejects(f.tournament.setActiveTournament(outdoor,{assertLocalSafe:localSafe}),/paused/);
  await deny(fs.setDoc(pointer,{tournamentId:outdoor,updatedAt:fs.serverTimestamp()}));
  engine.resumeMatch();await publish();await complete();
  await assert.rejects(f.tournament.setActiveTournament(outdoor,{assertLocalSafe:localSafe}),/completed result/);
  const legacySecond=await persist("SF2");
  // Verify local unresolved recovery is not bypassed by the switch workflow.
  await assert.rejects(f.tournament.setActiveTournament(outdoor,{assertLocalSafe:async()=>{throw Error("Unresolved local recovery");}}),/local recovery/);
  assert.equal((await get(pointer)).tournamentId,legacy);
  const legacyAudio=(await get(live(legacy))).audioAssignment;
  assert.equal(legacyAudio.deviceId,viewer.deviceId);
  await f.tournament.setActiveTournament(outdoor,{assertLocalSafe:localSafe});
  assert.equal((await get(pointer)).tournamentId,outdoor);
  assert.equal((await get(live(legacy))).audioAssignment.deviceId,null);
  assert.equal((await get(publicRef(legacy))).audioAssignment.deviceId,null);
  assert.deepEqual(await rows(legacy,"teams"),legacyRoster);
  assert.deepEqual(await rows(legacy,"tournamentMatches"),legacyMatches);
  console.log("PASS legacy rule transition, approved device reinitialization, legacy guards frozen, safe result/audio/pointer transition");
  // Assign the existing Primary to fresh tournaments. Both reuse A/B team
  // IDs and pairs deliberately; integrity and match identities are scoped.
  const results={};
  for(const [t,n,round,id,next] of [[outdoor,16,"PREQF","PQF1",indoor],[indoor,8,"QF","QF1",outdoor]]){
    await absent(live(t));await assign(t);
    await assert.rejects(f.tournament.setActiveTournament(next,{assertLocalSafe:localSafe}),/Mandatory Pull/);
    await pull();
    const ids=["A","B",...Array.from({length:n-2},(_,i)=>"T"+(i+3))];
    for(const [index,teamId] of ids.entries())await save(index%2===0?referee.db:admin.db,t,{action:"create",teamId,input:input(teamId)});
    assert.equal((await get(sub(t,"teamRegistration","revision"))).count,n);
    assert.equal((await get(sub(t,"teamRegistration","revision"))).pairs.length,2*n);
    await assert.rejects(save(referee.db,t,{action:"create",input:{...input("A"),player1:"A Two",player2:"A One"}}),/already registered|duplicate/i);
    await assert.rejects(save(referee.db,t,{action:"create",input:input("extra")}),/capacity/i);
    const match=await f.schedule.saveTournamentMatch(t,{operation:"create",input:{round,label:id,teamAId:"A",teamBId:"B",gameFormat:15}});
    assert.equal(match.id,id);assert.deepEqual((await get(sub(t,"matchManagement","revision"))).references,{A:[id],B:[id]});
    await assert.rejects(save(admin.db,t,{action:"delete",teamId:"A"}),/scheduled or completed/);
    const roster=await rows(t,"teams"),registration=await get(sub(t,"teamRegistration","revision"));
    const batch=fs.writeBatch(admin.db);batch.delete(sub(t,"teams","B"));batch.set(sub(t,"teamRegistration","revision"),registrationStep(registration,roster,"delete","B",null));await deny(batch.commit());
    const currentMatch=await get(sub(t,"tournamentMatches",id)),bracket=await get(sub(t,"matchManagement","revision"));
    await prep(id);point();await publish();
    // Correctly formed reference update cannot substitute a live participant.
    const changed={...currentMatch,teamBId:"T3"};
    const substitution=fs.writeBatch(admin.db);substitution.update(sub(t,"tournamentMatches",id),{teamBId:"T3"});
    substitution.set(sub(t,"matchManagement","revision"),matchIntegrityStep(bracket,await rows(t,"tournamentMatches"),"update",id,changed));await deny(substitution.commit());
    await f.audio.assignMatchAudio({tournamentId:t,actorId:primary.deviceId,targetId:viewer.deviceId,expectedScope:audioScope(engine.getState()),expectedAssignmentRevision:0});
    await complete();
    await assert.rejects(f.tournament.setActiveTournament(next,{assertLocalSafe:localSafe}),/completed result/);
    results[t]=await persist(id);
    await assert.rejects(save(admin.db,t,{action:"delete",teamId:"B"}),/loaded on the scoreboard/);
    if(t===outdoor){
      await f.tournament.setActiveTournament(indoor,{assertLocalSafe:localSafe});
      assert.equal((await get(pointer)).tournamentId,indoor);
      assert.equal((await get(live(outdoor))).audioAssignment.deviceId,null);
    }
    console.log("PASS fresh",n,"teams, protected participant, result",id);
  }
  // Both fresh tournament records remain isolated. Return to the first one,
  // obtain a new epoch and Pull the acknowledged finished state, not indoor.
  await f.tournament.setActiveTournament(outdoor,{assertLocalSafe:localSafe});
  const previousEpoch=epoch;epoch=await f.assign(admin,outdoor,primary,clients);assert.ok(epoch>previousEpoch);
  const returned=await f.pull.pullLatestMatchState({deviceId:primary.deviceId,tournamentId:outdoor,dispatch:()=>{}});
  assert.equal(returned.hasLiveMatch,true);assert.equal(returned.game.prematch.tournamentMatchId,"PQF1");
  assert.equal(returned.game.matchStatus,"finished");
  await f.pull.confirmLatestMatchState({deviceId:primary.deviceId,tournamentId:outdoor,authorityEpoch:epoch});
  assert.deepEqual(await get(sub(outdoor,"matchResults","PQF1")),results[outdoor]);
  assert.deepEqual(await get(sub(indoor,"matchResults","QF1")),results[indoor]);
  assert.deepEqual(await get(sub(legacy,"matchResults","SF1")),legacyResult);
  assert.deepEqual(await get(sub(legacy,"matchResults","SF2")),legacySecond);
  await absent(sub(legacy,"rosterIntegrity","verified"));
  assert.equal((await get(sub(legacy,"teamRegistration","revision"))).revision,4);
  assert.equal((await get(sub(legacy,"matchManagement","revision"))).revision,2);
  assert.deepEqual(await Promise.all(clients.map(account).map(get)),preservedAccounts);
  for(const [i,c] of clients.entries())assert.equal((await get(device(c))).nickName,"Existing device "+i);
  assert.equal([...journals.values()].some(r=>unresolved(r)||r.inFlight),false);
  console.log("PASS returned to fresh outdoor; legacy history, accounts, nicknames, tournament-scoped result and recovery preserved; zero migration operations");
}finally{
  await f.close();
}
