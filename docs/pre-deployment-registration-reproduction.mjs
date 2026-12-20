/* Isolated pre-deployment diagnostic, not a passing security assertion suite.
   Demonstrates the previously documented registration authorization gap. */
import assert from "node:assert/strict";
import { fixture } from "../security-tests/phase8-fixture.mjs";
import * as fs from "../security-tests/phase8-firestore.mjs";
import { getPrematchPayload } from "../src/utils/prematchData.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { stateToken } from "../src/utils/durableRecovery.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";

const f=await fixture("predeployment-roster");
const evidence={};
const denied=promise=>assert.rejects(promise,e=>e.code==="permission-denied");
try {
  const admin=await f.account(["admin","referee"],"admin",f.main);
  const ref=await f.account(["referee"],"ref");
  const viewer=await f.account(["viewer"],"viewer");
  const {saveRegisteredTeam}=await f.load("firebase/teamRegistration.js");
  const t=f.prefix+"-active",other=f.prefix+"-inactive";
  for(const id of [t,other])await f.tournament.createTournament({id,name:id,teamCount:2,firstRound:"F",gameFormat:15});
  // Create a real record in the other tournament, then switch away.
  await f.tournament.setActiveTournament(other);
  await saveRegisteredTeam(admin.db,other,{action:"create",teamId:"A",input:{teamName:"Other A",player1:"Other One",player2:"Other Two",ageGroup:"Open",address:""}});
  await f.tournament.setActiveTournament(t);
  const team=(c,id,tid=t)=>fs.doc(c.db,"tournaments",tid,"teams",id);
  const guard=(c,tid=t)=>fs.doc(c.db,"tournaments",tid,"teamRegistration","revision");
  const roster=async()=> (await fs.getDocsFromServer(fs.collection(admin.db,"tournaments",t,"teams"))).docs.map(d=>({id:d.id,...d.data()}));
  const input=label=>({teamName:label,player1:label+" One",player2:label+" Two",ageGroup:"Open",address:""});
  const direct=(client,id,label,revision,tid=t)=>{
    const {player1,player2,...v}=input(label);
    const batch=fs.writeBatch(client.db);
    batch.set(team(client,id,tid),{...v,players:[player1,player2],createdAt:fs.serverTimestamp()});
    batch.set(guard(client,tid),{revision,teamId:id,action:"create"});
    return batch.commit();
  };
  for(const label of ["A","B"]) await saveRegisteredTeam(admin.db,t,{action:"create",teamId:label,input:input(label)});
  await assert.rejects(saveRegisteredTeam(ref.db,t,{action:"create",input:input("Overflow")}),/capacity/);
  await assert.rejects(saveRegisteredTeam(ref.db,t,{action:"create",input:input("A")}),/already registered|capacity/);
  await denied(direct(viewer,"viewer","Viewer",3));
  await denied(direct(ref,"inactive","Inactive",2,other));
  await denied(fs.updateDoc(team(ref,"A"),{players:["Not","Allowed"]}));
  await denied(fs.deleteDoc(team(ref,"B")));
  await denied(fs.updateDoc(team(admin,"A",other),{teamName:"Inactive"}));
  await denied(fs.deleteDoc(team(admin,"A",other)));
  const otherRecord=(await fs.getDocFromServer(team(admin,"A",other))).data();
  assert.equal(otherRecord.teamName,"Other A");
  evidence.denied={viewerCreate:true,refereeInactiveCreate:true,refereeEdit:true,refereeDelete:true,adminInactiveEdit:true,adminInactiveDelete:true};
  // Authorized staff can bypass the roster-wide checks via a valid guard commit.
  await direct(ref,"overflow","Overflow",3);
  await direct(ref,"duplicate","A",4);
  let teams=await roster();
  assert.equal(teams.length,4);
  assert.equal(teams.filter(d=>d.teamName==="A").length,2);
  evidence.directReferee={configuredCapacity:2,actualTeams:teams.length,duplicatePairs:2};
  // Restore fixture roster through authorized direct admin operations solely to
  // isolate the scheduled/live/result checks. This is NOT a production repair.
  await fs.deleteDoc(team(admin,"overflow"));await fs.deleteDoc(team(admin,"duplicate"));
  await f.assign(admin,t,admin,[admin,ref,viewer]);
  const pull=await f.pull.pullLatestMatchState({tournamentId:t,deviceId:admin.deviceId,dispatch:()=>{}});
  const epoch=pull.authorityEpoch;
  await f.pull.confirmLatestMatchState({tournamentId:t,deviceId:admin.deviceId,authorityEpoch:epoch});
  const match=(await f.schedule.saveTournamentMatch(t,{operation:"create",input:{label:"Final",round:"F",teamAId:"A",teamBId:"B",gameFormat:15}})).expected;
  const id="final";
  const config={id:t,teamCount:2,firstRound:"F",gameFormat:15,_serverVerified:true};
  const payload=async()=>getPrematchPayload({teams:{records:await roster(),status:"ready"},matches:{records:[{...match,id}],status:"ready"},results:{records:[],status:"ready"}},config,id);
  const original=await payload();assert.ok(original);
  await assert.rejects(saveRegisteredTeam(admin.db,t,{action:"update",teamId:"A",input:input("Changed")}),/scheduled|completed/);
  await assert.rejects(saveRegisteredTeam(admin.db,t,{action:"delete",teamId:"A"}),/scheduled|completed/);
  await fs.updateDoc(team(admin,"A"),{players:["Different One","Different Two"]});
  assert.deepEqual((await payload()).teamA.players,["Different One","Different Two"]);
  evidence.scheduledAdminMutation={accepted:true,prematchParticipantsChanged:true};
  await fs.updateDoc(team(admin,"A"),{players:original.teamA.players});
  const engine=createScoringEngine();engine.loadPrematchData(original);
  let baseline=stateToken(null);
  const publish=async()=>{const game=engine.getState();const ack=await f.sync.pushMatchState(game,admin.deviceId,t,epoch,{allowed:[baseline],recovered:false});assert.equal(ack.written,true,ack.reason);baseline=stateToken(game);};
  await publish();engine.startMatch();await publish();
  const liveRef=f.tournament.tournamentLiveDoc(t),liveBefore=(await fs.getDocFromServer(liveRef)).data();
  await fs.updateDoc(team(admin,"A"),{players:["Live Changed One","Live Changed Two"]});
  await fs.deleteDoc(team(admin,"B"));
  const liveAfter=(await fs.getDocFromServer(liveRef)).data();
  assert.deepEqual(liveAfter,liveBefore);
  assert.equal(await payload(),null);
  evidence.liveAdminMutation={accepted:true,deletedScheduledTeam:true,liveStateUnchanged:true,prematchOptionUnavailable:true};
  await fs.updateDoc(team(admin,"A"),{players:original.teamA.players});
  await direct(ref,"B","B",5);
  // Complete a real match and persist using normal authority and results adapters.
  for(let game=0;game<2;game++){if(game){engine.clearLastSetResult();engine.startMatch();await publish();}for(let p=0;p<15;p++)engine.addPoint(engine.getState().courtSides.left==="teamA"?"left":"right");await publish();}
  assert.equal(engine.getState().matchFinished,true);
  const resultRef=f.tournament.tournamentSubDoc(t,"matchResults",id);
  assert.equal((await f.result.savePermanentMatchResult({resultRef,payload:buildMatchResultPayload(engine.getState(),fs.serverTimestamp()),tournamentId:t,resultDocumentId:id,deviceId:admin.deviceId,expectedEpoch:epoch,guardExisting:true})).saved,true);
  const result=(await fs.getDocFromServer(resultRef)).data();
  await fs.updateDoc(team(admin,"A"),{teamName:"Historical renamed"});
  await fs.deleteDoc(team(admin,"A"));
  assert.deepEqual((await fs.getDocFromServer(resultRef)).data(),result);
  assert.equal((await fs.getDocFromServer(team(admin,"A"))).exists(),false);
  evidence.completedAdminMutation={accepted:true,winnerRosterDeleted:true,permanentResultUnchanged:true};
  await denied(fs.updateDoc(fs.doc(ref.db,"tournaments",t,"live","current"),{revision:999999}));
  await denied(fs.updateDoc(fs.doc(ref.db,"devices",ref.deviceId),{mode:"primary"}));
  await denied(fs.updateDoc(fs.doc(ref.db,"tournaments",t,"matchResults",id),{winnerTeamId:"overflow"}));
  evidence.denied.nonPrimaryLiveWrite=true;evidence.denied.selfPromotion=true;evidence.denied.nonPrimaryResultWrite=true;
  console.log("REGISTRATION_EXPOSURE",JSON.stringify(evidence));
} finally {await f.close();}
