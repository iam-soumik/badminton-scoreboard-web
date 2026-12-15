import { test, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, collection, getDocFromServer, getDocsFromServer, terminate } from "firebase/firestore";
import { createReadinessVerifier } from "../src/utils/readinessVerification.js";
import { createAdminLiveVerifier } from "../src/utils/adminLiveVerification.js";
import { validateTournamentReadiness, READINESS } from "../src/utils/tournamentReadiness.js";
import { canAccessReadiness } from "../src/utils/tournamentReadiness.js";
import { permissionsFor } from "../src/utils/rolePolicy.js";

// Local-only mock accounts, same isolated endpoint guard as the security suite.
const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
if (!endpoint || !/^(127\.0\.0\.1|localhost):18080$/.test(endpoint)) throw new Error("Local Firestore emulator required; refusing remote target.");
const project = "demo-badminton-security-tests", [host,port] = endpoint.split(":"), clients = [];
function client(uid) { const app=initializeApp({projectId:project},`readiness-${uid}`), db=getFirestore(app); connectFirestoreEmulator(db,host,Number(port),{mockUserToken:{sub:uid,firebase:{sign_in_provider:"password"}}}); clients.push({app,db});return db; }
const admin=client("readiness-admin"), viewer=client("readiness-viewer"), ref=client("readiness-ref");
const enc=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:typeof v==="object"?{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
async function seed(path,value){const response=await fetch(`http://${endpoint}/v1/projects/${project}/databases/(default)/documents/${path}`,{method:"PATCH",headers:{Authorization:"Bearer owner","Content-Type":"application/json"},body:JSON.stringify({fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,enc(v)]))})});assert.ok(response.ok,await response.text());}
after(async()=>{await Promise.all(clients.map(c=>terminate(c.db)));await Promise.all(clients.map(c=>deleteApp(c.app)));});
test("Phase 10 real isolated SDK: authorized on-demand scan, canonical identity, Viewer denial, scope invalidation",async()=>{
  const config={name:"Readiness fixture",teamCount:4,gameFormat:15,firstRound:"SF"};
  for(const [uid,role] of [["readiness-admin","admin"],["readiness-viewer","viewer"],["readiness-ref","referee"]])await seed(`appUsers/${uid}`,{roles:[role]});
  await seed("appConfig/activeTournament",{tournamentId:"R"});await seed("tournaments/R",config);await seed("tournaments/OTHER",config);
  for(const id of ["a","b","c","d"])await seed(`tournaments/R/teams/${id}`,{teamName:id,players:[id+"1",id+"2"]});
  await seed("tournaments/OTHER/teams/x",{teamName:"Other",players:["x1","x2"]});
  const match={label:"SF1",round:"SF",teamAId:"a",teamBId:"b",gameFormat:15};
  await seed("tournaments/R/tournamentMatches/sf1",match);await seed("tournaments/R/tournamentMatches/sf2",{...match,label:"SF2",teamAId:"c",teamBId:"d"});
  const result={matchId:"sf1",tournamentMatchId:"sf1",resultDocumentId:"sf1",matchLabel:"SF1",round:"SF",teamAId:"a",teamBId:"b",winnerTeamId:"a",winner:"a",tournamentId:"R"};
  await seed("tournaments/R/matchResults/sf1",{...result,rallyHistory:["test-history"]});await seed("tournaments/R/resultSummaries/sf1",result);
  await seed("tournaments/R/live/current",{tournamentId:"R"});
  const calls=[],states=[];const verifier=createReadinessVerifier({publish:s=>states.push(s)});
  const liveVerifier=createAdminLiveVerifier({read:id=>getDocFromServer(doc(admin,"tournaments",id,"live","current")),publish:()=>{}});
  const args={tournamentId:"R",allowed:canAccessReadiness(permissionsFor(["admin"])),readCollection:(id,path)=>{calls.push(path);return getDocsFromServer(collection(admin,"tournaments",id,path));},readLive:()=>liveVerifier.verify("R"),readPointer:()=>getDocFromServer(doc(admin,"appConfig","activeTournament"))};
  const scan=await verifier.run(args);assert.equal(scan.status,"ready");assert.equal(calls.length,4);assert.deepEqual(scan.teams.map(t=>t.id).sort(),["a","b","c","d"]);assert.equal(scan.canonical[0].rallyHistory,undefined);
  const report=validateTournamentReadiness({...config,id:"R",_serverVerified:true},scan);assert.equal(report.summary.completed,1);assert.equal(report.summary.eligible,1);assert.equal(report.checks.find(c=>c.id==="results").status,READINESS.ready);
  for(const role of ["viewer","referee"])assert.equal(await verifier.run({...args,allowed:canAccessReadiness(permissionsFor([role]))}),null);assert.equal(calls.length,4);
  await assert.rejects(getDocsFromServer(collection(viewer,"tournaments","R","matchResults")),e=>e.code==="permission-denied");
  assert.equal((await getDocsFromServer(collection(ref,"tournaments","R","matchResults"))).size,1); // existing staff history read is preserved
  await seed("appConfig/activeTournament",{tournamentId:"OTHER"});assert.equal(await verifier.run(args),null);assert.equal(states.at(-1).status,"error");assert.equal(states.at(-1).teams,undefined);
});
