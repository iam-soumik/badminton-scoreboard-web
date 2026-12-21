import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";
import { migrateIntegrity } from "../scripts/phase10h-migrate.mjs";
const project="demo-badminton-security-tests";
const encode=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path,record){
  if(process.env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:18080")throw new Error("Local emulator only");
  const r=await fetch("http://127.0.0.1:18080/v1/projects/"+project+"/databases/(default)/documents/"+path,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(record).map(([k,x])=>[k,encode(x)]))})});
  assert.ok(r.ok,await r.text());
}
const deny=p=>assert.rejects(p,e=>e.code==="permission-denied");
const team=(id)=>({teamName:id,players:[id+" One",id+" Two"],ageGroup:"Open",address:""});
const cfg={name:"Legacy",teamCount:4,firstRound:"SF",gameFormat:15,configurationSafetyVersion:1};
test("10H trusted migration dry-run, legacy freeze, stale digest, atomic apply, replay, and immutable history",async()=>{
  const f=await fixture("10h-migration");
  const dir=await mkdtemp(join(tmpdir(),"10h-migration-fixture-"));
  try{
    const admin=await f.account(["admin","referee"],"admin",f.main),ref=await f.account(["referee"],"ref");
    const t=f.prefix+"-legacy",base="tournaments/"+t,doc=(c,s)=>fs.doc(c.db,base+s);
    await seed(base,cfg);await seed(base+"/teams/A",team("A"));await seed(base+"/teams/B",team("B"));
    await seed(base+"/teams/C",team("C"));await seed(base+"/teamRegistration/revision",{revision:3,teamId:"C",action:"create"});
    const match={label:"SF1",round:"SF",teamAId:"A",teamBId:"B",gameFormat:15,createdAt:1};
    await seed(base+"/tournamentMatches/SF1",match);await seed(base+"/matchManagement/revision",{revision:1});
    const result={tournamentId:t,matchId:"SF1",tournamentMatchId:"SF1",resultDocumentId:"SF1",teamAId:"B",teamBId:"A",winnerTeamId:"A",gamesWon:{teamA:0,teamB:2},setResults:[{teamA:3,teamB:15},{teamA:2,teamB:15}]};
    await seed(base+"/matchResults/SF1",result);await seed(base+"/resultSummaries/SF1",result);
    await f.tournament.setActiveTournament(t);
    const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
    const create={action:"create",teamId:"D",input:{teamName:"D",player1:"D One",player2:"D Two",ageGroup:"Open",address:""}};
    await assert.rejects(save(ref.db,t,create),/migration/);
    await deny(fs.updateDoc(doc(admin,""),{registrationIntegrityVersion:1}));
    await deny(fs.setDoc(doc(admin,"/rosterIntegrity/verified"),{version:1}));
    await deny(fs.deleteDoc(doc(admin,"/teams/A")));
    const before=await migrateIntegrity({project,id:t});assert.deepEqual(before.conflicts,[]);assert.equal(before.counts.teams,3);
    assert.equal((await fs.getDocFromServer(doc(admin,"/rosterIntegrity/verified"))).exists(),false);
    // Change a verified snapshot between inspection and apply; the stale
    // digest refuses to write and does not consume a backup artifact.
    await fs.updateDoc(doc(admin,""),{name:"Rename during preparation"});
    await assert.rejects(migrateIntegrity({project,id:t,apply:true,maintenanceConfirmed:true,expectedDigest:before.digest,backup:join(dir,"stale.json")}),/changed after dry-run/);
    assert.equal((await fs.getDocFromServer(doc(admin,"/rosterIntegrity/verified"))).exists(),false);
    const plan=await migrateIntegrity({project,id:t});assert.deepEqual(plan.conflicts,[]);
    const backup=join(dir,"backup.json");
    const done=await migrateIntegrity({project,id:t,apply:true,maintenanceConfirmed:true,expectedDigest:plan.digest,backup});
    assert.ok(done.alreadyVerified);assert.ok(done.applied.includes("proof"));assert.equal(JSON.parse(await readFile(backup,"utf8")).id,t);
    const replay=await migrateIntegrity({project,id:t,apply:true,maintenanceConfirmed:true,expectedDigest:plan.digest,backup});assert.ok(replay.alreadyVerified);assert.equal(Object.keys(replay.writes).length,0);
    assert.deepEqual((await fs.getDocFromServer(doc(admin,"/matchResults/SF1"))).data(),result);
    assert.deepEqual((await fs.getDocFromServer(doc(admin,"/tournamentMatches/SF1"))).data(),match);
    assert.deepEqual((await fs.getDocFromServer(doc(admin,"/matchManagement/revision"))).data().references,{A:["SF1"],B:["SF1"]});
    await save(ref.db,t,create);await assert.rejects(save(admin.db,t,{action:"delete",teamId:"A"}),/scheduled or completed/);
    await save(admin.db,t,{action:"delete",teamId:"C"});
    // No user, device, result or team identity was recreated by migration.
    const deviceRef=fs.doc(admin.db,"devices",admin.deviceId);const deviceBefore=(await fs.getDocFromServer(deviceRef)).data();
    await f.registration.registerApprovedDevice({db:admin.db,uid:admin.uid,roles:admin.roles,deviceId:admin.deviceId,systemName:"same"});
    const deviceAfter=(await fs.getDocFromServer(deviceRef)).data();
    assert.equal(deviceAfter.deviceId,deviceBefore.deviceId);assert.equal(deviceAfter.userId,deviceBefore.userId);assert.equal(deviceAfter.mode,deviceBefore.mode);
  }finally{await f.close();await unlink(join(dir,"backup.json")).catch(e=>{if(e.code!=="ENOENT")throw e;});await rmdir(dir);}
});

test("10H migration conflicts and forged legacy marker fail closed",async()=>{
  const f=await fixture("10h-conflicts");
  try{
    const admin=await f.account(["admin","referee"],"admin",f.main),ref=await f.account(["referee"],"ref");
    const t=f.prefix+"-legacy",base="tournaments/"+t;
    await seed(base,{...cfg,registrationIntegrityVersion:1});
    await seed(base+"/teams/A",team("A"));await seed(base+"/teams/B",team("A"));
    await f.tournament.setActiveTournament(t);
    const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
    await assert.rejects(save(ref.db,t,{action:"create",input:{teamName:"C",player1:"C One",player2:"C Two",ageGroup:"Open",address:""}}),/migration/);
    await deny(fs.setDoc(fs.doc(admin.db,base,"rosterIntegrity","verified"),{version:1}));
    let plan=await migrateIntegrity({project,id:t});assert.match(plan.conflicts.join(" "),/Duplicate player pair: team IDs A, B/);assert.equal(Object.keys(plan.writes).length,0);
    await seed(base+"/teams/B",team("B"));
    await seed(base+"/teamRegistration/revision",{revision:1,count:99,pairs:[]});
    plan=await migrateIntegrity({project,id:t});assert.match(plan.conflicts.join(" "),/inconsistent/);assert.equal(Object.keys(plan.writes).length,0);
    await seed(base+"/teamRegistration/revision",{revision:1});
    await seed(base+"/matchResults/orphan",{teamAId:"A",teamBId:"B",winnerTeamId:"A",gamesWon:{teamA:2,teamB:0}});
    plan=await migrateIntegrity({project,id:t});assert.match(plan.conflicts.join(" "),/Result orphan/);assert.equal(Object.keys(plan.writes).length,0);
  }finally{await f.close();}
});
