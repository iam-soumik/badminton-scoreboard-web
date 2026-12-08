import { test, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, collection, onSnapshot, setDoc, updateDoc, serverTimestamp, terminate } from "firebase/firestore";
import { registerApprovedDevice, startDeviceBootstrap } from "../src/utils/deviceRegistration.js";
import { resolveRoles, permissionsFor, canOpenScreen } from "../src/utils/rolePolicy.js";
const projectId="demo-badminton-security-tests";
if (!/^(127\.0\.0\.1|localhost):18080$/.test(process.env.FIRESTORE_EMULATOR_HOST || "") || !/^(127\.0\.0\.1|localhost):19099$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || "")) throw Error("Isolated Auth and Firestore emulators required");
const apps=[], dbs=[];
const password="local-emulator-password";
async function account(role) {
  const app=initializeApp({projectId,apiKey:"demo-test-only"},"bootstrap-"+apps.length);apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});
  const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080);
  const email=role+"@bootstrap.test";
  const {user}=await createUserWithEmailAndPassword(auth,email,password);
  if(role!=="unapproved") {
    const result=await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/appUsers/${user.uid}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:{roles:{arrayValue:{values:[{stringValue:role}]}},disabled:{booleanValue:false}}})});
    assert.ok(result.ok,await result.text());
  }
  await signOut(auth);await signInWithEmailAndPassword(auth,email,password);
  // The same server-confirmed role resolution and bootstrap coordinator used by App.
  const approved=await getDocFromServer(doc(db,"appUsers",user.uid));
  return {auth,db,uid:user.uid,roles:resolveRoles(approved.data()),deviceId:"bootstrap-"+role};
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
