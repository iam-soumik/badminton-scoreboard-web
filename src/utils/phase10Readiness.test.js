import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { READINESS, canAccessReadiness, validateTournamentReadiness, validateDeviceReadiness, heartbeatDescription, overallReadiness } from "./tournamentReadiness.js";
import { createReadinessVerifier } from "./readinessVerification.js";
import { CHECKLIST, checklistKey, loadChecklist, saveChecklist, QUOTA_ESTIMATES, QUOTA_LIMITS } from "./readinessPlanning.js";
import { createGuideAccess, permittedGuideSections } from "./guideAccess.js";
import { permissionsFor } from "./rolePolicy.js";
import { GuideAccessContext } from "./guideContext.js";
import { getSelectableMatches } from "./utility.js";

const R = READINESS;
const tournament = { id: "t", name: "Test tournament", teamCount: 4, gameFormat: 15, firstRound: "SF", _serverVerified: true };
const teams = ["a","b","c","d"].map(id => ({ id, teamName: id, players: [id + "1", id + "2"] }));
const sf1 = { id: "sf1", label: "SF1", round: "SF", teamAId: "a", teamBId: "b", gameFormat: 15 };
const sf2 = { id: "sf2", label: "SF2", round: "SF", teamAId: "c", teamBId: "d", gameFormat: 15 };
const final = { id: "final", label: "Final", round: "F", teamAId: "a", teamBId: "c", gameFormat: 15 };
const winner = (match, id) => ({ id: match.id, resultDocumentId: match.id, matchId: match.id, tournamentMatchId: match.id, round: match.round, matchLabel: match.label, teamAId: match.teamAId, teamBId: match.teamBId, winnerTeamId: id, winner: id, tournamentId: "t" });
const snap = (patch = {}) => ({ tournamentId: "t", status: "ready", teams, matches: [sf1,sf2], results: [], canonical: [], ...patch });
const check = (report, id) => report.checks.find(c => c.id === id);
const validate = (s = snap(), t = tournament) => validateTournamentReadiness(t, s);
const source = p => readFileSync(new URL(p, import.meta.url), "utf8");
const primary = { id: "p", userId: "ref", nickName: "Court phone", mode: "primary", authorityEpoch: 3, primaryAssignmentEpoch: 3, lastPulledAuthorityEpoch: 3, manualPullConfirmedEpoch: 3, authorityTournamentId: "t", requiresManualPull: false, lastHeartbeat: 1000 };
const standby = { id: "s", userId: "reserve", mode: "standby", lastHeartbeat: 1000 };
const projector = { id: "j", userId: "view", mode: "projector" };
const authority = { deviceId: "p", epoch: 3, tournamentId: "t" };
const accounts = new Map([["ref", { roles: ["referee"] }], ["reserve", { roles: ["referee"] }], ["view", { roles: ["viewer"] }], ["admin", { roles: ["admin"] }]]);
const live = { tournamentId: "t", verified: true, data: { authority, tournamentId: "t" } };
const roster = (patch = {}) => validateDeviceReadiness({ tournament, snapshot: snap({ live }), devices: [primary, standby, projector], devicesVerified: true, accountsByUid: accounts, now: 999999, ...patch });

test("Phase 10: existing account permissions restrict readiness to Admin or Admin+Referee", () => {
  for (const roles of [["admin"], ["admin","referee"]]) assert.equal(canAccessReadiness(permissionsFor(roles)), true);
  for (const roles of [[],["referee"],["viewer"]]) assert.equal(canAccessReadiness(permissionsFor(roles)), false);
  assert.equal(canAccessReadiness(null), false);
  assert.match(source("../App.jsx"), /<AdminPanel[^>]*permissions=\{permissions\}/);
  assert.match(source("../pages/AdminPanel.jsx"), /tab === "Readiness" && canAccessReadiness\(permissions\)/);
});
test("valid four-team bracket uses actual eligible match selector and actual counts", () => {
  const result = validate();
  assert.equal(check(result,"configuration").status,R.ready); assert.equal(check(result,"teams").status,R.ready); assert.equal(check(result,"matches").status,R.ready);
  assert.deepEqual(result.summary,{teamCount:4,matchCount:2,completed:0,advanced:0,pending:2,round:"SF",eligible:getSelectableMatches([sf1,sf2],[],teams,"SF").length});
});
test("other supported formats and starting rounds including 32-team SUPER32 and two-team Final", () => {
  for (const [teamCount, firstRound, gameFormat] of [[2,"F",21],[8,"QF",15],[16,"PREQF",21],[32,"SUPER32",15]]) assert.equal(check(validate(null,{...tournament,teamCount,firstRound,gameFormat}),"configuration").status,R.ready);
  assert.equal(check(validate(null,{...tournament,teamCount:32,firstRound:"PREQF"}),"configuration").status,R.blocking);
});
test("target outdoor and semi-indoor complete brackets validate without hardcoded identities or false blockers", () => {
  for (const [size, first, rounds] of [[16,"PREQF",["PREQF","QF","SF","F"]],[8,"QF",["QF","SF","F"]]]) {
    const registered=Array.from({length:size},(_,i)=>({id:"team"+i,teamName:"Team "+i,players:["P"+i+"a","P"+i+"b"]}));
    let advancing=registered.map(t=>t.id);const matches=[],results=[];
    for(const round of rounds){const next=[];for(let i=0;i<advancing.length;i+=2){const seq=i/2+1, m={id:round+"-"+seq,label:round==="F"?"Final":(round==="PREQF"?"PQF":round)+seq,round,teamAId:advancing[i],teamBId:advancing[i+1],gameFormat:15};matches.push(m);results.push(winner(m,m.teamAId));next.push(m.teamAId);}advancing=next;}
    const report=validate(snap({teams:registered,matches,results,canonical:results}),{...tournament,teamCount:size,firstRound:first});
    assert.equal(report.summary.matchCount,size-1);assert.equal(report.summary.completed,size-1);assert.equal(report.summary.pending,0);assert.equal(report.summary.eligible,0);
    assert.ok(report.checks.every(c=>c.status===R.ready),JSON.stringify(report.checks));
  }
});
test("missing, cached, invalid or incomplete configuration cannot establish readiness", () => {
  assert.equal(check(validate(null,null),"configuration").status,R.blocking);
  assert.equal(check(validate(null,{...tournament,_serverVerified:false}),"configuration").status,R.unknown);
  assert.equal(check(validate(null,{...tournament,gameFormat:30}),"configuration").status,R.blocking);
  assert.equal(check(validate(snap({teams:teams.slice(0,2),matches:[sf1]})),"teams").status,R.warning);
  assert.equal(check(validate(snap({matches:[sf1]})),"matches").status,R.warning);
  assert.equal(check(validate(snap({matches:[]})),"progression").status,R.warning);
});
test("invalid team identities, whitespace players and reversed duplicate pairs are blocking", () => {
  assert.equal(check(validate(snap({teams:[...teams.slice(0,3),{id:"d",teamName:"D",players:[" ","d2"]}]})),"teams").status,R.blocking);
  assert.equal(check(validate(snap({teams:[...teams.slice(0,3),{id:"d",teamName:"D",players:["a2","a1"]}]})),"teams").status,R.blocking);
});
test("duplicate Final and duplicate match slot detected even with immutable distinct IDs", () => {
  const result=validate(snap({matches:[sf1,sf2,final,{...final,id:"other"}]}));
  assert.equal(check(result,"matches").status,R.blocking); assert.match(check(result,"matches").detail,/Conflicting Final/);
});
test("invalid participant, duplicate team assignment and foreign match scope are blocking", () => {
  for (const wrong of [{...sf2,teamAId:"missing"},{...sf2,teamAId:"a"},{...sf2,tournamentId:"another"},{...sf2,label:"QF2"}]) assert.equal(check(validate(snap({matches:[sf1,wrong]})),"matches").status,R.blocking);
});
test("later round invalid winner dependency and Final slot mismatch detected", () => {
  const results=[winner(sf1,"a"),winner(sf2,"c")];
  assert.equal(check(validate(snap({matches:[sf1,sf2,{...final,teamAId:"b"}],results,canonical:results})),"dependencies").status,R.blocking);
  assert.equal(check(validate(snap({matches:[sf1,sf2,{...final,teamAId:"c",teamBId:"a"}],results,canonical:results})),"dependencies").status,R.blocking);
});
test("actual Final advancement, confirmed results and supported bye are not falsely blocked", () => {
  const a={...sf1,bye:true,teamBId:""}, results=[winner(sf2,"c")];
  const result=validate(snap({matches:[a,sf2,final],results,canonical:results}));
  assert.equal(check(result,"dependencies").status,R.ready); assert.equal(check(result,"results").status,R.ready);
  assert.equal(result.summary.advanced,1); assert.equal(result.summary.completed,2); assert.equal(result.summary.pending,1); assert.equal(result.summary.eligible,getSelectableMatches([a,sf2,final],results,teams,"SF").length); assert.equal(result.summary.round,"F");
});
test("permanent results must agree with summaries, winners and immutable identities", () => {
  const r=winner(sf1,"a");
  assert.equal(check(validate(snap({results:[r],canonical:[r]})),"results").status,R.ready);
  for (const invalid of [snap({results:[r]}),snap({canonical:[r]}),snap({results:[r],canonical:[{...r,winnerTeamId:"b"}]}),snap({results:[r],canonical:[{...r,tournamentId:"other"}]})]) assert.equal(check(validate(invalid),"results").status,R.blocking);
  const legacy={...r,id:"match_1",resultDocumentId:undefined,matchId:undefined,tournamentMatchId:undefined};
  assert.equal(check(validate(snap({results:[legacy],canonical:[legacy]})),"results").status,R.unknown);
});
test("missing server-verified scan or switched tournament never displays old bracket counts", () => {
  for (const s of [null,snap({status:"error"}),snap({tournamentId:"old"})]) {const result=validate(s);assert.equal(result.summary.teamCount,null);assert.equal(check(result,"bracket").status,R.unknown);}
});
test("Primary account, exact authority epoch and mandatory Pull verified together", () => {
  const result=roster(); for (const id of ["primary","authority","pull","standby","projector"]) assert.equal(check(result,id).status,R.ready);
  assert.equal(result.standby[0].id,"s"); assert.equal(result.projectors[0].id,"j");
  assert.equal(check(roster({devices:[standby,projector]}),"primary").status,R.blocking);
  assert.equal(check(roster({snapshot:snap({live:{...live,data:{authority:{...authority,epoch:4}}}})}),"authority").status,R.blocking);
  assert.equal(check(roster({devices:[{...primary,requiresManualPull:true,manualPullConfirmedEpoch:null},standby]}),"pull").status,R.blocking);
});
test("invalid, disabled and revoked Referee accounts cannot be declared ready", () => {
  for (const account of [{roles:["admin"]},{roles:["referee"],disabled:true},{roles:["referee"],refereeRevokedAt:{seconds:1,nanoseconds:1}},undefined]) {
    const directory=new Map(accounts); directory.set("ref",account);
    assert.equal(check(roster({accountsByUid:directory}),"primary").status,R.blocking);assert.equal(check(roster({accountsByUid:directory}),"pull").status,R.unknown);
  }
});
test("Standby eligibility does not treat stale heartbeat as disconnection or permit Admin/viewer-only accounts", () => {
  const result=roster({devices:[primary,standby,{...standby,id:"no",userId:"admin"},{...standby,id:"v",userId:"view"},projector]});
  assert.deepEqual(result.standby.map(d=>d.id),["s"]);assert.match(result.standby[0].heartbeat,/Stale.*physical availability not established/);
  assert.match(heartbeatDescription(null),/unknown/);assert.match(heartbeatDescription(1000,2000),/Recent.*physical availability not established/);
  assert.equal(check(roster({accountsByUid:null}),"standby").status,R.unknown);
});
test("remote IndexedDB, physical availability and overall status never become automatically ready", () => {
  const result=roster(); assert.equal(check(result,"remote-recovery").status,R.unknown);assert.equal(check(result,"physical").status,R.manual);assert.equal(overallReadiness(result.checks),R.unknown);
  assert.equal(overallReadiness([{status:R.ready},{status:R.blocking},{status:R.unknown}]),R.blocking);
  assert.equal(overallReadiness([{status:R.ready},{status:R.manual}]),R.manual);
  assert.equal(overallReadiness([{status:R.ready}]),R.ready);
});
test("audio assignment and result safety are advisory and depend on scoped server match", () => {
  const game={matchStatus:"live",prematch:{tournamentMatchId:"sf1"},tournamentMatchNumber:1};
  const assignment={deviceId:"j",tournamentId:"t",mode:"projector",scope:JSON.stringify([1,"sf1",null])};
  const result=roster({snapshot:snap({live:{...live,data:{authority,gameState:game,audioAssignment:assignment}}})});
  assert.equal(check(result,"audio").status,R.manual);assert.equal(check(result,"safety").status,R.warning);
  assert.equal(check(roster({snapshot:snap({live:{...live,data:{authority,gameState:game,audioAssignment:{...assignment,scope:"wrong"}}}})}),"audio").status,R.manual);
});
const metadata={fromCache:false,hasPendingWrites:false};
const doc=(id,data)=>({id,metadata,data:()=>data});
const query=items=>({metadata,docs:items});
function fixture() {
  const states=[],calls=[];
  const verifier=createReadinessVerifier({publish:s=>states.push(s),now:()=>123});
  const argumentsFor={tournamentId:"t",allowed:true,readCollection:async(id,path)=>{calls.push([id,path]);return query([doc("one",{matchId:"one",rallyHistory:["private"]})]);},readLive:async()=>{calls.push("live");return {...live,data:{...live.data,gameState:{matchStatus:"live",prematch:{tournamentMatchId:"one",teamA:{name:"PRIVATE"}},rallyHistory:["private"]}}};},readPointer:async()=>{calls.push("pointer");return doc("active",{tournamentId:"t"});}};
  return {verifier,states,calls,argumentsFor};
}
test("explicit readiness verifier does exactly four scoped one-shot queries, existing live read, pointer read and strips history",async()=>{
  const f=fixture();assert.deepEqual(f.calls,[]);const result=await f.verifier.run(f.argumentsFor);
  assert.equal(result.verifiedAt,123);assert.deepEqual(f.calls,[["t","teams"],["t","tournamentMatches"],["t","resultSummaries"],["t","matchResults"],"live","pointer"]);assert.equal(result.canonical[0].rallyHistory,undefined);assert.equal(result.results[0].rallyHistory,undefined);assert.equal(result.live.data.gameState.rallyHistory,undefined);assert.equal(result.live.data.gameState.prematch.teamA,undefined);assert.equal(result.live.data.gameState.prematch.tournamentMatchId,"one");
});
test("readiness verifier refuses unauthorized invocation and cached, pending, denied or cross-tournament data",async()=>{
  const f=fixture();await f.verifier.run({...f.argumentsFor,allowed:false});assert.equal(f.calls.length,0);
  for (const patch of [{readCollection:async()=>({...query([]),metadata:{fromCache:true,hasPendingWrites:false}})},{readCollection:async()=>query([{...doc("a",{}),metadata:{fromCache:false,hasPendingWrites:true}}])},{readCollection:async()=>{throw Error("permission-denied");}},{readPointer:async()=>doc("active",{tournamentId:"other"})},{readLive:async()=>({...live,tournamentId:"other"})}]) {
    assert.equal(await f.verifier.run({...f.argumentsFor,...patch}),null);assert.equal(f.states.at(-1).status,"error");assert.equal(f.states.at(-1).teams,undefined);
  }
});
test("duplicate clicks and canceled or superseded requests cannot publish across tournament switch",async()=>{
  const f=fixture();let release;const waiting=new Promise(resolve=>release=resolve);
  const inFlight=f.verifier.run({...f.argumentsFor,readLive:()=>waiting});assert.equal(await f.verifier.run(f.argumentsFor),null);
  f.verifier.cancel();const current=await f.verifier.run({...f.argumentsFor,tournamentId:"other",readLive:async()=>({...live,tournamentId:"other",data:{tournamentId:"other"}}),readPointer:async()=>doc("active",{tournamentId:"other"})});
  assert.equal(current.tournamentId,"other");release(live);assert.equal(await inFlight,null);assert.equal(f.states.at(-1).tournamentId,"other");
});
test("local checklist never automatically confirms physical tests; account/tournament/project/build isolated",()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const scope={uid:"a",projectId:"demo",tournamentId:"t",build:"b"};assert.deepEqual(loadChecklist(storage,scope),{});assert.equal(values.size,0);assert.equal(CHECKLIST.length,16);
  assert.equal(saveChecklist(storage,scope,{"primary-charge":true,"audio":"true",fake:true}),true);assert.deepEqual(loadChecklist(storage,scope),{"primary-charge":true});
  for(const change of [{uid:"b"},{tournamentId:"other"},{projectId:"other"},{build:"next"}]){assert.notEqual(checklistKey(scope),checklistKey({...scope,...change}));assert.deepEqual(loadChecklist(storage,{...scope,...change}),{});}
  assert.equal(saveChecklist({setItem(){throw Error("storage blocked");}},scope,{}),false);assert.deepEqual(loadChecklist({getItem(){throw Error("storage blocked");}},scope),{});
});
test("officially verified quota limits and Phase 8B estimates are exact; no remaining-usage measurement",()=>{
  assert.deepEqual(QUOTA_LIMITS,{reads:50000,writes:20000,deletes:20000});assert.deepEqual(QUOTA_ESTIMATES.map(r=>r.reads),[21896,41168,12162,21068]);
  assert.equal(QUOTA_ESTIMATES[0].reads+QUOTA_ESTIMATES[2].reads,34058);assert.equal(QUOTA_ESTIMATES[1].reads+QUOTA_ESTIMATES[3].reads,62236);
});
function loadComponent(){
  const url=new URL("../components/TournamentReadiness.jsx",import.meta.url), require=createRequire(url), module={exports:{}};
  const code=transformSync(readFileSync(url,"utf8"),{loader:"jsx",jsx:"automatic",format:"cjs"}).code;
  new Function("require","module","exports",code)(name=>name==="../firebase/firebase"?{db:{},app:{options:{projectId:"demo-exclusively-local"}}}:name==="../utils/tournament"?{ACTIVE_TOURNAMENT_DOC:["appConfig","activeTournament"],tournamentCollection(){assert.fail("No automatic query");}}:name==="firebase/firestore"?{doc(){assert.fail("No automatic read");},getDocFromServer(){assert.fail("No automatic read");},getDocsFromServer(){assert.fail("No automatic query");}}:require(name),module,module.exports);return module.exports.default;
}
const props={uid:"admin",tournament,canVerify:true,devices:[primary,standby,projector],devicesVerified:true,accountsByUid:accounts,refreshLive(){assert.fail("No automatic live read");},navigate(){},selectTab(){}};
test("actual React readiness dashboard is absent for Referee/Viewer and visible for approved Admin",()=>{
  const Dashboard=loadComponent();for(const roles of [[],["referee"],["viewer"]])assert.equal(renderToStaticMarkup(createElement(Dashboard,{...props,permissions:permissionsFor(roles)})),"");
  const markup=renderToStaticMarkup(createElement(GuideAccessContext.Provider,{value:createGuideAccess(["admin"],"standby")},createElement(Dashboard,{...props,permissions:permissionsFor(["admin"])})));
  assert.match(markup,/Run Readiness Check/);assert.match(markup,/No successful readiness check/);assert.match(markup,/Not actual consumption or remaining quota/);assert.match(markup,/41,168 estimated reads/);assert.match(markup,/0\/16 manually confirmed/);assert.doesNotMatch(markup,/checked=""/);assert.match(markup,/remote IndexedDB|another device/i);
});
test("readiness and quota emergency guide topics preserve role/mode boundaries",()=>{
  const ids=(roles,mode)=>permittedGuideSections(createGuideAccess(roles,mode)).map(s=>s.id);
  for(const role of ["referee","viewer"]){assert.ok(!ids([role],"standby").includes("admin-readiness"));assert.ok(!ids([role],"standby").includes("admin-quota-emergency"));}
  assert.ok(ids(["admin"],"standby").includes("admin-quota-emergency"));assert.ok(ids(["referee"],"primary").includes("primary-cloud-unavailable"));assert.ok(!ids(["referee"],"standby").includes("primary-cloud-unavailable"));
});
test("readiness adds no automatic subscriptions, rally writes, cache leases, polling or scoring gates",()=>{
  for(const f of ["../components/TournamentReadiness.jsx","./readinessVerification.js","./readinessPlanning.js","./tournamentReadiness.js"])assert.doesNotMatch(source(f),/\b(onSnapshot|setInterval|setTimeout|setDoc|updateDoc|runTransaction|useTournamentData|acquire)\s*\(/);
  const panel=source("../pages/AdminPanel.jsx");assert.match(panel,/if \(canVerify && tab !== "Readiness"\) void refreshLive\(\)/);assert.equal((panel.match(/\bonSnapshot\s*\(/g)||[]).length,1);
  assert.doesNotMatch(source("../pages/ScoreboardScreen.jsx"),/tournamentReadiness|ReadinessContent|readinessVerification/);
});

test("10N local audio has no Admin route unless legacy cleanup is needed", () => {
  const audio = check(roster(), "audio");
  assert.equal(audio.status, R.manual);
  assert.equal(audio.target, undefined);
  assert.match(audio.action, /Scoreboard or Projector Display.*Test Audio/);
  const legacy = roster({snapshot:snap({live:{...live,data:{authority,audioAssignment:{deviceId:"old"}}}})});
  assert.equal(check(legacy,"audio").target, "Devices");
});
