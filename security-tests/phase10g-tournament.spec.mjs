import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, updateDoc, serverTimestamp, terminate, writeBatch } from "firebase/firestore";
import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
const endpoint=process.env.FIRESTORE_EMULATOR_HOST,projectId="demo-badminton-security-tests";
if (!/^(127\.0\.0\.1|localhost):18080$/.test(endpoint || "")) throw new Error("Isolated emulator required");
const apps=[],dbs=[];
function client(label){const uid="10g-tournament-"+label,app=initializeApp({projectId},uid);apps.push(app);const db=getFirestore(app);dbs.push(db);connectFirestoreEmulator(db,"127.0.0.1",18080,{mockUserToken:{sub:uid,firebase:{sign_in_provider:"password"}}});return db;}
const admin=client("admin"),ref=client("ref");
const enc=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path,data){const res=await fetch(`http://${endpoint}/v1/projects/${projectId}/databases/(default)/documents/${path}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,enc(v)]))})});assert.ok(res.ok,await res.text());}
const T="10g-t-current",U="10g-t-inactive",L="10g-t-legacy",pointer=doc(admin,"appConfig","activeTournament"),live=`tournaments/${T}/live/current`;
const switchTo=(id,db=admin)=>setDoc(doc(db,"appConfig","activeTournament"),{tournamentId:id,updatedAt:serverTimestamp()});
const config=(id,db=admin)=>doc(db,"tournaments",id),deny=promise=>assert.rejects(promise,e=>e.code==="permission-denied");
const next=({teamCount:8,firstRound:"QF",gameFormat:15,configurationSafetyVersion:1,registrationIntegrityVersion:1,name:"New"});
test("10G tournament metadata scope, server structural guard, exact result and handover switching restrictions",async()=>{
  try{
    await seed("appUsers/10g-tournament-admin",{roles:["admin"],disabled:false});await seed("appUsers/10g-tournament-ref",{roles:["referee"],disabled:false});
    for(const id of [T,U]){const batch=writeBatch(admin);batch.set(config(id),next);batch.set(doc(admin,"tournaments",id,"rosterIntegrity","verified"),{version:1});await batch.commit();}await setDoc(config(L),{name:"Legacy",teamCount:8,firstRound:"QF",gameFormat:15});
    await switchTo(T);await seed(live,{gameState:{matchStatus:"live"}});
    await updateDoc(config(T),{name:"Renamed during live",date:"2027-01-01",updatedAt:serverTimestamp()});
    await updateDoc(config(L),{name:"Legacy inactive rename"});await updateDoc(config(U),{teamCount:16,firstRound:"PREQF",gameFormat:21});
    await updateDoc(config(U),{teamCount:8,firstRound:"QF"});await updateDoc(config(U),{teamCount:16,firstRound:"PREQF"});
    await deny(updateDoc(config(T),{teamCount:16,firstRound:"PREQF"}));await deny(updateDoc(config(L),{teamCount:16,firstRound:"PREQF"}));await deny(updateDoc(config(L),{configurationSafetyVersion:1}));await deny(updateDoc(config(T,ref),{date:"2027-01-02"}));await deny(switchTo(U));
    await seed(live,{gameState:{matchStatus:"paused"}});await deny(switchTo(U));
    for(const flag of [{syncPending:true},{syncStatus:"failed"},{resultSyncStatus:"delete-failed"},{recoveryPending:true},{handoverPending:true}]){await seed(live,{gameState:{matchStatus:"idle"},...flag});await deny(switchTo(U));}
    const authority={deviceId:"p",epoch:3,tournamentId:T};const primary={deviceId:"p",userId:"10g-tournament-ref",mode:"primary",authorityEpoch:3,authorityTournamentId:T,primaryAssignmentEpoch:3,lastPulledAuthorityEpoch:3,manualPullConfirmedEpoch:3,requiresManualPull:false};
    await seed("devices/p",{...primary,requiresManualPull:true,manualPullConfirmedEpoch:null});await seed(live,{authority,gameState:{matchStatus:"idle"}});await deny(switchTo(U));
    await seed("devices/p",primary);
    const game={matchStatus:"finished",matchFinished:true,prematch:{tournamentMatchId:"m",teamAId:"a",teamBId:"b"},gamesWon:{teamA:2,teamB:0},setResults:[{teamA:15,teamB:0},{teamA:15,teamB:1}],rallyHistory:Array.from({length:150},(_,i)=>({revision:i+1,team:i%2===0?"teamA":"teamB"})),gameInitialStates:[{revision:0},{revision:75}]};await seed(live,{authority,gameState:game});await deny(switchTo(U));
    const result={tournamentId:T,resultDocumentId:"m",tournamentMatchId:"m",matchId:"m",teamAId:"a",teamBId:"b",winnerTeamId:"a",gamesWon:game.gamesWon,setResults:game.setResults,rallyHistory:game.rallyHistory,gameInitialStates:game.gameInitialStates};
    await seed(`tournaments/${T}/matchResults/m`,{...result,rallyHistory:[]});await deny(switchTo(U));
    await seed(`tournaments/${T}/matchResults/m`,{...result,gameInitialStates:[]});await deny(switchTo(U));
    await seed(`tournaments/${T}/matchResults/m`,result);await switchTo(U);assert.equal((await getDocFromServer(pointer)).data().tournamentId,U);
    // Use new guarded registration on the uninvolved tournament; decrease fails closed.
    await saveRegisteredTeam(ref,U,{action:"create",input:{player1:"One",player2:"Two",ageGroup:"Open",teamName:"Pair",address:""}});
    await deny(updateDoc(config(U),{teamCount:8,firstRound:"QF"}));await updateDoc(config(U),{name:"after registration"});
    await seed(`tournaments/${U}/matchManagement/revision`,{revision:1});await deny(updateDoc(config(U),{gameFormat:15}));
    await deny(switchTo(T,ref));await switchTo(T);assert.equal((await getDocFromServer(pointer)).data().tournamentId,T);
    // Pointer-only legacy match evidence cannot be discarded to bypass safety.
    await seed("appConfig/activeTournament",{tournamentId:L,liveMatch:{matchStatus:"live"}});await deny(switchTo(L));await deny(switchTo(U));
    await seed(`tournaments/${L}/live/current`,{gameState:{matchStatus:"idle"}});await switchTo(U);
  } finally{await Promise.all(dbs.map(terminate));await Promise.all(apps.map(deleteApp));}
});
