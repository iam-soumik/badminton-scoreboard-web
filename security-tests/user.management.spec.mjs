import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, sendEmailVerification, applyActionCode, reload, sendPasswordResetEmail, confirmPasswordReset, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, getDocFromServer, getDocsFromServer, collection, writeBatch, serverTimestamp, terminate, runTransaction, disableNetwork, enableNetwork } from "firebase/firestore";
import { registerAccount } from "../src/firebase/accountRegistration.js";
import { submitRegistration, manageAccount } from "../src/firebase/userManagement.js";
import { operationErrorMessage } from "../src/utils/teamRegistration.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { registerApprovedDevice } from "../src/utils/deviceRegistration.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { writeMatchState } from "../src/firebase/liveStateWriter.js";
import { createRecoveryJournal, inspectRecovery, stateToken } from "../src/utils/durableRecovery.js";
const projectId="demo-badminton-security-tests", endpoint=process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):18080$/.test(endpoint||"") || !/^(127\.0\.0\.1|localhost):19099$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST||"")) throw Error("Isolated emulator required");
const apps=[], dbs=[], prefix=Date.now().toString(36);
async function account(name, roles) {
  const app=initializeApp({projectId,apiKey:"demo-test-only"},`phase4b-${prefix}-${name}`); apps.push(app);
  const auth=getAuth(app);connectAuthEmulator(auth,"http://127.0.0.1:19099",{disableWarnings:true});
  const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080);
  const email=`${prefix}-${name}@test.invalid`,password="local-test-password";
  const user=roles ? (await createUserWithEmailAndPassword(auth,email,password)).user : await registerAccount(auth,{name,email,password,confirmation:password});
  if(roles) await seed(`appUsers/${user.uid}`,{roles:{arrayValue:{values:roles.map(stringValue=>({stringValue}))}},disabled:{booleanValue:false}});
  return {auth,db,user,uid:user.uid};
}
async function seed(path,fields){const response=await fetch(`http://${endpoint}/v1/projects/${projectId}/databases/(default)/documents/${path}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields})});assert.ok(response.ok,await response.text());}
async function verify(a){
  await sendEmailVerification(a.user);
  const r=await fetch(`http://127.0.0.1:19099/emulator/v1/projects/${projectId}/oobCodes`);assert.ok(r.ok);
  const found=(await r.json()).oobCodes.find(c=>c.email===a.user.email&&c.requestType==="VERIFY_EMAIL");assert.ok(found);
  await applyActionCode(a.auth,found.oobCode);await reload(a.user);await a.user.getIdToken(true);assert.equal(a.user.emailVerified,true);
}
const denied=p=>assert.rejects(p,e=>e.code==="permission-denied");
const own=(a,c)=>doc(a.db,c,a.uid);
after(async()=>{await Promise.all(dbs.map(terminate));await Promise.all(apps.map(deleteApp));});

test("Admin device account directory resolves approved profiles by UID while Referee and Viewer cannot read other profiles", {timeout:90000}, async()=>{
  const admin=await account("identity-admin",["admin"]), ref=await account("identity-ref",["referee"]), viewer=await account("identity-viewer",["viewer"]);
  for (const [target,role,name] of [[ref,"referee","Court Referee"],[viewer,"viewer","Hall Viewer"]]) {
    await seed(`appUsers/${target.uid}`,{roles:{arrayValue:{values:[{stringValue:role}]}},disabled:{booleanValue:false},displayName:{stringValue:name},email:{stringValue:target.user.email}});
  }
  for (const [target,role,suffix] of [[ref,"referee","phone"],[ref,"referee","second"],[viewer,"viewer","display"]]) {
    await registerApprovedDevice({db:target.db,uid:target.uid,roles:[role],deviceId:`${prefix}-identity-${suffix}`,systemName:"Android Chrome Mobile"});
  }
  const profiles=await getDocsFromServer(collection(admin.db,"appUsers"));
  const byUid=new Map(profiles.docs.map(record=>[record.id,record.data()]));
  assert.equal(byUid.get(ref.uid).displayName,"Court Referee");
  assert.equal(byUid.get(viewer.uid).email,viewer.user.email);
  const devices=await getDocsFromServer(collection(admin.db,"devices"));
  const registered=devices.docs.filter(record=>[ref.uid,viewer.uid].includes(record.data().userId));
  assert.equal(registered.length,3);
  assert.equal(registered.filter(record=>byUid.get(record.data().userId).email===ref.user.email).length,2);
  assert.ok(registered.every(record=>record.data().email===undefined && record.data().displayName===undefined));
  for (const [actor,other] of [[ref,viewer],[viewer,ref]]) {
    assert.equal((await getDocFromServer(own(actor,"appUsers"))).data().email,actor.user.email);
    await denied(getDocFromServer(doc(actor.db,"appUsers",other.uid)));
    await denied(getDocsFromServer(collection(actor.db,"appUsers")));
    await denied(getDocsFromServer(collection(actor.db,"devices")));
  }
});

test("real Auth registration, verified onboarding, atomic approval, secure device registration, role changes and revocation",{timeout:90000},async()=>{
  const admin=await account("admin",["admin"]), ref=await account("ref"), viewer=await account("viewer"), reject=await account("reject"), otherAdmin=await account("other-admin");
  assert.equal(ref.user.displayName,"ref");
  const payload={uid:ref.uid,email:ref.user.email,displayName:"Referee",status:"pending",requestedAt:serverTimestamp()};
  await denied(setDoc(own(ref,"userRegistrationRequests"),payload));
  await verify(ref);await verify(viewer);await verify(reject);await verify(otherAdmin);
  await denied(setDoc(own(ref,"userRegistrationRequests"),{...payload,email:"wrong@test.invalid"}));
  await denied(setDoc(own(ref,"userRegistrationRequests"),{...payload,roles:["admin"]}));
  await denied(setDoc(doc(ref.db,"userRegistrationRequests",viewer.uid),{...payload,uid:viewer.uid}));
  assert.deepEqual(await Promise.all([submitRegistration(ref.db,ref.user,"Referee"),submitRegistration(ref.db,ref.user,"Referee")]),["pending","pending"]);
  await submitRegistration(viewer.db,viewer.user,"Viewer");await submitRegistration(reject.db,reject.user,"Rejected");await submitRegistration(otherAdmin.db,otherAdmin.user,"Other Admin");
  await denied(getDocFromServer(doc(ref.db,"userRegistrationRequests",viewer.uid)));
  await denied(getDocsFromServer(collection(ref.db,"userRegistrationRequests")));await denied(getDocsFromServer(collection(ref.db,"appUsers")));
  await denied(setDoc(own(ref,"appUsers"),{roles:["admin"],disabled:false}));
  await denied(updateDoc(own(ref,"userRegistrationRequests"),{status:"approved",reviewedBy:ref.uid,reviewedAt:serverTimestamp()}));
  await denied(setDoc(doc(ref.db,"devices","phase4b-pending"),{deviceId:"phase4b-pending",userId:ref.uid,permissions:["referee"],mode:"standby",systemName:"test",nickName:"",createdAt:serverTimestamp(),lastHeartbeat:serverTimestamp()}));
  await denied(getDocFromServer(doc(ref.db,"appConfig","activeTournament")));
  assert.equal((await getDocsFromServer(collection(admin.db,"userRegistrationRequests"))).size,4);
  await denied(updateDoc(doc(admin.db,"userRegistrationRequests",ref.uid),{status:"approved",reviewedBy:admin.uid,reviewedAt:serverTimestamp()}));
  const approve=(target,roles)=>manageAccount(admin.db,admin.uid,target.uid,{action:"approve",roles});
  assert.deepEqual((await Promise.all([approve(ref,["referee"]),approve(ref,["referee"])] )).sort(),["Already approved","Registration approved"]);
  await approve(viewer,["viewer"]);await approve(otherAdmin,["admin","referee"]);
  await manageAccount(admin.db,admin.uid,reject.uid,{action:"reject"});
  assert.equal((await getDocFromServer(own(reject,"appUsers"))).exists(),false);
  assert.equal((await getDocFromServer(own(reject,"userRegistrationRequests"))).data().status,"rejected");
  const deviceId=`phase4b-${prefix}-ref`;
  await registerApprovedDevice({db:ref.db,uid:ref.uid,roles:["referee"],deviceId,systemName:"test"});
  assert.equal((await getDocFromServer(doc(ref.db,"devices",deviceId))).data().mode,"standby");
  await denied(getDocFromServer(doc(viewer.db,"devices",deviceId)));
  const viewerDeviceId = `phase4b-${prefix}-viewer`;
  await registerApprovedDevice({db:viewer.db,uid:viewer.uid,roles:["viewer"],deviceId:viewerDeviceId,systemName:"test"});
  const viewerDevice = (await getDocFromServer(doc(viewer.db,"devices",viewerDeviceId))).data();
  assert.equal(viewerDevice.mode,"standby"); assert.deepEqual(viewerDevice.permissions,["viewer"]);
  await denied(updateDoc(doc(viewer.db,"devices",viewerDeviceId),{mode:"primary"}));
  await denied(updateDoc(own(ref,"appUsers"),{roles:["admin"]}));
  await denied(getDocsFromServer(collection(viewer.db,"accountManagementAudit")));
  const update=(target,roles,disabled=false)=>manageAccount(admin.db,admin.uid,target.uid,{action:"update",roles,disabled});
  await assert.rejects(update(admin,["referee"]));await assert.rejects(update(otherAdmin,["admin","referee"],true)); await update(otherAdmin,["referee"]);
  assert.deepEqual((await getDocFromServer(own(otherAdmin,"appUsers"))).data().roles,["referee"]);
  await assert.rejects(manageAccount(otherAdmin.db,otherAdmin.uid,admin.uid,{action:"update",roles:["referee"]}));
  await update(ref,["viewer"]);assert.deepEqual((await getDocFromServer(own(ref,"appUsers"))).data().roles,["viewer"]);
  await denied(getDocFromServer(doc(ref.db,"tournaments","none","live","current")));
  await update(ref,["referee"],true);await denied(getDocFromServer(doc(ref.db,"devices",deviceId)));
  const revokedAccount = await runTransaction(ref.db, tx => tx.get(own(ref,"appUsers")), {maxAttempts:1});
  assert.equal(revokedAccount.data().disabled,true); assert.equal(revokedAccount.metadata.fromCache,false);
  await denied(updateDoc(doc(ref.db,"devices",deviceId),{lastHeartbeat:serverTimestamp()}));
  await update(ref,["referee"]);assert.equal((await getDocFromServer(doc(ref.db,"devices",deviceId))).data().mode,"standby");
  assert.equal((await getDocFromServer(own(ref,"appUsers"))).data().disabled,false);
  const audits=await getDocsFromServer(collection(admin.db,"accountManagementAudit"));assert.equal(audits.size,7);
  await denied(updateDoc(audits.docs[0].ref,{action:"forged"}));
  await sendPasswordResetEmail(ref.auth,ref.user.email);
  const codes=await (await fetch(`http://127.0.0.1:19099/emulator/v1/projects/${projectId}/oobCodes`)).json();
  const resetCode=codes.oobCodes.find(c=>c.email===ref.user.email&&c.requestType==="PASSWORD_RESET"); assert.ok(resetCode);
  const refEmail=ref.user.email; await confirmPasswordReset(ref.auth,resetCode.oobCode,"local-new-test-password");
  await signOut(ref.auth); await assert.rejects(signInWithEmailAndPassword(ref.auth,refEmail,"local-test-password"));
  const restored=(await signInWithEmailAndPassword(ref.auth,refEmail,"local-new-test-password")).user; assert.equal(restored.uid,ref.uid);
  assert.deepEqual((await getDocFromServer(own(ref,"appUsers"))).data().roles,["referee"]);
  // A direct Admin write without its atomic audit/request cannot grant privileges.
  await denied(setDoc(doc(admin.db,"appUsers",reject.uid),{roles:["admin"],disabled:false}));
  const batch=writeBatch(admin.db);batch.update(own(admin,"appUsers"),{disabled:true});await denied(batch.commit());
});


test("active Primary revocation requires handover, and restored Referee requires a fresh assignment", {timeout:90000}, async () => {
  const admin=await account("authority-admin",["admin"]), primary=await account("authority-primary",["admin"]), standby=await account("authority-standby",["referee"]);
  const t=`phase4b-${prefix}-authority`, p=`${t}-primary`, s=`${t}-standby`;
  for(const [a,id,roles] of [[primary,p,["admin"]],[standby,s,["referee"]]]) await registerApprovedDevice({db:a.db,uid:a.uid,roles,deviceId:id,systemName:"test"});
  const create=writeBatch(admin.db);create.set(doc(admin.db,"tournaments",t),{name:"Authority approval test",firstRound:"QF",teamCount:8,gameFormat:15,registrationIntegrityVersion:1});create.set(doc(admin.db,"tournaments",t,"rosterIntegrity","verified"),{version:1});await create.commit();
  // Set only the isolated fixture pointer directly so this test is independent of other suites.
  await seed("appConfig/activeTournament",{tournamentId:{stringValue:t}});
  const live=doc(admin.db,"tournaments",t,"live","current"), pub=doc(admin.db,"tournaments",t,"livePublic","current");
  async function assign(id,epoch,oldId) {
    const old=(await getDocFromServer(live)).data() || {};
    const authority={deviceId:id,epoch,tournamentId:t,assignedAt:serverTimestamp()};
    const batch=writeBatch(admin.db);
    if(oldId) batch.update(doc(admin.db,"devices",oldId),{mode:"standby",manualPullConfirmedEpoch:null,authorityReleasedAt:serverTimestamp(),authorityRevokedAt:serverTimestamp()});
    batch.update(doc(admin.db,"devices",id),{mode:"primary",authorityEpoch:epoch,primaryAssignmentEpoch:epoch,authorityTournamentId:t,requiresManualPull:true,manualPullConfirmedEpoch:null,authorityClaimedAt:serverTimestamp()});
    batch.set(live,{...old,tournamentId:t,authority});batch.set(pub,projectLive({...old,tournamentId:t,authority}));
    await batch.commit();
  }
  const confirm=(a,id,epoch)=>updateDoc(doc(a.db,"devices",id),{requiresManualPull:false,manualPullConfirmedEpoch:epoch,lastPulledAuthorityEpoch:epoch,manualPullConfirmedAt:serverTimestamp(),authorityTournamentId:t});
  await denied(assign(p,1)); // Admin-only account cannot become Primary.
  await manageAccount(admin.db,admin.uid,primary.uid,{action:"update",roles:["admin","referee"]});
  const staleMetadata = (await getDocFromServer(doc(primary.db,"devices",p))).data();
  assert.deepEqual(staleMetadata.permissions,["admin"]);
  await assign(p,1);await confirm(primary,p,1);
  // Set up a legitimate match using the authenticated Admin, then publish via
  // the same live-state adapter used by the application. This is a positive
  // control: stale publication below is a valid rally, not a malformed payload.
  for (const id of ["A","B"]) await saveRegisteredTeam(admin.db,t,{action:"create",teamId:id,input:{teamName:id,player1:id+"1",player2:id+"2",ageGroup:"Open",address:""}});
  const schedule=writeBatch(admin.db);
  schedule.set(doc(admin.db,"tournaments",t,"tournamentMatches","QF1"),{label:"QF1",round:"QF",teamAId:"A",teamBId:"B",gameFormat:15,createdAt:serverTimestamp()});
  schedule.set(doc(admin.db,"tournaments",t,"matchManagement","revision"),{revision:1,matchId:"QF1",action:"create",references:{A:["QF1"],B:["QF1"]}}); await schedule.commit();
  const engine=createScoringEngine();
  engine.loadPrematchData({matchId:"QF1",tournamentMatchId:"QF1",matchLabel:"QF1",round:"QF",teamAId:"A",teamBId:"B",teamA:{name:"A",players:["A1","A2"]},teamB:{name:"B",players:["B1","B2"]},gameFormat:15});
  assert.equal((await writeMatchState(primary,engine.getState(),p,t,1)).written,true,"prematch positive control");
  engine.startMatch(); const baseline=engine.getState();
  assert.equal((await writeMatchState(primary,baseline,p,t,1)).written,true,"started match positive control");
  // The same existing Primary may continue after removing only Admin.
  await manageAccount(admin.db,admin.uid,primary.uid,{action:"update",roles:["referee"]});
  assert.equal((await getDocFromServer(own(primary,"appUsers"))).data().refereeRevokedAt,null);
  const beforeRefresh=(await getDocFromServer(doc(primary.db,"devices",p))).data();
  await registerApprovedDevice({db:primary.db,uid:primary.uid,roles:["referee"],deviceId:p,systemName:"test",refreshExisting:()=>false});
  const afterRefresh=(await getDocFromServer(doc(primary.db,"devices",p))).data();
  assert.deepEqual(afterRefresh.permissions,["referee"]);
  assert.equal(afterRefresh.lastHeartbeat.toMillis(),beforeRefresh.lastHeartbeat.toMillis());
  assert.equal(afterRefresh.authorityEpoch,1); assert.equal(afterRefresh.manualPullConfirmedEpoch,1);
  assert.equal((await getDocFromServer(live)).data().revision,baseline.revision);
  assert.equal((await getDocFromServer(live)).data().authority.deviceId,p);
  const scope={projectId,userId:primary.uid,deviceId:p,tournamentId:t}; const memory=new Map();
  const storage={async put(record){memory.set(record.key,structuredClone(record));},async get(key){return memory.get(key);},async delete(key){memory.delete(key);}};
  const journal=createRecoveryJournal(scope,{storage}); journal.initialize(baseline,1);
  const revoke=()=>manageAccount(admin.db,admin.uid,primary.uid,{action:"update",roles:["viewer"]});
  await assert.rejects(revoke(),/Transfer Primary/);
  // Attempt the same change directly with a syntactically valid atomic audit.
  const auditId=`${t}-forbidden`, batch=writeBatch(admin.db);
  batch.update(doc(admin.db,"appUsers",primary.uid),{roles:["viewer"],disabled:false,updatedAt:serverTimestamp(),updatedBy:admin.uid,lastAuditId:auditId,refereeRevokedAt:serverTimestamp()});
  batch.set(doc(admin.db,"accountManagementAudit",auditId),{uid:primary.uid,actorUid:admin.uid,action:"update",previousRoles:["referee"],previousDisabled:false,roles:["viewer"],disabled:false,at:serverTimestamp()});
  await denied(batch.commit());
  const prior=(await getDocFromServer(live)).data();
  await disableNetwork(primary.db);
  engine.addPoint("left"); const offlineRally=engine.getState(); journal.capture(offlineRally); await journal.flush();
  assert.equal(journal.get().pendingLive,true);
  // Queue a valid-looking atomic write using the old authority, while offline.
  // The normal app stores the rally in its journal instead; this hostile SDK
  // write proves that server rules also reject the old epoch on reconnect.
  const stale={...prior,gameState:{...offlineRally,syncAuthorityEpoch:1},revision:offlineRally.revision,updatedBy:p,updatedAt:serverTimestamp()};
  const queued=writeBatch(primary.db); queued.set(doc(primary.db,"tournaments",t,"live","current"),stale); queued.set(doc(primary.db,"tournaments",t,"livePublic","current"),projectLive(stale));
  const rejectedOnReconnect=denied(queued.commit());
  await assign(s,2,p).catch(error=>{throw new Error("handover of live match failed",{cause:error});}); await confirm(standby,s,2);await revoke();
  await manageAccount(admin.db,admin.uid,primary.uid,{action:"update",roles:["referee"]});
  await enableNetwork(primary.db); await rejectedOnReconnect;
  const restoredDevice=(await getDocFromServer(doc(primary.db,"devices",p))).data();
  assert.equal(restoredDevice.mode,"standby");
  const authoritative=(await getDocFromServer(live)).data();
  assert.equal(authoritative.authority.epoch,2); assert.equal(stateToken(authoritative.gameState),stateToken(baseline));
  const reopened=await createRecoveryJournal(scope,{storage}).load();
  assert.equal(stateToken(reopened.game),stateToken(offlineRally)); assert.equal(reopened.pendingLive,true);
  assert.equal(inspectRecovery(reopened,{remote:authoritative.gameState,authority:authoritative.authority,device:restoredDevice,scope,verified:true,pullConfirmed:false}),"authority-conflict");
  assert.equal((await writeMatchState(primary,offlineRally,p,t,1)).written,false);
  await denied(confirm(primary,p,1));
  await assign(p,3,s);
  const newlyAssigned=(await getDocFromServer(doc(primary.db,"devices",p))).data();
  assert.equal(newlyAssigned.requiresManualPull,true);assert.equal(newlyAssigned.manualPullConfirmedEpoch,null);
  await denied(confirm(primary,p,1));await confirm(primary,p,3);
  assert.equal((await writeMatchState(primary,offlineRally,p,t,1)).reason,"obsolete-authority-epoch");
  assert.equal((await getDocFromServer(live)).data().revision,baseline.revision);
  assert.equal((await getDocFromServer(doc(primary.db,"devices",p))).data().manualPullConfirmedEpoch,3);
});

test("10G concurrent reciprocal Admin downgrade preserves an enabled Admin and audit integrity", {timeout:90000}, async () => {
  const a=await account("dual-a",["admin","referee"]), b=await account("dual-b",["admin","referee"]);
  const outcomes=await Promise.allSettled([
    manageAccount(a.db,a.uid,b.uid,{action:"update",roles:["referee"]}),
    manageAccount(b.db,b.uid,a.uid,{action:"update",roles:["referee"]})
  ]);
  assert.equal(outcomes.filter(result=>result.status==="fulfilled").length,1);
  const [aa,bb]=await Promise.all([getDocFromServer(own(a,"appUsers")),getDocFromServer(own(b,"appUsers"))]);
  assert.equal([aa,bb].filter(s=>s.data().roles.includes("admin")).length,1);
  const [actor,target]=aa.data().roles.includes("admin")?[a,b]:[b,a];
  assert.deepEqual((await getDocFromServer(own(target,"appUsers"))).data().roles,["referee"]);
  await assert.rejects(manageAccount(actor.db,actor.uid,actor.uid,{action:"update",roles:["referee"]}));
  await assert.rejects(manageAccount(target.db,target.uid,actor.uid,{action:"update",roles:["referee"]}));
  // Direct self-demotion with a complete-looking audit remains forbidden.
  const batch=writeBatch(actor.db), id=`self-${prefix}`;
  batch.update(own(actor,"appUsers"),{roles:["referee"],disabled:false,updatedAt:serverTimestamp(),updatedBy:actor.uid,lastAuditId:id,refereeRevokedAt:null});
  batch.set(doc(actor.db,"accountManagementAudit",id),{uid:actor.uid,actorUid:actor.uid,action:"update",previousRoles:["admin","referee"],previousDisabled:false,roles:["referee"],disabled:false,at:serverTimestamp()});
  await denied(batch.commit());
});

test("10NE2 independent Admin decisions preserve one request outcome and matching activation audit", {timeout:120000}, async()=>{
  const admins=[await account("first-admin",["admin"]),await account("second-admin",["admin"])];
  const approve={action:"approve",roles:["referee"]};
  for(const [label,other] of [["same",approve],["opposite",{action:"reject"}],["different",{action:"approve",roles:["viewer"]}]]){
    for(let i=0;i<2;i++){
      const target=await account(label+i);
      await verify(target);
      await submitRegistration(target.db,target.user,"Applicant");
      await assert.rejects(manageAccount(target.db,target.uid,target.uid,approve),/Admin authorization required|permission/i);
      await denied(updateDoc(own(target,"userRegistrationRequests"),{status:"approved",reviewedBy:target.uid,reviewedAt:serverTimestamp()}));
      const choices=i?[other,approve]:[approve,other];
      const decide=(a,choice)=>manageAccount(a.db,a.uid,target.uid,choice);
      const results=await Promise.allSettled(admins.map((a,j)=>decide(a,choices[j])));
      const read=async a=>{
        const get=async c=>(await getDocFromServer(doc(a.db,c,target.uid))).data();
        const audits=(await getDocsFromServer(collection(a.db,"accountManagementAudit"))).docs
          .filter(d=>d.data().uid===target.uid).map(d=>({id:d.id,...d.data()}));
        return {request:await get("userRegistrationRequests"),profile:await get("appUsers"),audits};
      };
      const state=await read(admins[0]);
      assert.deepEqual(await read(admins[1]),state);
      const {request,profile,audits}=state;
      const winner=admins.findIndex(a=>a.uid===request.reviewedBy);
      assert.ok(winner>=0);
      const rejected=choices[winner].action==="reject";
      assert.equal(request.status,rejected?"rejected":"approved");
      assert.equal(results[winner].value,rejected?"Registration rejected":"Registration approved");
      if(rejected){
        assert.equal(profile,undefined);
        assert.deepEqual(audits,[]);
      }else{
        assert.equal(profile.disabled,false);
        assert.equal(profile.approvedBy,request.reviewedBy);
        assert.deepEqual(profile.roles,choices[winner].roles);
        assert.equal(audits.length,1);
        assert.equal(audits[0].id,profile.lastAuditId);
        assert.equal(audits[0].action,"approve");
        assert.equal(audits[0].actorUid,request.reviewedBy);
        assert.deepEqual(audits[0].roles,profile.roles);
      }
      const loser=results[1-winner];
      if(label==="same")assert.equal(loser.value,"Already approved");
      else{
        assert.equal(loser.status,"rejected");
        assert.match(operationErrorMessage(loser.reason),/no longer pending|already approved|refresh/i);
      }
      assert.equal(await decide(admins[winner],choices[winner]),rejected?"Already rejected":"Already approved");
      assert.deepEqual(await read(admins[1]),state);
      console.log("E2 decisions",label,i,request.status,loser.value||operationErrorMessage(loser.reason));
    }
  }
});
