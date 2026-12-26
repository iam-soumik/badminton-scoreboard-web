import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";
import { checkedRoster, pairEntries, matchIntegrityStep, verifyReferences } from "../src/utils/registrationIntegrity.js";
import { operationErrorMessage } from "../src/utils/teamRegistration.js";
import { getPrematchPayload } from "../src/utils/prematchData.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { stateToken } from "../src/utils/durableRecovery.js";
import { resultExpectation } from "../src/utils/historyResultTransaction.js";
import { buildMatchResultPayload } from "../src/utils/utility.js";

const denied = p => assert.rejects(p,e=>e.code==="permission-denied");
const input = (name,p1=name+" One",p2=name+" Two")=>({teamName:name,player1:p1,player2:p2,ageGroup:"Open",address:""});
const payload=(name,p1,p2)=>{const {player1,player2,...rest}=input(name,p1,p2);return {...rest,players:[player1,player2],createdAt:fs.serverTimestamp()};};
const team=(c,t,id)=>fs.doc(c.db,"tournaments",t,"teams",id);
const registration=(c,t)=>fs.doc(c.db,"tournaments",t,"teamRegistration","revision");
const bracket=(c,t)=>fs.doc(c.db,"tournaments",t,"matchManagement","revision");
const schedule=(c,t,id)=>fs.doc(c.db,"tournaments",t,"tournamentMatches",id);
const rows=async(c,t,kind)=>(await fs.getDocsFromServer(fs.collection(c.db,"tournaments",t,kind))).docs.map(d=>({id:d.id,...d.data()}));
const data=async(ref)=>(await fs.getDocFromServer(ref)).data();
function directCreate(c,t,id,record,old,patch={}) {
  const batch=fs.writeBatch(c.db);
  batch.set(team(c,t,id),record);
  batch.set(registration(c,t),{revision:(old?.revision||0)+1,action:"create",teamId:id,count:(old?.count||0)+1,pairs:[...(old?.pairs||[]),...pairEntries(record)],...patch});
  return batch.commit();
}
function directMutation(c,t,id,action,old,record,patch={}) {
  const batch=fs.writeBatch(c.db), removed=pairEntries(record), remaining=old.pairs.filter(p=>!removed.some(r=>r.a===p.a&&r.b===p.b));
  const next={teamName:"Tampered",players:["New One","New Two"],ageGroup:"Open",address:""};
  if(action==="delete")batch.delete(team(c,t,id));else batch.update(team(c,t,id),next);
  batch.set(registration(c,t),{revision:old.revision+1,action,teamId:id,count:old.count-(action==="delete"?1:0),pairs:action==="delete"?remaining:[...remaining,...pairEntries(next)],...patch});
  return batch.commit();
}
async function accounts(f) {
  const admin=await f.account(["admin","referee"],"admin",f.main);
  const ref=await f.account(["referee"],"ref");
  const viewer=await f.account(["viewer"],"viewer");
  return {admin,ref,viewer};
}

test("10H direct capacity, unordered uniqueness, atomic guard, role boundary and concurrent registration for all supported sizes",async()=>{
  const f=await fixture("10h-capacity");
  try {
    const {admin,ref,viewer}=await accounts(f);
    const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
    for(const [n,round] of [[2,"F"],[4,"SF"],[8,"QF"],[16,"PREQF"],[32,"SUPER32"]]) {
      const t=f.prefix+"-"+n;
      await f.tournament.createTournament({id:t,name:t,teamCount:n,firstRound:round,gameFormat:15});
      await f.tournament.setActiveTournament(t);
      await save(admin.db,t,{action:"create",teamId:"A",input:input("A","Alice","Bob")});
      let old=await data(registration(admin,t));
      await denied(directCreate(ref,t,"duplicate",payload("duplicate","BOB","alice"),old));
      await denied(directCreate(ref,t,"duplicate",payload("duplicate","ALICE","BOB"),old,{pairs:[...old.pairs,...pairEntries(payload("fake"))]}));
      await denied(directCreate(ref,t,"fake-count",payload("fake-count"),old,{count:old.count}));
      await denied(fs.setDoc(registration(admin,t),{...old,revision:old.revision+1,pairs:[]}));
      await denied(fs.deleteDoc(registration(admin,t)));
      await denied(fs.setDoc(team(ref,t,"unguarded"),payload("unguarded")));
      await denied(directCreate(viewer,t,"viewer",payload("viewer"),old));
      await denied(fs.updateDoc(team(ref,t,"A"),{teamName:"changed"}));
      await denied(fs.deleteDoc(team(ref,t,"A")));
      // Old frontend-shaped guard cannot bypass the new contract.
      const legacy=fs.writeBatch(ref.db);legacy.set(team(ref,t,"legacy"),payload("legacy"));legacy.set(registration(ref,t),{revision:old.revision+1,teamId:"legacy",action:"create"});await denied(legacy.commit());
      for(let i=1;i<n-1;i++){
        await directCreate(ref,t,"T"+i,payload("T"+i),old);
        old=await data(registration(admin,t));
      }
      // Competing final slots, identical expected revision, exactly one commit.
      const concurrent=await Promise.allSettled([directCreate(ref,t,"lastA",payload("lastA"),old),directCreate(admin,t,"lastB",payload("lastB"),old)]);
      assert.equal(concurrent.filter(r=>r.status==="fulfilled").length,1);
      assert.equal(concurrent.filter(r=>r.status==="rejected").length,1);
      old=await data(registration(admin,t));assert.equal(old.count,n);assert.equal(old.pairs.length,2*n);
      await denied(directCreate(ref,t,"over",payload("over"),old));
      await denied(directCreate(ref,t,"A",payload("replacement"),old));
      const roster=await rows(admin,t,"teams");assert.equal(roster.length,n);
      const last=roster.find(r=>r.id.startsWith("last"));
      await save(admin.db,t,{action:"delete",teamId:last.id});
      old=await data(registration(admin,t));assert.equal(old.count,n-1);
      await directCreate(ref,t,last.id,payload(last.teamName,last.players[0],last.players[1]),old);
      assert.equal((await data(registration(admin,t))).count,n);console.log("Phase10H verified capacity",n);
      await assert.rejects(save(ref.db,t,{action:"create",input:input("overflow")}),/capacity/);
    }
    // Same pair in an independent tournament is valid; independent concurrent
    // duplicate creation cannot succeed twice even when two slots are open.
    const t=f.prefix+"-duplicates";
    await f.tournament.createTournament({id:t,name:t,teamCount:4});await f.tournament.setActiveTournament(t);
    const concurrent=await Promise.allSettled([directCreate(admin,t,"a",payload("same","Alice","Bob"),null),directCreate(ref,t,"b",payload("same","bob","ALICE"),null)]);
    assert.equal(concurrent.filter(r=>r.status==="fulfilled").length,1);
    const old=await data(registration(admin,t));await denied(directCreate(ref,t,"again",payload("again","BOB","ALICE"),old));
    console.log("Phase10H cross-scope duplicate verified; checking Unicode");
    await directCreate(ref,t,"unicode",payload("unicode","\u09b8\u09cc\u09ae\u09bf\u0995","Riv\u00c9"),old);
    const next=await data(registration(admin,t));
    const accent=payload("accent","\u09b8\u09cc\u09ae\u09bf\u0995","Riv\u00e9");
    await denied(directCreate(ref,t,"accent",payload("fake"),next,{pairs:[...next.pairs,...pairEntries(payload("fake"))],teamId:"wrong"}));
    const forged=fs.writeBatch(ref.db);forged.set(team(ref,t,"accent"),accent);forged.set(registration(ref,t),{revision:next.revision+1,action:"create",teamId:"accent",count:next.count+1,pairs:[...next.pairs,{a:"\u09b8\u09cc\u09ae\u09bf\u0995",b:"RIV\u00e9"},{a:"RIV\u00e9",b:"\u09b8\u09cc\u09ae\u09bf\u0995"}]});await denied(forged.commit());
    assert.equal((await data(registration(admin,t))).count,2);
    await assert.rejects(save(ref.db,t,{action:"create",input:input("accent","Other","Riv\u00e9")}),/uppercase spelling/);
  } finally {await f.close();}
});

test("10H direct schedule, live, completed and winner participant protection; reference transitions and permanent result",async()=>{
  const f=await fixture("10h-participants");
  try{
    const {admin,ref,viewer}=await accounts(f),save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
    const t=f.prefix+"-active";
    await f.tournament.createTournament({id:t,name:t,teamCount:4,gameFormat:15});await f.tournament.setActiveTournament(t);
    for(const id of ["A","B","C","D"])await save(admin.db,t,{action:"create",teamId:id,input:input(id)});
    const raceData={round:"SF",label:"SF2",teamAId:"C",teamBId:"D",gameFormat:15};
    const snapshot=async()=>{
      const [teams,matches,roster,guard]=await Promise.all([rows(admin,t,"teams"),rows(admin,t,"tournamentMatches"),
        data(registration(admin,t)),data(bracket(admin,t))]);
      checkedRoster({registrationIntegrityVersion:1,teamCount:4},teams,roster);
      verifyReferences(matches,guard);
      const assigned=matches.flatMap(m=>[m.teamAId,m.teamBId]);
      assert.equal(new Set(assigned).size,assigned.length);
      assert.ok(assigned.every(id=>teams.some(team=>team.id===id)));
      return {teams,matches,roster,guard};
    };
    const scheduleBatch=(actor,guard)=>{
      const batch=fs.writeBatch(actor.db);
      batch.set(schedule(actor,t,"SF2"),{...raceData,createdAt:fs.serverTimestamp()});
      batch.set(bracket(actor,t),matchIntegrityStep(guard,[],"create","SF2",raceData));
      return batch.commit();
    };
    for(let attempt=1;attempt<=4;attempt++){
      const before=await snapshot(), dRecord=await data(team(admin,t,"D"));
      assert.equal(before.matches.length,0);
      assert.equal(before.teams.length,4);
      if(attempt===1){
        await denied(scheduleBatch(viewer,before.guard));
        await denied(directMutation(ref,t,"D","delete",before.roster,dRecord));
        assert.deepEqual(await snapshot(),before);
      }
      const race=await Promise.allSettled([scheduleBatch(ref,before.guard),directMutation(admin,t,"D","delete",before.roster,dRecord)]);
      const [scheduled,deleted]=race.map(r=>r.status==="fulfilled");
      assert.ok(!(scheduled && deleted));
      for(const r of race.filter(r=>r.status==="rejected")){
        assert.ok(["permission-denied","aborted"].includes(r.reason.code),r.reason.message);
        assert.match(operationErrorMessage(r.reason),/refresh/i);
      }
      const after=await snapshot();
      assert.deepEqual(after.teams,before.teams.filter(team=>!deleted || team.id!=="D"));
      if(!deleted)assert.deepEqual(after.roster,before.roster);
      else assert.equal(after.roster.revision,before.roster.revision+1);
      if(!scheduled){
        assert.deepEqual(after.guard,before.guard);
        assert.deepEqual(after.matches,[]);
      }
      if(deleted)await save(admin.db,t,{action:"create",teamId:"D",input:input("D")});
      // A double denial must leave both guards untouched and allow a fresh schedule.
      if(!scheduled)await f.schedule.saveTournamentMatch(t,{operation:"create",input:raceData});
      const ready=await snapshot();
      assert.equal(ready.matches.length,1);
      assert.deepEqual(ready.matches[0],{...raceData,id:"SF2",createdAt:ready.matches[0].createdAt});
      assert.deepEqual(ready.guard,matchIntegrityStep(before.guard,[],"create","SF2",raceData));
      await f.schedule.saveTournamentMatch(t,{operation:"delete",matchId:"SF2"});
      console.log("E2 schedule/delete",attempt,scheduled,deleted,"verified and released");
    }
    await f.schedule.saveTournamentMatch(t,{operation:"create",input:{round:"SF",label:"SF1",teamAId:"A",teamBId:"B",gameFormat:15}});
    let guard=await data(bracket(admin,t));const old=await data(registration(admin,t));
    const a=await data(team(admin,t,"A")),b=await data(team(admin,t,"B"));
    await denied(directMutation(admin,t,"A","update",old,a));
    await denied(directMutation(admin,t,"B","delete",old,b));
    await denied(fs.updateDoc(team(admin,t,"A"),{players:["Indirect","Change"]}));
    await denied(fs.setDoc(bracket(admin,t),{...guard,revision:guard.revision+1,references:{}}));
    await denied(fs.deleteDoc(bracket(admin,t)));
    // A batch cannot delete the scheduled match and use the newly released
    // reference to mutate a participant in the same operation.
    const both=fs.writeBatch(admin.db);
    both.delete(schedule(admin,t,"SF1"));both.set(bracket(admin,t),matchIntegrityStep(guard,await rows(admin,t,"tournamentMatches"),"delete","SF1",null));
    both.delete(team(admin,t,"B"));both.set(registration(admin,t),{...old,revision:old.revision+1,action:"delete",teamId:"B",count:old.count-1,pairs:old.pairs.filter(p=>!pairEntries(b).some(r=>r.a===p.a&&r.b===p.b))});
    await denied(both.commit());
    // Maximum reference delta: replace both teams, then delete; all four
    // affected keys validated and existing unreferenced teams remain editable.
    await f.schedule.saveTournamentMatch(t,{operation:"update",matchId:"SF1",input:{round:"SF",label:"SF1",teamAId:"C",teamBId:"D",gameFormat:15}});
    assert.deepEqual((await data(bracket(admin,t))).references,{C:["SF1"],D:["SF1"]});
    await save(admin.db,t,{action:"update",teamId:"A",input:input("A corrected")});
    await f.schedule.saveTournamentMatch(t,{operation:"delete",matchId:"SF1"});
    assert.deepEqual((await data(bracket(admin,t))).references,{});
    await save(admin.db,t,{action:"delete",teamId:"D"});
    await save(admin.db,t,{action:"create",teamId:"D",input:input("D")});
    await f.schedule.saveTournamentMatch(t,{operation:"create",input:{round:"SF",label:"SF1",teamAId:"A",teamBId:"B",gameFormat:15}});
    await f.assign(admin,t,admin,[admin,ref,viewer]);
    const pull=await f.pull.pullLatestMatchState({tournamentId:t,deviceId:admin.deviceId,dispatch:()=>{}});
    const epoch=pull.authorityEpoch;await f.pull.confirmLatestMatchState({tournamentId:t,deviceId:admin.deviceId,authorityEpoch:epoch});
    const config={id:t,teamCount:4,firstRound:"SF",gameFormat:15,_serverVerified:true};
    const prematch=async()=>getPrematchPayload({teams:{records:await rows(admin,t,"teams"),status:"ready"},matches:{records:await rows(admin,t,"tournamentMatches"),status:"ready"},results:{records:[],status:"ready"}},config,"SF1");
    const engine=createScoringEngine();engine.loadPrematchData(await prematch());
    let baseline=stateToken(null);
    const publish=async()=>{const g=engine.getState();const ack=await f.sync.pushMatchState(g,admin.deviceId,t,epoch,{allowed:[baseline],recovered:false});assert.equal(ack.written,true,ack.reason);baseline=stateToken(g);};
    await publish();engine.startMatch();await publish();
    const liveBefore=await data(f.tournament.tournamentLiveDoc(t));
    const guardNow=await data(registration(admin,t));const aNow=await data(team(admin,t,"A"));
    await denied(directMutation(admin,t,"A","update",guardNow,aNow));await denied(directMutation(admin,t,"B","delete",guardNow,b));
    assert.deepEqual(await data(f.tournament.tournamentLiveDoc(t)),liveBefore);assert.ok(await prematch());
    for(let game=0;game<2;game++){if(game){engine.clearLastSetResult();engine.startMatch();await publish();}for(let p=0;p<15;p++)engine.addPoint(engine.getState().courtSides.left==="teamA"?"left":"right");await publish();}
    const resultRef=f.tournament.tournamentSubDoc(t,"matchResults","SF1");
    const persist=()=>f.result.savePermanentMatchResult({resultRef,payload:buildMatchResultPayload(engine.getState(),fs.serverTimestamp()),tournamentId:t,resultDocumentId:"SF1",deviceId:admin.deviceId,expectedEpoch:epoch,guardExisting:true});
    assert.equal((await persist()).saved,true);
    const result=await data(resultRef);assert.equal(result.winnerTeamId,"A");
    await denied(directMutation(admin,t,"A","delete",guardNow,aNow));assert.deepEqual(await data(resultRef),result);
    guard=await data(bracket(admin,t));assert.deepEqual(guard.references,{A:["SF1"],B:["SF1"]});
    const publishedExpectation=resultExpectation(buildMatchResultPayload(engine.getState(),fs.serverTimestamp()));
    engine.undo();await publish();
    assert.equal((await f.result.deletePermanentMatchResult({resultRef,tournamentId:t,deviceId:admin.deviceId,expectedEpoch:epoch,expectedResult:publishedExpectation})).deleted,true);
    assert.equal((await fs.getDocFromServer(resultRef)).exists(),false);
    await denied(directMutation(admin,t,"A","delete",guardNow,aNow));
    engine.addPoint(engine.getState().courtSides.left==="teamA"?"left":"right");await publish();assert.equal((await persist()).saved,true);
    assert.equal((await data(resultRef)).winnerTeamId,"A");assert.deepEqual((await data(bracket(admin,t))).references,guard.references);
    await denied(directMutation(admin,t,"A","delete",guardNow,aNow));
  }finally{await f.close();}
});
