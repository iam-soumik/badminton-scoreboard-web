import { test, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signOut, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, runTransaction, getDocFromServer, setDoc, updateDoc, writeBatch, serverTimestamp, terminate, Timestamp } from "firebase/firestore";
import { retireDevice } from "../src/firebase/deviceRetirement.js";
import { deleteDevice, deleteUser } from "../src/firebase/adminDeletion.js";
import { registerApprovedDevice } from "../src/utils/deviceRegistration.js";
import { manageAccount } from "../src/firebase/userManagement.js";
import { projectLive } from "../src/utils/publicProjections.js";

const endpoint=process.env.FIRESTORE_EMULATOR_HOST, projectId="demo-badminton-security-tests";
if (!/^(127\.0\.0\.1|localhost):18080$/.test(endpoint||"")) throw Error("Isolated emulator required");
const apps=[], dbs=[], prefix="p10e-"+Date.now();
const uid=name=>prefix+"-"+name;
function client(name) {
  const app=initializeApp({projectId},uid(name));apps.push(app);
  const db=getFirestore(app);dbs.push(db);
  connectFirestoreEmulator(db,"127.0.0.1",18080,{mockUserToken:{sub:uid(name),email:uid(name)+"@test.invalid",email_verified:true,firebase:{sign_in_provider:"password"}}});
  return db;
}
const admin=client("admin"), viewer=client("viewer"), ref=client("ref"), other=client("other"), pending=client("pending"), rejected=client("rejected"), secondAdmin=client("admin2"), trackedRef=client("tracked-ref"), formerRef=client("former-ref");
const stamp=Timestamp.fromMillis(Date.now()-600000);
const enc=v=>v===null?{nullValue:null}:v instanceof Timestamp?{timestampValue:v.toDate().toISOString()}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path,value) {
  const r=await fetch("http://"+endpoint+"/v1/projects/"+projectId+"/databases/(default)/documents/"+path,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,enc(v)]))})});
  assert.ok(r.ok,await r.text());
}
const read=(db,path)=>getDocFromServer(doc(db,path));
const account=name=>"appUsers/"+uid(name);
const device=name=>"devices/"+uid(name);
const reg=name=>"userRegistrationRequests/"+uid(name);
const t=uid("t"), live="tournaments/"+t+"/live/current", pub="tournaments/"+t+"/livePublic/current";
const tomb=()=>({deleted:true,deletedBy:uid("admin"),deletedAt:serverTimestamp()});
const denied=p=>assert.rejects(p,e=>e.code==="permission-denied");
const register=(db,name,role,id)=>registerApprovedDevice({db,uid:uid(name),roles:[role],deviceId:uid(id),systemName:"test"});
const accountRecord=roles=>({roles,disabled:false,approvedAt:stamp,refereeRevokedAt:null});
async function setLive(data={}) { const full={tournamentId:t,gameState:null,revision:0,authority:null,audioAssignment:null,...data}; await seed(live,full);await seed(pub,projectLive(full));return full; }
async function deletionBatch(name,db=admin) {
  const old=(await read(admin,account(name))).data();
  const auditId=uid("audit-"+name+"-"+Math.random().toString(36).slice(2));
  const batch=writeBatch(db);
  batch.update(doc(db,account(name)),{...tomb(),disabled:true,updatedAt:serverTimestamp(),updatedBy:uid("admin"),lastAuditId:auditId});
  batch.set(doc(db,"accountManagementAudit",auditId),{uid:uid(name),actorUid:uid("admin"),action:"delete",previousRoles:old.roles,previousDisabled:old.disabled,roles:old.roles,disabled:true,at:serverTimestamp()});
  return batch;
}
after(async()=>{await Promise.all(dbs.map(terminate));await Promise.all(apps.map(deleteApp));});

test("Phase 10E emulator: deletion, tombstones, protected records, authorization and assignment races", {timeout:120000}, async()=>{
  for(const [name,role] of [["admin","admin"],["admin2","admin"],["ref","referee"]]) await seed(account(name),accountRecord([role]));
  for(const name of ["viewer","other","tracked-ref","former-ref"]) {
    await seed(reg(name),{uid:uid(name),email:uid(name)+"@test.invalid",displayName:name,status:"pending",requestedAt:stamp});
    await manageAccount(admin,uid("admin"),uid(name),{action:"approve",roles:[name.endsWith("-ref")?"referee":"viewer"]});
  }
  await seed("tournaments/"+t,{name:"Deletion test"});
  await seed("appConfig/activeTournament",{tournamentId:t});
  await setLive();
  await seed("tournaments/"+t+"/matchResults/history",{matchId:"history",winnerTeamName:"A"});
  await seed("tournaments/"+t+"/resultSummaries/history",{matchId:"history",winnerTeamName:"A"});
  for(const [db,name,role,id] of [[admin,"admin","admin","admin-d"],[admin,"admin","admin","admin-unused"],[secondAdmin,"admin2","admin","admin2-unused"],[trackedRef,"tracked-ref","referee","tracked-d"],[formerRef,"former-ref","referee","former-d"],[viewer,"viewer","viewer","v4"],[viewer,"viewer","viewer","v5"],[viewer,"viewer","viewer","v1"],[viewer,"viewer","viewer","v2"],[viewer,"viewer","viewer","v3"],[ref,"ref","referee","r1"],[ref,"ref","referee","r2"],[other,"other","viewer","o1"]]) await register(db,name,role,id);
  await denied(updateDoc(doc(viewer,device("v1")),tomb()));
  await denied(updateDoc(doc(ref,device("v1")),tomb()));
  await denied(updateDoc(doc(admin,device("admin-d")),tomb()));
  await denied((await deletionBatch("admin")).commit());
  await denied((await deletionBatch("ref")).commit());
  await denied((await deletionBatch("viewer",ref)).commit());

  // Primary and handover protection, including direct attempts.
  const authority={deviceId:uid("r1"),epoch:1,tournamentId:t,assignedAt:stamp};
  await seed(device("r1"),{userId:uid("ref"),deviceId:uid("r1"),permissions:["referee"],mode:"primary",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:1,primaryAssignmentEpoch:1,authorityTournamentId:t,requiresManualPull:true,manualPullConfirmedEpoch:null});
  await setLive({authority});
  await denied(updateDoc(doc(admin,device("r1")),tomb()));
  const model={deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"};
  const originalPrimary=(await read(ref,device("r1"))).data();
  await registerApprovedDevice({db:ref,uid:uid("ref"),roles:["referee"],deviceId:uid("r1"),deviceInfo:model,refreshExisting:()=>false});
  assert.deepEqual((await read(ref,device("r1"))).data(),{...originalPrimary,...model});
  assert.deepEqual((await read(admin,live)).data().authority,authority);
  await registerApprovedDevice({db:viewer,uid:uid("viewer"),roles:["viewer"],deviceId:uid("v4"),deviceInfo:model,refreshExisting:()=>false});
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v4"));
  assert.equal((await read(admin,device("v4"))).data().deleted,true);
  await denied(updateDoc(doc(viewer,device("v4")),{deviceModel:"Pixel 9",deviceModelName:"Google Pixel 9"}));
  await denied((await deletionBatch("ref")).commit());
  await setLive({gameState:{matchStatus:"paused"}});
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v5"));
  assert.equal((await read(admin,device("v5"))).data().deleted,true);
  // Former primary's authority history protects unresolved offline journals.
  await seed(device("r1"),{userId:uid("ref"),deviceId:uid("r1"),permissions:["referee"],mode:"standby",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:1,authorityReleasedAt:stamp});
  await setLive();
  await denied(updateDoc(doc(admin,device("r1")),tomb()));
  await assert.rejects(deleteDevice(admin,uid("admin"),uid("admin-d"),uid("r1")),/Recovery safety/);

  // Owner retirement uses local verification; a different Admin cannot
  // attest on behalf of an inaccessible device.
  const original=(db,name,id,verifyLocal=async()=>true)=>retireDevice(db,{uid:uid(name),deviceId:uid(id),verifyLocal});
  await assert.rejects(original(ref,"ref","r1",async()=>false),/Local recovery/);
  await denied(updateDoc(doc(admin,device("r1")),{retired:true,retiredAt:serverTimestamp(),retiredBy:uid("ref"),retiredEpoch:1}));
  await setLive({gameState:{matchStatus:"live"}});
  await assert.rejects(original(ref,"ref","r1"),/successor Primary/);
  await denied(updateDoc(doc(ref,device("r1")),{retired:true,retiredAt:serverTimestamp(),retiredBy:uid("ref"),retiredEpoch:1}));
  // A successor with mandatory Pull outstanding is not a completed handover.
  await seed(device("successor"),{userId:uid("ref"),deviceId:uid("successor"),permissions:["referee"],mode:"primary",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:2,primaryAssignmentEpoch:2,authorityTournamentId:t,requiresManualPull:true,manualPullConfirmedEpoch:null});
  const successor={...authority,deviceId:uid("successor"),epoch:2};
  await setLive({authority:successor,gameState:{matchStatus:"live"}});
  await denied(original(ref,"ref","r1"));
  await seed(device("successor"),{userId:uid("ref"),deviceId:uid("successor"),permissions:["referee"],mode:"primary",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:2,primaryAssignmentEpoch:2,authorityTournamentId:t,requiresManualPull:false,manualPullConfirmedEpoch:2,lastPulledAuthorityEpoch:2});
  await original(ref,"ref","r1");
  await seed(device("successor"),{userId:uid("ref"),deviceId:uid("successor"),permissions:["referee"],mode:"standby",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:2,authorityReleasedAt:stamp});
  await setLive();
  await denied(updateDoc(doc(ref,device("r1")),{retired:false}));
  await denied(updateDoc(doc(ref,device("r1")),{lastHeartbeat:serverTimestamp()}));
  await denied(updateDoc(doc(ref,device("r1")),model));
  // Keep r1 retired for the rest of this test. Use a new legacy Referee
  // registration for later independent authority scenarios.
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("r1"));
  await register(ref,"ref","referee","r3");
  // Admin ownership itself is not protection. Same-UID records need owner retirement.
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("admin2-unused"));
  await assert.rejects(deleteDevice(admin,uid("admin"),uid("admin-d"),uid("admin-unused")),/session protection/);
  await original(admin,"admin","admin-unused");
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("admin-unused"));
  await denied(updateDoc(doc(admin,device("admin-d")),tomb()));
  // Counter cannot be forged independently of an actual device closure.
  await denied(updateDoc(doc(trackedRef,account("tracked-ref")),{deviceRegistry:{open:0,deviceId:uid("tracked-d"),changedAt:serverTimestamp()}}));
  await denied(setDoc(doc(trackedRef,device("untracked")),{userId:uid("tracked-ref"),deviceId:uid("untracked"),permissions:["referee"],mode:"standby",createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp(),systemName:"test",nickName:""}));
  await assert.rejects(deleteUser(admin,uid("admin"),uid("tracked-ref")),/open/);
  await original(trackedRef,"tracked-ref","tracked-d");
  assert.equal((await read(admin,account("tracked-ref"))).data().deviceRegistry.open,0);
  await deleteUser(admin,uid("admin"),uid("tracked-ref"));
  await denied(read(trackedRef,pub));
  await assert.rejects(register(trackedRef,"tracked-ref","referee","tracked-new"));
  await manageAccount(admin,uid("admin"),uid("former-ref"),{action:"update",roles:["viewer"],disabled:false});
  await assert.rejects(deleteUser(admin,uid("admin"),uid("former-ref")),/open/);
  await original(formerRef,"former-ref","former-d");
  await deleteUser(admin,uid("admin"),uid("former-ref"));
  await denied(read(formerRef,pub));
  await updateDoc(doc(admin,device("v1")),{mode:"projector"});
  const assignment={deviceId:uid("v1"),mode:"projector",tournamentId:t,authorityEpoch:null,scope:"test",revision:1,updatedBy:uid("admin-d"),updatedAt:stamp};
  await setLive({audioAssignment:assignment});
  const audioBefore=(await read(viewer,device("v1"))).data();
  await registerApprovedDevice({db:viewer,uid:uid("viewer"),roles:["viewer"],deviceId:uid("v1"),deviceInfo:model,refreshExisting:()=>false});
  assert.deepEqual((await read(viewer,device("v1"))).data(),{...audioBefore,...model});
  assert.deepEqual((await read(admin,live)).data().audioAssignment,assignment);
  await denied(updateDoc(doc(admin,device("v1")),tomb()));
  await denied((await deletionBatch("viewer")).commit());
  await assert.rejects(deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v1")),/audio assignment/);

  // Either order of concurrent deletion and assignment must exclude a
  // committed assignment to a deleted registration. Both contend via rules.
  await setLive();
  async function assign(id) {
    return runTransaction(admin,async tx=>{
      const s=await tx.get(doc(admin,live));
      await tx.get(doc(admin,device(id)));
      const audioAssignment={...assignment,deviceId:uid(id),revision:(s.data().audioAssignment?.revision||0)+1,updatedAt:serverTimestamp()};
      tx.update(doc(admin,live),{audioAssignment});
      tx.set(doc(admin,pub),projectLive({...s.data(),audioAssignment}));
    },{maxAttempts:3});
  }
  const race=await Promise.allSettled([deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v1")),assign("v1")]);
  assert.ok(race.some(r=>r.status==="fulfilled"));
  const current=(await read(admin,device("v1"))).data(), currentLive=(await read(admin,live)).data();
  assert.ok(!(current.deleted && currentLive.audioAssignment?.deviceId===uid("v1")));
  await setLive();
  if(!current.deleted) await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v1"));
  assert.equal((await read(admin,device("v1"))).data().deleted,true);
  await denied(assign("v1"));
  await denied(updateDoc(doc(admin,device("v1")),{mode:"primary"}));
  await denied(updateDoc(doc(admin,device("v1")),{deleted:false}));
  await denied(updateDoc(doc(viewer,device("v1")),{lastHeartbeat:serverTimestamp()}));
  await assert.rejects(register(viewer,"viewer","viewer","v1"),/deleted/);
  const promote=()=>runTransaction(admin,async tx=>{
    const l=await tx.get(doc(admin,live));await tx.get(doc(admin,device("r2")));
    const authority={deviceId:uid("r2"),epoch:2,tournamentId:t,assignedAt:serverTimestamp()};
    tx.update(doc(admin,device("r2")),{mode:"primary",authorityEpoch:2,primaryAssignmentEpoch:2,authorityTournamentId:t,requiresManualPull:true,manualPullConfirmedEpoch:null,authorityClaimedAt:serverTimestamp()});
    tx.update(doc(admin,live),{authority});tx.set(doc(admin,pub),projectLive({...l.data(),authority}));
  },{maxAttempts:3});
  const primaryRace=await Promise.allSettled([deleteDevice(admin,uid("admin"),uid("admin-d"),uid("r2")),promote()]);
  assert.ok(primaryRace.some(r=>r.status==="fulfilled"));
  const r2=(await read(admin,device("r2"))).data();
  assert.ok(!(r2.deleted && (await read(admin,live)).data().authority?.deviceId===uid("r2")));
  if(r2.deleted) await denied(promote());
  else await assert.rejects(deleteDevice(admin,uid("admin"),uid("admin-d"),uid("r2")));
  await setLive();

  await updateDoc(doc(admin,device("o1")),{mode:"projector"});
  const sameBatch=await deletionBatch("other");
  const full=(await read(admin,live)).data();
  const audioAssignment={...assignment,deviceId:uid("o1"),updatedAt:serverTimestamp()};
  sameBatch.update(doc(admin,live),{audioAssignment});
  sameBatch.set(doc(admin,pub),projectLive({...full,audioAssignment}));
  await denied(sameBatch.commit());
  assert.equal((await read(admin,account("other"))).data().deleted,undefined);

  // Other confirmed idle Primary and unrelated audio owner must remain intact.
  // Exercise maximum real safety-read path, not just an empty tournament.
  await seed(device("r3"),{userId:uid("ref"),deviceId:uid("r3"),permissions:["referee"],mode:"primary",createdAt:stamp,lastHeartbeat:stamp,authorityEpoch:1,primaryAssignmentEpoch:1,authorityTournamentId:t,requiresManualPull:false,manualPullConfirmedEpoch:1,lastPulledAuthorityEpoch:1});
  await setLive({authority:{...authority,deviceId:uid("r3")},audioAssignment:{...assignment,deviceId:uid("o1")}});
  await deleteDevice(admin,uid("admin"),uid("admin-d"),uid("v3"));
  assert.equal((await read(admin,device("v3"))).data().deleted,true);
  // User tombstone revokes every device without a per-device write, including
  // newly registered records, and cannot be reversed by account management.
  const oldHistory=(await read(admin,"tournaments/"+t+"/matchResults/history")).data();
  const devices=await Promise.all(["v1","v2","v3"].map(async id=>({...(await read(admin,device(id))).data(),id:uid(id)})));
  await deleteUser(admin,uid("admin"),uid("viewer"),devices);
  const deleted=(await read(viewer,account("viewer"))).data();
  assert.equal(deleted.deleted,true);assert.equal(deleted.disabled,true);
  assert.equal((await read(admin,device("v2"))).data().userId,uid("viewer"));
  await denied(read(viewer,"tournaments/"+t));await denied(read(viewer,pub));
  await denied(read(viewer,"tournaments/"+t+"/resultSummaries/history"));
  await assert.rejects(register(viewer,"viewer","viewer","v2"));
  await assert.rejects(register(viewer,"viewer","viewer","new-id"));
  await denied(updateDoc(doc(admin,device("v2")),{mode:"projector"}));
  await assert.rejects(manageAccount(admin,uid("admin"),uid("viewer"),{action:"update",roles:["viewer"],disabled:false}),/Deleted/);
  assert.deepEqual((await read(admin,"tournaments/"+t+"/matchResults/history")).data(),oldHistory);
  assert.equal((await read(admin,live)).data().authority.deviceId,uid("r3"));
  assert.equal((await read(admin,live)).data().audioAssignment.deviceId,uid("o1"));
  await setLive();

  for(const [name,db,status] of [["pending",pending,"pending"],["rejected",rejected,"rejected"]]) {
    await seed(reg(name),{uid:uid(name),email:uid(name)+"@test.invalid",displayName:name,status,requestedAt:stamp});
    await deleteUser(admin,uid("admin"),uid(name));
    assert.equal((await read(db,reg(name))).data().status,"deleted");
    await denied(updateDoc(doc(db,reg(name)),{status:"pending"}));
    await assert.rejects(manageAccount(admin,uid("admin"),uid(name),{action:"approve",roles:["viewer"]}),/Deleted/);
    await denied(setDoc(doc(db,reg(name)),{uid:uid(name),email:uid(name)+"@test.invalid",displayName:name,status:"pending",requestedAt:serverTimestamp()}));
  }
});

test("deleted real Auth login remains an Auth identity but cannot regain application access", {timeout:60000}, async()=>{
  if (!/^(127\.0\.0\.1|localhost):19099$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST||"")) throw Error("Local Auth emulator required");
  const app=initializeApp({projectId,apiKey:"demo-test-only"},uid("real-auth")); apps.push(app);
  const auth=getAuth(app); connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});
  const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080);
  const email=uid("real-auth")+"@test.invalid", password="test-only-password";
  const user=(await createUserWithEmailAndPassword(auth,email,password)).user;
  await seed("userRegistrationRequests/"+user.uid,{uid:user.uid,email,displayName:"Real Auth Viewer",status:"pending",requestedAt:stamp});
  await manageAccount(admin,uid("admin"),user.uid,{action:"approve",roles:["viewer"]});
  await registerApprovedDevice({db,uid:user.uid,roles:["viewer"],deviceId:uid("auth-d"),systemName:"test"});
  await deleteUser(admin,uid("admin"),user.uid);
  await signOut(auth);
  const login=await signInWithEmailAndPassword(auth,email,password);
  assert.equal(login.user.uid,user.uid);
  assert.equal((await read(db,"appUsers/"+user.uid)).data().deleted,true);
  await denied(read(db,"tournaments/"+t)); await denied(read(db,pub));
  await assert.rejects(registerApprovedDevice({db,uid:user.uid,roles:["viewer"],deviceId:uid("auth-new"),systemName:"test"}));
});
