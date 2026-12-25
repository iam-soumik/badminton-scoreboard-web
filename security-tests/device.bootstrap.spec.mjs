import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { requestPasswordReset } from "../src/utils/passwordReset.js";
import { sendPasswordResetEmail, confirmPasswordReset, getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, collection, onSnapshot, setDoc, updateDoc, writeBatch, serverTimestamp, terminate, disableNetwork, enableNetwork } from "firebase/firestore";
import { bindDeviceToUser } from "../src/utils/device.js";
import { registerApprovedDevice, startDeviceBootstrap } from "../src/utils/deviceRegistration.js";
import { resolveRoles, permissionsFor, canOpenScreen } from "../src/utils/rolePolicy.js";
import { writeMatchState } from "../src/firebase/liveStateWriter.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { stateToken, inspectRecovery, recoveryKey, matchIdentity, RECOVERY_SCHEMA } from "../src/utils/durableRecovery.js";
const projectId="demo-badminton-security-tests";
if (!/^(127\.0\.0\.1|localhost):18080$/.test(process.env.FIRESTORE_EMULATOR_HOST || "") || !/^(127\.0\.0\.1|localhost):19099$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || "")) throw Error("Isolated Auth and Firestore emulators required");
const apps=[], dbs=[];
const password="local-emulator-password";
async function account(role, label=role) {
  const app=initializeApp({projectId,apiKey:"demo-test-only"},"bootstrap-"+apps.length);apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});
  const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080);
  const email=label+"@bootstrap.test";
  const {user}=await createUserWithEmailAndPassword(auth,email,password);
  if(role!=="unapproved") {
    const result=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/appUsers/${user.uid}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:{roles:{arrayValue:{values:[{stringValue:role}]}},disabled:{booleanValue:false}}})});
    assert.ok(result.ok,await result.text());
  }
  await signOut(auth);await signInWithEmailAndPassword(auth,email,password);
  // The same server-confirmed role resolution and bootstrap coordinator used by App.
  const approved=await getDocFromServer(doc(db,"appUsers",user.uid));
  return {auth,db,uid:user.uid,roles:resolveRoles(approved.data()),deviceId:"bootstrap-"+label};
}
const params=a=>({...a,systemName:"Emulator Browser",isCurrent:()=>a.auth.currentUser?.uid===a.uid});
function boot(a) {
  return new Promise((resolve,reject)=>{
    const states=[];let stop;
    stop=startDeviceBootstrap({uid:a.uid,deviceId:a.deviceId,
      register:(active,onRegistering)=>registerApprovedDevice({...params(a),isCurrent:()=>active()&&a.auth.currentUser?.uid===a.uid,onRegistering}),
      subscribe:(next,error)=>onSnapshot(doc(a.db,"devices",a.deviceId),{includeMetadataChanges:true},next,error),
      onState:state=>{states.push(state.status);if(state.status==="ready"){stop();resolve({state,states});}else if(state.message){stop();reject(Error(state.status+": "+state.message));}},timeoutMs:15000});
  });
}
after(async()=>{await Promise.all(dbs.map(terminate));await Promise.all(apps.map(deleteApp));});
let admin,ref,viewer;
test("actual password login: first approved Admin registers from empty database and can access Admin menu",async()=>{
  admin=await account("admin");assert.deepEqual(admin.roles,["admin"]);
  assert.equal((await getDocsFromServer(collection(admin.db,"devices"))).size,0);
  assert.equal((await getDocFromServer(doc(admin.db,"appConfig","activeTournament"))).exists(),false);
  const missing=await getDocFromServer(doc(admin.db,"devices",admin.deviceId));assert.equal(missing.exists(),false);
  const {state,states}=await boot(admin);assert.deepEqual(states,["initializing","registering","ready"]);
  assert.equal(state.device.mode,"standby");assert.equal(state.device.userId,admin.uid);assert.equal(state.device._serverVerified,true);
  assert.ok(canOpenScreen("admin",permissionsFor(admin.roles)));assert.equal((await getDocsFromServer(collection(admin.db,"devices"))).size,1);
});
test("approved Referee and Viewer bootstrap without tournament or Primary; existing owned refresh preserves mode",async()=>{
  ref=await account("referee");viewer=await account("viewer");
  for(const a of [ref,viewer]){
    const first=await boot(a);assert.equal(first.state.device.mode,"standby");
    const again=await boot(a);assert.deepEqual(again.states,["initializing","ready"]);assert.deepEqual(again.state.device.createdAt,first.state.device.createdAt);
  }
  await updateDoc(doc(admin.db,"devices",viewer.deviceId),{mode:"projector"});
  const before=(await boot(viewer)).state.device;assert.equal(before.mode,"projector");
  await registerApprovedDevice({...params(viewer),refreshExisting:()=>false});
  assert.deepEqual((await getDocFromServer(doc(viewer.db,"devices",viewer.deviceId))).data().lastHeartbeat,before.lastHeartbeat);
});
test("model metadata registration, one-time enrichment, no redundant write and authority-independent owner updates",async()=>{
  const meta={deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"};
  const mobile={...ref,deviceId:"bootstrap-model-mobile"};
  await registerApprovedDevice({...params(mobile),systemName:undefined,deviceInfo:Promise.resolve({platform:"Android",browser:"Chrome",deviceType:"Mobile",...meta})});
  const mobileRecord=(await getDocFromServer(doc(mobile.db,"devices",mobile.deviceId))).data();
  assert.equal(mobileRecord.deviceModel,meta.deviceModel);
  assert.equal(mobileRecord.deviceModelName,meta.deviceModelName);
  assert.equal(mobileRecord.systemName,"Android · Chrome · Mobile");
  const d=doc(viewer.db,"devices",viewer.deviceId);
  await updateDoc(doc(admin.db,"devices",viewer.deviceId),{nickName:"Hall Display"});
  const before=(await getDocFromServer(d)).data();
  await registerApprovedDevice({...params(viewer),deviceInfo:Promise.resolve(meta),refreshExisting:()=>false});
  const enriched=(await getDocFromServer(d)).data();
  assert.deepEqual(enriched,{...before,...meta});
  // Emulator REST updateTime is server-generated; identical and failed
  // detection initialization must leave the document entirely unchanged.
  const updateTime=async()=>{
    const result=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/devices/${viewer.deviceId}`,{headers:{Authorization:"Bearer owner"}});
    assert.ok(result.ok);return (await result.json()).updateTime;
  };
  const enrichedTime=await updateTime();
  for(const info of [()=>meta,()=>({}),()=>Promise.reject(Error("detection unavailable"))]){
    await registerApprovedDevice({...params(viewer),deviceInfo:info(),refreshExisting:()=>false});
    assert.equal(await updateTime(),enrichedTime);
    assert.deepEqual((await getDocFromServer(d)).data(),enriched);
  }
  await registerApprovedDevice({...params(viewer),deviceInfo:{deviceModel:"Pixel 9 Pro"},refreshExisting:()=>true});
  const refreshed=(await getDocFromServer(d)).data();
  assert.equal(refreshed.deviceModelName,"Google Pixel 9 Pro");
  assert.equal(refreshed.mode,"projector");
  assert.equal(refreshed.nickName,"Hall Display");
  assert.deepEqual(refreshed.createdAt,before.createdAt);
});
test("model metadata rules deny foreign, malformed and protected-field updates",async()=>{
  const meta={deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"};
  const target=doc(viewer.db,"devices",viewer.deviceId);
  for(const other of [ref,admin]) await assert.rejects(updateDoc(doc(other.db,"devices",viewer.deviceId),meta),{code:"permission-denied"});
  const before=(await getDocFromServer(target)).data();
  for(const invalid of [{deviceModel:12},{deviceModel:""},{deviceModel:"x".repeat(81)},{deviceModelName:"x".repeat(97)},{deviceModelName:[]},{deviceModel:"bad\nmodel"},{...meta,mode:"primary"},{...meta,authorityEpoch:99},{...meta,permissions:["admin"]},{...meta,userId:ref.uid},{...meta,nickName:"forged"},{...meta,retired:true},{...meta,deleted:true}]) {
    await assert.rejects(updateDoc(target,invalid),{code:"permission-denied"});
  }
  assert.deepEqual((await getDocFromServer(target)).data(),before);
  const malformed=doc(viewer.db,"devices","malformed-model");
  const create={deviceId:"malformed-model",userId:viewer.uid,permissions:["viewer"],mode:"standby",systemName:"test",nickName:"",createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp()};
  for(const invalid of [{deviceModel:"SM-S911B"},{deviceModel:42,deviceModelName:"Samsung"},{...meta,deviceModelName:""}]) await assert.rejects(setDoc(malformed,{...create,...invalid}),{code:"permission-denied"});
  assert.equal((await getDocFromServer(malformed)).exists(),false);
  const unapproved=await account("unapproved","model-unapproved");
  await assert.rejects(updateDoc(doc(unapproved.db,"devices",viewer.deviceId),meta),{code:"permission-denied"});
  const inactive=await account("viewer","model-disabled");
  await registerApprovedDevice(params(inactive));
  const response=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/appUsers/${inactive.uid}?updateMask.fieldPaths=disabled`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:{disabled:{booleanValue:true}}})});
  assert.ok(response.ok,await response.text());
  await assert.rejects(updateDoc(doc(inactive.db,"devices",inactive.deviceId),meta),{code:"permission-denied"});
});
test("foreign identities, self-promotion and unapproved users are denied by actual rules",async()=>{
  await assert.rejects(registerApprovedDevice({...params(ref),deviceId:admin.deviceId}),{code:"permission-denied"});
  await assert.rejects(registerApprovedDevice({...params(admin),deviceId:ref.deviceId}),{code:"device-ownership-mismatch"});
  await assert.rejects(updateDoc(doc(ref.db,"devices",ref.deviceId),{mode:"primary"}),{code:"permission-denied"});
  await assert.rejects(setDoc(doc(viewer.db,"devices","forged"),{deviceId:"forged",userId:ref.uid,permissions:["viewer"],mode:"standby",systemName:"forged",nickName:"",createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp()}),{code:"permission-denied"});
  const outsider=await account("unapproved");assert.deepEqual(outsider.roles,[]);
  await assert.rejects(registerApprovedDevice(params(outsider)),{code:"permission-denied"});
  await assert.rejects(setDoc(doc(outsider.db,"devices","unauthorized"),{deviceId:"unauthorized",userId:outsider.uid,permissions:["viewer"],mode:"standby",systemName:"forged",nickName:"",createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp()}),{code:"permission-denied"});
});
test("concurrent registration transaction is idempotent and preserves ownership",async()=>{
  const a={...ref,deviceId:"concurrent-ref"};await Promise.all([registerApprovedDevice(params(a)),registerApprovedDevice(params(a))]);
  const {state,states}=await boot(a);assert.deepEqual(states,["initializing","ready"]);assert.equal(state.device.userId,a.uid);assert.equal(state.device.mode,"standby");
});
test("actual authenticated live writer: first publication, acknowledgement, offline emergency handover and recovered scoring",async()=>{
  const t="bootstrap-tournament", base=`tournaments/${t}`, live=`${base}/live/current`, pub=`${base}/livePublic/current`;
  const create=writeBatch(admin.db);create.set(doc(admin.db,base),{name:"Bootstrap Tournament",firstRound:"QF",teamCount:8,gameFormat:15,registrationIntegrityVersion:1});create.set(doc(admin.db,`${base}/rosterIntegrity/verified`),{version:1});await create.commit();
  await setDoc(doc(admin.db,"appConfig/activeTournament"),{tournamentId:t,updatedAt:serverTimestamp()});
  for (const id of ["A","B"]) await saveRegisteredTeam(admin.db,t,{action:"create",teamId:id,input:{teamName:id,player1:id+"1",player2:id+"2",ageGroup:"Open",address:""}});
  const schedule=writeBatch(ref.db);
  schedule.set(doc(ref.db,`${base}/tournamentMatches/QF1`),{round:"QF",label:"QF1",teamAId:"A",teamBId:"B",gameFormat:15,createdAt:serverTimestamp()});
  schedule.set(doc(ref.db,`${base}/matchManagement/revision`),{revision:1,matchId:"QF1",action:"create",references:{A:["QF1"],B:["QF1"]}});
  await schedule.commit();
  const assign=async(id,epoch,oldId)=>{
    const previous=(await getDocFromServer(doc(admin.db,live))).data();
    const authority={deviceId:id,epoch,tournamentId:t,assignedAt:serverTimestamp()};
    const batch=writeBatch(admin.db);
    if(oldId)batch.update(doc(admin.db,"devices",oldId),{mode:"standby",manualPullConfirmedEpoch:null,authorityReleasedAt:serverTimestamp(),authorityRevokedAt:serverTimestamp()});
    batch.update(doc(admin.db,"devices",id),{mode:"primary",authorityEpoch:epoch,primaryAssignmentEpoch:epoch,authorityTournamentId:t,requiresManualPull:true,manualPullConfirmedEpoch:null,authorityClaimedAt:serverTimestamp()});
    batch.set(doc(admin.db,live),{...previous,tournamentId:t,authority});
    batch.set(doc(admin.db,pub),projectLive({...previous,tournamentId:t,authority}));
    await batch.commit();
  };
  const confirm=(account,epoch)=>updateDoc(doc(account.db,"devices",account.deviceId),{requiresManualPull:false,manualPullConfirmedEpoch:epoch,lastPulledAuthorityEpoch:epoch,manualPullConfirmedAt:serverTimestamp(),authorityTournamentId:t});
  await assign(ref.deviceId,1);
  const engine=createScoringEngine();
  engine.loadPrematchData({matchId:"QF1",tournamentMatchId:"QF1",matchLabel:"QF1",round:"QF",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["A1","A2"]},teamB:{name:"B",players:["B1","B2"]}});
  const publish=(game,id,epoch,baseline)=>writeMatchState(ref,game,id,t,epoch,{allowed:[baseline],recovered:false});
  let game=engine.getState();
  assert.equal((await publish(game,ref.deviceId,1,stateToken(null))).reason,"manual-pull-required");
  await confirm(ref,1);
  assert.equal((await publish(game,ref.deviceId,1,stateToken(null))).written,true);
  let baseline=stateToken(game);
  engine.startMatch();game=engine.getState();
  assert.equal((await publish(game,ref.deviceId,1,baseline)).written,true);
  baseline=stateToken(game);engine.addPoint("left");game=engine.getState();
  assert.equal((await publish(game,ref.deviceId,1,baseline)).written,true);
  const saved=(await getDocFromServer(doc(ref.db,live))).data().gameState;
  assert.equal(saved.syncAuthorityEpoch,1);assert.equal(game.syncAuthorityEpoch,undefined);
  assert.equal(stateToken(saved),stateToken(game));
  const projected=(await getDocFromServer(doc(viewer.db,pub))).data().gameState;
  assert.deepEqual(projected.score,game.score);assert.equal(projected.rallyHistory,undefined);assert.equal(projected.syncAuthorityEpoch,undefined);
  assert.equal((await publish(game,ref.deviceId,1,baseline)).written,true);
  const standby=await account("referee","standby");
  await boot(standby);
  const scope={projectId,userId:ref.uid,deviceId:ref.deviceId,tournamentId:t};
  await disableNetwork(ref.db);
  engine.addPoint("left");
  const unsynced=engine.getState();
  const record={schema:RECOVERY_SCHEMA,key:recoveryKey(scope),scope,epoch:1,game:unsynced,identity:matchIdentity(unsynced),baseline:stateToken(saved),pendingLive:true};
  try {
    // The Node SDK's direct transaction RPC can bypass disableNetwork(); use
    // the server-read API to prove the client is offline and leave the rally
    // in the local recovery record (browser transport failure is tested in UI).
    await assert.rejects(getDocFromServer(doc(ref.db,live)),{code:"unavailable"});
    assert.equal(stateToken((await getDocFromServer(doc(admin.db,live))).data().gameState),stateToken(saved));
    await assign(standby.deviceId,2,ref.deviceId);
  } finally { await enableNetwork(ref.db); }
  const afterHandover=(await getDocFromServer(doc(ref.db,live))).data();
  const formerDevice=(await getDocFromServer(doc(ref.db,"devices",ref.deviceId))).data();
  assert.equal(stateToken(afterHandover.gameState),stateToken(saved));
  assert.equal(formerDevice.mode,"standby");
  assert.equal(inspectRecovery(record,{remote:afterHandover.gameState,authority:afterHandover.authority,device:formerDevice,scope,verified:true,pullConfirmed:false}),"authority-conflict");
  assert.equal(record.game.rallyHistory.length,2);
  assert.equal((await publish(unsynced,ref.deviceId,1,stateToken(saved))).reason,"device-not-primary");
  const restored=createScoringEngine();restored.setFullState(saved);restored.addPoint("left");game=restored.getState();
  const standbyPublish=epoch=>writeMatchState(standby,game,standby.deviceId,t,epoch,{allowed:[stateToken(saved)],recovered:true});
  assert.equal((await standbyPublish(2)).reason,"manual-pull-required");
  await confirm(standby,2);
  assert.equal((await standbyPublish(1)).reason,"obsolete-authority-epoch");
  assert.equal((await standbyPublish(2)).written,true);
  const next=(await getDocFromServer(doc(standby.db,live))).data().gameState;
  assert.equal(next.syncAuthorityEpoch,2);assert.equal(next.rallyHistory.length,2);assert.equal(next.gameInitialStates.length,1);
  assert.equal(stateToken(next),stateToken(game));
});


test("10J two independent authenticated SDK clients converge on one tracked browser registration; reuse is write-free and tombstone remains closed", async()=>{
  const a=await account("referee","phase10j-shared-browser");
  const accountRef=doc(a.db,"appUsers",a.uid);
  const seeded=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/appUsers/${a.uid}?updateMask.fieldPaths=deviceRegistry`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:{deviceRegistry:{mapValue:{fields:{open:{integerValue:"0"}}}}}})});
  assert.ok(seeded.ok,await seeded.text());
  const app2=initializeApp({projectId,apiKey:"demo-test-only"},"phase10j-tab2");apps.push(app2);
  const auth2=getAuth(app2);connectAuthEmulator(auth2,"http://127.0.0.1:19099",{disableWarnings:true});
  const db2=getFirestore(app2);dbs.push(db2);connectFirestoreEmulator(db2,"127.0.0.1",18080);
  assert.equal((await signInWithEmailAndPassword(auth2,"phase10j-shared-browser@bootstrap.test",password)).user.uid,a.uid);
  const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const tab2=await import("../src/utils/device.js?phase10j-tab2");
  const [id,id2]=await Promise.all([bindDeviceToUser(a.uid,storage,()=>"phase10j-first",projectId),tab2.bindDeviceToUser(a.uid,storage,()=>"phase10j-second",projectId)]);
  assert.equal(id,id2);assert.equal(values.size,1);
  const b={...a,auth:auth2,db:db2,deviceId:id2};a.deviceId=id;
  const initial=(await getDocsFromServer(collection(admin.db,"devices"))).size;
  const registrations=await Promise.allSettled([registerApprovedDevice(params(a)),registerApprovedDevice({...params(b),refreshExisting:()=>false,allowMetadataRefresh:()=>false})]);
  assert.equal((await getDocsFromServer(collection(admin.db,"devices"))).size,initial+1,JSON.stringify(registrations));
  assert.equal((await getDocFromServer(accountRef)).data().deviceRegistry.open,1);
  assert.deepEqual(registrations.map(r=>r.status),["fulfilled","fulfilled"],registrations.map(r=>r.reason?.message||"ok").join("; "));
  assert.equal((await getDocsFromServer(collection(admin.db,"devices"))).size,initial+1);
  const tracked=(await getDocFromServer(accountRef)).data().deviceRegistry;assert.equal(tracked.open,1);assert.equal(tracked.deviceId,id);
  await updateDoc(doc(admin.db,"devices",id),{mode:"projector",nickName:"Shared display"});
  const registered=(await getDocFromServer(doc(a.db,"devices",id))).data();
  const updatedAt=async()=>{const res=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/devices/${id}`,{headers:{Authorization:"Bearer owner"}});assert.ok(res.ok);return (await res.json()).updateTime;};
  const before=await updatedAt();
  await registerApprovedDevice({...params(b),refreshExisting:()=>false,allowMetadataRefresh:()=>false,deviceInfo:{deviceModel:"Pixel 9"}});
  assert.equal(await updatedAt(),before);assert.deepEqual((await getDocFromServer(doc(a.db,"devices",id))).data(),registered);
  assert.deepEqual((await getDocFromServer(accountRef)).data().deviceRegistry,tracked);
  await signOut(auth2);await signInWithEmailAndPassword(auth2,"phase10j-shared-browser@bootstrap.test",password);
  assert.equal(await tab2.bindDeviceToUser(a.uid,storage,()=>assert.fail("new identity"),projectId),id);
  await updateDoc(doc(admin.db,"devices",id),{mode:"standby"});
  // Use the existing owner retirement workflow, not raw deletes. The original
  // fixture has a live match; this unrelated device has never been Primary.
  const {retireDevice}=await import("../src/firebase/deviceRetirement.js");
  await retireDevice(a.db,{uid:a.uid,deviceId:id,verifyLocal:async()=>true});
  assert.equal((await getDocFromServer(accountRef)).data().deviceRegistry.open,0);
  await assert.rejects(registerApprovedDevice(params(b)),error=>["device-retired","permission-denied"].includes(error.code));
  assert.equal(await tab2.bindDeviceToUser(a.uid,storage,()=>assert.fail("revoked replacement"),projectId),id);
  assert.equal((await getDocFromServer(accountRef)).data().deviceRegistry.open,0);
});

test("10N-B1 emulator password change preserves UID, application approval and device registration", async () => {
  const a = await account("viewer", "reset-owner");
  await boot(a);
  const email = a.auth.currentUser.email;
  const records = () => Promise.all([["appUsers", a.uid], ["devices", a.deviceId]].map(async ([kind, id]) =>
    (await getDocFromServer(doc(a.db, kind, id))).data()));
  const before = await records();
  const result = await requestPasswordReset(a.auth, email, sendPasswordResetEmail);
  assert.equal(result.severity, "success");
  // Inspect only the isolated emulator inbox in memory. Never log links or codes.
  const inbox = await fetch("http://127.0.0.1:19099/emulator/v1/projects/" + projectId + "/oobCodes");
  assert.ok(inbox.ok);
  const entry = (await inbox.json()).oobCodes.find(item => item.email === email && item.requestType === "PASSWORD_RESET");
  assert.ok(entry?.oobCode);
  await signOut(a.auth);
  const next = password + "-updated";
  await confirmPasswordReset(a.auth, entry.oobCode, next);
  await assert.rejects(signInWithEmailAndPassword(a.auth, email, password));
  await signInWithEmailAndPassword(a.auth, email, next);
  assert.equal(a.auth.currentUser.uid, a.uid);
  assert.deepEqual(await records(), before);
});
