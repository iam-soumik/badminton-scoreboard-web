import assert from "node:assert/strict";
import { createServer } from "vite";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, terminate } from "firebase/firestore";
import * as fs from "./phase8-firestore.mjs";
import { PROJECT, requireEmulator, verifyDb } from "./phase8-metrics.mjs";
import { projectLive } from "../src/utils/publicProjections.js";

export async function fixture(label) {
  requireEmulator();fs.resetMetrics();
  process.env.VITE_USE_FIREBASE_EMULATOR="true";process.env.VITE_USE_FIREBASE_TEST_EMULATOR="true";
  const prefix=`p8-${label}-${Date.now().toString(36)}`;
  const vite=await createServer({configFile:false,mode:"development",server:{middlewareMode:true,watch:null,ws:false},plugins:[{name:"phase8-sdk-facade",enforce:"pre",transform(code,id){if(!id.replaceAll("\\","/").includes("/src/")||!code.includes("firebase/firestore"))return;return code.replace(/(["'])firebase\/firestore\1/g,'"/security-tests/phase8-firestore.mjs"');}}]});
  const load=path=>vite.ssrLoadModule(`/src/${path}`);
  let main;const clients=[];
  try {
    const config=await load("firebase/firebase.js");assert.equal(config.usingTestEmulator,true);verifyDb(config.db);
    main={app:config.app,db:config.db,auth:(await load("firebase/auth.js")).auth};clients.push(main);
    const registration=await load("utils/deviceRegistration.js");
    async function account(roles,name,existing) {
      let client=existing;
      if(!client){const app=initializeApp({projectId:PROJECT,apiKey:"demo-test-only"},`${prefix}-${name}`);const auth=getAuth(app);connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});const db=getFirestore(app);connectFirestoreEmulator(db,"127.0.0.1",18080);client={app,auth,db};clients.push(client);}
      verifyDb(client.db);assert.equal(client.auth.emulatorConfig?.host,"127.0.0.1");assert.equal(client.auth.emulatorConfig?.port,19099);assert.equal(client.auth.emulatorConfig?.protocol,"http");const email=`${prefix}-${name}@test.invalid`;const {user}=await createUserWithEmailAndPassword(client.auth,email,"phase8-local-test-password");
      // Trusted isolated fixture sets approved account only; device and match writes are authenticated and rule-checked.
      const response=await fetch(`http://127.0.0.1:18080/v1/projects/${PROJECT}/databases/(default)/documents/appUsers/${user.uid}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:{roles:{arrayValue:{values:roles.map(stringValue=>({stringValue}))}},disabled:{booleanValue:false},displayName:{stringValue:name},email:{stringValue:email}}})});assert.ok(response.ok,await response.text());
      Object.assign(client,{uid:user.uid,email,deviceId:`${prefix}-${name}`,roles});await registration.registerApprovedDevice({db:client.db,uid:client.uid,roles,deviceId:client.deviceId,systemName:"Phase8 synthetic SDK device"});return client;
    }
    const tournament=await load("utils/tournament.js"), schedule=await load("firebase/tournamentMatchManagement.js"), sync=await load("firebase/matchSync.js"), result=await load("firebase/resultPersistence.js"), pull=await load("utils/syncMatchManually.js"), audio=await load("firebase/audioAssignment.js"), liveWriter=await load("firebase/liveStateWriter.js"), authority=await load("utils/primaryAuthority.js");
    // Mirrors the atomic AdminPanel assignment data path, with actual Firebase
    // transaction/rules. This is not execution of the React event handler.
    async function assign(actor,tournamentId,target,all) {
      const db=actor.db,live=fs.doc(db,"tournaments",tournamentId,"live","current"),pub=fs.doc(db,"tournaments",tournamentId,"livePublic","current");
      return fs.runTransaction(db,async tx=>{
        const active=await tx.get(fs.doc(db,"appConfig","activeTournament"));assert.equal(active.data()?.tournamentId,tournamentId);
        const old=await tx.get(live),data=old.data()||{};
        const records=await Promise.all(all.map(c=>tx.get(fs.doc(db,"devices",c.deviceId))));
        const targetAccount=await tx.get(fs.doc(db,"appUsers",target.uid));assert.ok(targetAccount.data()?.roles?.includes("referee")&&!targetAccount.data()?.disabled);
        const epoch=Math.max(Number(data.authority?.epoch)||0,...records.map(s=>Number(s.data()?.authorityEpoch)||0))+1;
        for(const record of records)if(record.id!==target.deviceId&&record.data()?.mode==="primary")tx.update(record.ref,{mode:"standby",authorityReleasedAt:fs.serverTimestamp(),authorityRevokedAt:fs.serverTimestamp(),manualPullConfirmedEpoch:null});
        const next={deviceId:target.deviceId,epoch,tournamentId,assignedAt:fs.serverTimestamp()};
        tx.update(fs.doc(db,"devices",target.deviceId),{mode:"primary",authorityClaimedAt:fs.serverTimestamp(),authorityEpoch:epoch,primaryAssignmentEpoch:epoch,authorityTournamentId:tournamentId,requiresManualPull:true,manualPullConfirmedEpoch:null});
        const revoked=data.audioAssignment?.deviceId && (data.audioAssignment.mode==="primary"||data.audioAssignment.deviceId===target.deviceId) ? {...data.audioAssignment,deviceId:null,mode:null,authorityEpoch:null,revision:data.audioAssignment.revision+1,updatedBy:actor.deviceId,updatedAt:fs.serverTimestamp()}:null;
        const patch={tournamentId,authority:next,...(revoked?{audioAssignment:revoked}:{})};tx.set(live,patch,{merge:true});tx.set(pub,projectLive({...data,...patch}));return epoch;
      });
    }
    async function close(){for(const c of clients) await terminate(c.db);for(const c of clients) await deleteApp(c.app);await vite.close();}
    return {prefix,main,clients,account,assign,tournament,schedule,sync,result,pull,audio,liveWriter,authority,load,registration,close};
  } catch(e){for(const c of clients) {await terminate(c.db);await deleteApp(c.app);}await vite.close();throw e;}
}
