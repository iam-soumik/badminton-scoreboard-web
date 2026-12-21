import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, collection, getDocsFromServer, getDocFromServer, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, terminate } from "firebase/firestore";
import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
import { getPrematchPayload, getConfirmedPrematchOptions } from "../src/utils/prematchData.js";

const endpoint=process.env.FIRESTORE_EMULATOR_HOST,projectId="demo-badminton-security-tests";
if (!/^(127\.0\.0\.1|localhost):18080$/.test(endpoint || "")) throw new Error("Isolated emulator required");
const apps=[], dbs=[];
const uid=label=>"phase10g-"+label;
function client(label) {
  const app=initializeApp({projectId},uid(label));apps.push(app);
  const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080,{mockUserToken:{sub:uid(label),firebase:{sign_in_provider:"password"}}});return db;
}
const admin=client("admin"),ref=client("ref"),both=client("both"),viewer=client("viewer"),pending=client("pending"),rejected=client("rejected"),disabled=client("disabled"),deleted=client("deleted"),unknown=client("unknown");
const enc=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path, data) {
  const res=await fetch("http://"+endpoint+"/v1/projects/"+projectId+"/databases/(default)/documents/"+path,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,enc(v)]))})});
  assert.ok(res.ok,await res.text());
}
const tournamentId="phase10g-registration", otherId="phase10g-other";
const path=(db,id,t=tournamentId)=>doc(db,"tournaments",t,"teams",id);
const guard=(db,t=tournamentId)=>doc(db,"tournaments",t,"teamRegistration","revision");
const input=(label)=>({player1:label+" A",player2:label+" B",teamName:label,ageGroup:"Open",address:""});
const create=(db,label,t=tournamentId)=>saveRegisteredTeam(db,t,{action:"create",input:input(label)});
const deny=p=>assert.rejects(p,e=>e.code==="permission-denied");
const direct=async(db, id, value, revision, t=tournamentId)=>{
  const previous=(await getDocFromServer(guard(admin,t))).data();
  const [a,b]=value.players.map(p=>p.toUpperCase());
  const batch=writeBatch(db);
  batch.set(path(db,id,t),value);
  batch.set(guard(db,t),{revision,teamId:id,action:"create",count:(previous?.count||0)+1,pairs:[...(previous?.pairs||[]),{a,b},{a:b,b:a}]});
  return batch.commit();
};
test("10G player registration role boundary, capacity, pair uniqueness, isolation and Match Creator",async()=>{
  try {
    for (const [label,roles,extra] of [["admin",["admin"],{}],["ref",["referee"],{}],["both",["admin","referee"],{}],["viewer",["viewer"],{}],["disabled",["referee"],{disabled:true}],["deleted",["referee"],{deleted:true}]]) await seed("appUsers/"+uid(label),{roles,disabled:false,...extra});
    await seed("userRegistrationRequests/"+uid("pending"),{status:"pending"});await seed("userRegistrationRequests/"+uid("rejected"),{status:"rejected"});
    for(const t of [tournamentId,otherId]) {const create=writeBatch(admin);create.set(doc(admin,"tournaments",t),{name:t,teamCount:4,firstRound:"SF",gameFormat:15,registrationIntegrityVersion:1});create.set(doc(admin,"tournaments",t,"rosterIntegrity","verified"),{version:1});await create.commit();}
    await setDoc(doc(admin,"appConfig","activeTournament"),{tournamentId,updatedAt:serverTimestamp()});
    const a=await create(admin,"Admin"),b=await create(ref,"Referee"),c=await create(both,"Dual");
    // Referee has no device document, so cannot hold Primary authority.
    assert.equal((await getDocFromServer(doc(ref,"devices",uid("ref")))).exists(),false);
    const payload={teamName:"Direct",players:["Direct One","Direct Two"],ageGroup:"Open",address:"",createdAt:serverTimestamp()};
    for(const db of [viewer,pending,rejected,disabled,deleted,unknown]) {await deny(create(db,"Denied"));await deny(direct(db,"bad",payload,4));}
    await deny(setDoc(path(ref,"unguarded"),payload));
    await deny(direct(ref,"malformed",{...payload,players:["Same","same"]},4));
    await deny(direct(ref,"blank",{...payload,players:["   ","Other"]},4));
    await deny(direct(ref,"padded",{...payload,players:[" Same ","same"]},4));
    await deny(direct(ref,"extra",{...payload,unexpected:true},4));
    await deny(direct(ref,"foreign",payload,1,otherId));
    await deny(updateDoc(path(ref,a.id),{teamName:"Edited"}));
    await deny(deleteDoc(path(ref,a.id)));
    await deny(updateDoc(doc(ref,"tournaments",tournamentId),{name:"Changed"}));
    await deny(setDoc(doc(ref,"appConfig","activeTournament"),{tournamentId:otherId,updatedAt:serverTimestamp()}));
    await assert.rejects(saveRegisteredTeam(ref,tournamentId,{action:"create",input:{...input("Referee"),player1:"referee B",player2:" REFEREE A "}}),/already registered/);
    const concurrent=await Promise.allSettled([create(ref,"Last"),create(both,"Last")]);
    assert.equal(concurrent.filter(x=>x.status==="fulfilled").length,1);
    assert.match(concurrent.find(x=>x.status==="rejected").reason.message,/already registered|capacity/);
    await assert.rejects(create(ref,"Overflow"),/capacity/);
    const snapshot=await getDocsFromServer(collection(ref,"tournaments",tournamentId,"teams"));
    assert.equal(snapshot.size,4);
    const teams=snapshot.docs.map(d=>({id:d.id,...d.data()}));
    assert.ok(teams.some(t=>t.id===b.id) && teams.some(t=>t.id===c.id));
    const makeMatch=(db,id,teamAId,teamBId,revision)=>{
      const batch=writeBatch(db);
      batch.set(doc(db,"tournaments",tournamentId,"tournamentMatches",id),{label:id,round:"SF",teamAId,teamBId,gameFormat:15,createdAt:serverTimestamp()});
      batch.set(doc(db,"tournaments",tournamentId,"matchManagement","revision"),{revision,matchId:id,action:"create",references:{[teamAId]:[id],[teamBId]:[id]}});
      return batch.commit();
    };
    await makeMatch(ref,"SF1",a.id,b.id,1);
    const match=(await getDocFromServer(doc(ref,"tournaments",tournamentId,"tournamentMatches","SF1"))).data();
    const data={teams:{records:teams,status:"ready"},matches:{records:[{id:"SF1",...match}],status:"ready"},results:{records:[],status:"ready"}};
    const config={id:tournamentId,teamCount:4,firstRound:"SF",gameFormat:15,_serverVerified:true};
    assert.equal(getConfirmedPrematchOptions(data,config).length,1);
    assert.equal(getPrematchPayload(data,config,"SF1").teamBId,b.id);
    await assert.rejects(saveRegisteredTeam(admin,tournamentId,{action:"update",teamId:b.id,input:input("New Name")}),/scheduled or completed/);
    await assert.rejects(saveRegisteredTeam(admin,tournamentId,{action:"delete",teamId:b.id}),/scheduled or completed/);
    const rest=teams.find(t=>t.id!==a.id&&t.id!==b.id&&t.id!==c.id);
    await saveRegisteredTeam(admin,tournamentId,{action:"update",teamId:rest.id,input:input("Corrected")});
    await saveRegisteredTeam(admin,tournamentId,{action:"delete",teamId:rest.id});
    assert.equal((await getDocsFromServer(collection(ref,"tournaments",tournamentId,"teams"))).size,3);
    assert.equal((await getDocsFromServer(collection(ref,"tournaments",otherId,"teams"))).size,0);
    await setDoc(doc(admin,"appConfig","activeTournament"),{tournamentId:otherId,updatedAt:serverTimestamp()});
    await assert.rejects(create(ref,"Wrong Tournament"),/active tournament changed/);
    await seed("tournaments/"+otherId,{name:otherId,teamCount:4,firstRound:"QF",gameFormat:15,registrationIntegrityVersion:1});
    await deny(direct(ref,"bad-config",payload,1,otherId));
    await assert.rejects(create(ref,"Bad config",otherId),/expected SF/);
    await seed("tournaments/"+otherId,{name:otherId,teamCount:4,firstRound:"SF",gameFormat:15,registrationIntegrityVersion:1});
    await create(ref,"Other only",otherId);
    assert.equal((await getDocsFromServer(collection(ref,"tournaments",otherId,"teams"))).size,1);
    assert.equal((await getDocsFromServer(collection(ref,"tournaments",tournamentId,"teams"))).size,3);
  } finally {
    await Promise.all(dbs.map(terminate));await Promise.all(apps.map(deleteApp));
  }
});
