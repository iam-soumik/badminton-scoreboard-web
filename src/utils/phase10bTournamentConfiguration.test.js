import test from "node:test";
import assert from "node:assert/strict";
import { getStartingRound, getStartingRoundIssue, SUPPORTED_TEAM_COUNTS, ROUND_ORDER, getMatchLabels, getActiveTournamentRound, getSelectableMatches, getCompleteRoundWinners, getRoundWinnerTeams, getFinalConflict, sortTournamentMatches } from "./utility.js";
import { newTournamentBracket, createTournamentConfiguration, planTournamentConfigurationEdit, editTournamentConfiguration } from "./tournamentConfiguration.js";
import { mutateTournamentMatch } from "./matchManagementTransaction.js";
import { createTournamentDataCache } from "./tournamentDataCache.js";
import { getConfirmedPrematchOptions, getPrematchPayload } from "./prematchData.js";
import { validateTournamentReadiness, READINESS } from "./tournamentReadiness.js";

const teams = Array.from({ length: 32 }, (_, i) => ({ id: `team${i+1}`, teamName: `Team ${i+1}`, players: [`P${i+1}`, `Q${i+1}`] }));
const tournament = { id: "A", name: "32-team", teamCount: 32, firstRound: "SUPER32", gameFormat: 15, _serverVerified: true };
const legacy = { ...tournament, firstRound: "PREQF" };
const match = (round, index, a, b, format = 15) => ({ id: round === "F" ? "final" : getMatchLabels(round)[index], label: getMatchLabels(round)[index], round, teamAId: a, teamBId: b, gameFormat: format });
const result = m => ({ id: m.id, matchId: m.id, tournamentMatchId: m.id, matchLabel: m.label, round: m.round, teamAId: m.teamAId, teamBId: m.teamBId, winnerTeamId: m.teamAId, winner: teams.find(t => t.id === m.teamAId)?.teamName, winnerTeamName: teams.find(t => t.id === m.teamAId)?.teamName });
const data = (matches, results, roster = teams, status = "ready") => ({ matches: { records: matches, status }, results: { records: results, status }, teams: { records: roster, status } });

test("10B authoritative mapping covers only existing supported sizes and direct Final", () => {
  assert.deepEqual(SUPPORTED_TEAM_COUNTS, [2,4,8,16,32]);
  assert.deepEqual(SUPPORTED_TEAM_COUNTS.map(getStartingRound), ["F","SF","QF","PREQF","SUPER32"]);
  assert.equal(getStartingRound(64), null); assert.throws(() => newTournamentBracket({teamCount: 64}), /supported/);
  for (const count of SUPPORTED_TEAM_COUNTS) for (const gameFormat of [15,21]) assert.deepEqual(newTournamentBracket({teamCount: String(count), firstRound: "PREQF", gameFormat}), {teamCount:count, firstRound:getStartingRound(count), gameFormat});
  assert.deepEqual(getMatchLabels("SUPER32"), Array.from({length:16},(_,i)=>`SUPER32${i+1}`));
});

test("10B actual creation transaction derives SUPER32 and refuses to overwrite an existing tournament identity", async () => {
  const docs=new Map([["B",legacy]]),writes=[]; const transaction={get:async ref=>({exists:()=>docs.has(ref),data:()=>docs.get(ref)}),set:(ref,value)=>{writes.push(ref);docs.set(ref,value);}};
  const create=(ref,input)=>createTournamentConfiguration({transaction,ref,integrityRef:ref+"/proof",input,timestamp:123});
  assert.equal((await create("A",{name:"Outdoor",teamCount:32,firstRound:"PREQF",gameFormat:21})).firstRound,"SUPER32");
  assert.equal(docs.get("A").gameFormat,21);await assert.rejects(create("B",{teamCount:32}),/identity already exists/);
  assert.equal(docs.get("B").firstRound,"PREQF");assert.deepEqual(writes,["A","A/proof"]);assert.deepEqual(docs.get("A/proof"),{version:1});
});

function editFixture(current = legacy, {live, guard, finalSlot, history = false, count = 0, localError} = {}) {
  const docs = new Map([["A/config", {...current, configurationSafetyVersion:1}], ["B/config", { ...tournament, id: "B" }]]);
  for(const [key,value] of [["A/live",live],["A/guard",guard],["A/slot",finalSlot]]) if(value !== undefined) docs.set(key,value);
  const reads = [], writes = [], queries = [];
  const tx = {get:async key => {reads.push(key); return {exists:()=>docs.has(key),data:()=>docs.get(key)};},set:(key,patch)=>{writes.push([key,patch]);docs.set(key,{...docs.get(key),...patch});}};
  const run = (input, repairStartingRound = false, assertLocalSafe = async()=>{if(localError) throw Error(localError);}) => editTournamentConfiguration({transaction:tx, refs:{tournament:"A/config",live:"A/live",guard:"A/guard",finalSlot:"A/slot"},input,repairStartingRound,assertLocalSafe,readBracketEvidence:async()=>{queries.push("history");return history;},readTeamCount:async()=>{queries.push("teams");return count;},timestamp:1});
  return {docs,reads,writes,queries,run};
}

test("10B creation/edit mapping and explicit legacy correction preserve metadata and other tournament", async () => {
  const f = editFixture();
  await f.run({name:"Renamed",teamCount:32,firstRound:"SUPER32"});
  assert.equal(f.docs.get("A/config").firstRound,"PREQF"); assert.deepEqual(f.reads,["A/config"]); assert.deepEqual(f.queries,[]);
  await f.run({teamCount:32},true); assert.equal(f.docs.get("A/config").firstRound,"SUPER32"); assert.equal(f.docs.get("A/config").name,"Renamed"); assert.equal(f.docs.get("B/config").firstRound,"SUPER32");
  assert.deepEqual(f.queries,["history"]); assert.equal(f.writes.length,2);
  const g=editFixture({...tournament,teamCount:16,firstRound:"PREQF"}); await g.run({teamCount:32}); assert.equal(g.docs.get("A/config").firstRound,"SUPER32");
});
test("10B refuse structural change with bracket history, guard or Final reservation; no partial writes", async () => {
  for(const options of [{history:true},{guard:{revision:1}},{finalSlot:{matchId:"final"}}]){const f=editFixture(legacy,options);await assert.rejects(f.run({},true),/bracket activity/);assert.equal(f.writes.length,0);assert.equal(f.docs.get("A/config").firstRound,"PREQF");}
});
test("10B live, paused, prepared, pending sync/result, audio and local recovery block configuration change", async () => {
  for(const live of [{gameState:{matchStatus:"live"}},{gameState:{matchStatus:"paused"}},{gameState:{matchStatus:"idle",prematch:{matchId:"QF1"}}},{syncPending:true},{resultSyncStatus:"pending"},{audioAssignment:{deviceId:"x"}}]){const f=editFixture(legacy,{live});await assert.rejects(f.run({},true),live.audioAssignment ? /legacy audio assignment.*Admin Panel > Devices/ : /blocked/);assert.equal(f.writes.length,0);}
  const f=editFixture(legacy,{localError:"recovery conflict"});await assert.rejects(f.run({},true),/recovery conflict/);assert.equal(f.writes.length,0);
});
test("10B reject shrinking beneath registered team count, preserve teams; metadata and format remain scoped", async () => {
  const f=editFixture(tournament,{count:24});await assert.rejects(f.run({teamCount:16}),/registered team count/); assert.equal(f.writes.length,0);
  const g=editFixture(tournament,{guard:{revision:1}});await assert.rejects(g.run({gameFormat:21}),/bracket activity/);assert.equal(g.docs.get("A/config").gameFormat,15);assert.deepEqual(g.queries,[]);
  assert.equal(planTournamentConfigurationEdit(legacy,{firstRound:"SUPER32"}).shapeChanged,false);
});

function bracketFixture(cfg = tournament) {
  const docs = new Map([["active",{tournamentId:"A"}],["A/config",{...cfg,registrationIntegrityVersion:1}],["B/config",{...cfg,id:"B",registrationIntegrityVersion:1}],["A/proof",{version:1}],["B/proof",{version:1}]]), matches=[], results=[];
  const transact = async (input, operation = "create", scope="A") => {
    const id = input.id;
    const refs = {active:"active",tournament:`${scope}/config`,guard:`${scope}/guard`,integrity:`${scope}/proof`,finalSlot:`${scope}/slot`,match:`${scope}/matches/${id}`,result:`${scope}/results/${id}`,live:`${scope}/live`};
    const staged=[];const tx={get:async key=>({exists:()=>docs.has(key),data:()=>docs.get(key)}),set:(key,value)=>staged.push([key,value]),update:(key,value)=>staged.push([key,{...docs.get(key),...value}]),delete:key=>staged.push([key,null])};
    const changed=await mutateTournamentMatch({transaction:tx,refs,readMatches:async()=>matches,readResults:async()=>results,readTeams:async()=>teams,activeTournamentId:scope,input,operation,matchId:id,timestamp:1});
    for(const [key,value] of staged){if(value===null)docs.delete(key);else docs.set(key,value);}
    if(operation==="create") matches.push({id:changed.id,...changed.expected});
    return changed;
  };
  return {docs,matches,results,transact};
}

for (const format of [15,21]) test(`10B ${format}-point full 32-team bracket, actual match transactions and cached Prematch eligibility (31 matches)`, async () => {
  const f=bracketFixture({...tournament,gameFormat:format}); const cfg={...tournament,gameFormat:format};
  const feeds=new Map(), starts=[]; const cache=createTournamentDataCache({listen:(id,kind,receive)=>{starts.push(`${id}/${kind}`);feeds.set(`${id}/${kind}`,receive);return ()=>feeds.delete(`${id}/${kind}`);}});
  const stop=cache.acquire("A");const emit=(kind,records,verified=true)=>feeds.get(`A/${kind}`)({records:[...records],verified});emit("teams",teams);emit("matches",[]);emit("results",[]);
  let entrants=teams.map(t=>t.id);
  for(const [n,round] of ROUND_ORDER.entries()){
    assert.equal(getActiveTournamentRound(f.matches,f.results,"SUPER32"),round);
    const slots=[];for(let i=0;i<entrants.length;i+=2){const m=match(round,i/2,entrants[i],entrants[i+1],format);await f.transact(m);slots.push(m);}emit("matches",f.matches);
    assert.deepEqual(getConfirmedPrematchOptions(cache.read("A"),cfg).map(m=>m.id),slots.map(m=>m.id));
    for(const m of slots){assert.equal(getPrematchPayload(cache.read("A"),cfg,m.id).gameFormat,format); const r=result(m); f.results.push(r);cache.expect("A","results",m.id,r);assert.deepEqual(getConfirmedPrematchOptions(cache.read("A"),cfg),[]);emit("results",f.results);}
    assert.equal(getCompleteRoundWinners(round,f.matches,f.results,teams).length,16/2**n);entrants=getRoundWinnerTeams(round,f.results,f.matches,teams).map(e=>e.team.id);
  }
  assert.equal(f.matches.length,31);assert.equal(f.results.length,31);assert.deepEqual(ROUND_ORDER.map(r=>f.matches.filter(m=>m.round===r).length),[16,8,4,2,1]);assert.equal(getActiveTournamentRound(f.matches,f.results,"SUPER32"),null);assert.deepEqual(getConfirmedPrematchOptions(cache.read("A"),cfg),[]);
  assert.deepEqual(sortTournamentMatches([...f.matches].reverse()).map(m=>m.id),f.matches.map(m=>m.id));assert.equal(f.docs.get("A/slot").matchId,"final");assert.equal(getFinalConflict(f.matches,f.results),"");
  await assert.rejects(f.transact({...f.matches.at(-1),id:"another-final"}),/Final/);
  assert.equal(f.docs.has("A/matches/another-final"),false);assert.equal(starts.length,3);stop();assert.equal(feeds.size,0);
  const report=validateTournamentReadiness(cfg,{tournamentId:"A",status:"ready",teams,matches:f.matches,results:f.results,canonical:f.results});assert.equal(report.summary.matchCount,31);assert.equal(report.summary.round,null);assert.equal(report.checks.find(c=>c.id==="configuration").status,READINESS.ready); assert.equal(report.checks.find(c=>c.id==="dependencies").status,READINESS.ready);
});

test("10B uncreated or unfinished SUPER32 slots block PREQF even if some completed winners exist", async () => {
  const f=bracketFixture();const a=match("SUPER32",0,"team1","team2"),b=match("SUPER32",1,"team3","team4");await f.transact(a);await f.transact(b);f.results.push(result(a),result(b)); const future=match("PREQF",0,"team1","team3");
  assert.deepEqual(getSelectableMatches([a,b,future],f.results,teams,"SUPER32"),[]);assert.equal(getActiveTournamentRound([a,b,future],f.results,"SUPER32"),"SUPER32");await assert.rejects(f.transact(future),/previous-round/);assert.equal(f.matches.length,2);
  await assert.rejects(f.transact(future,"create","B"),/active tournament changed/);
});
test("10B explicit bye counts as its own slot and incorrect winner/duplicate slot cannot advance", () => {
  const first=Array.from({length:16},(_,i)=>match("SUPER32",i,teams[i*2].id,teams[i*2+1].id));const bye={...first[0],bye:true,teamBId:"",winnerTeamId:"team1"};first[0]=bye;const results=first.slice(1).map(result);
  assert.equal(getCompleteRoundWinners("SUPER32",first,results,teams)?.length,16); assert.equal(getRoundWinnerTeams("SUPER32",results,first,teams)[0].team.id,"team1");
  assert.equal(getCompleteRoundWinners("SUPER32",first,[...results,{...result(bye),winnerTeamId:"team99"}],teams),null);
  assert.equal(getCompleteRoundWinners("SUPER32",[...first.slice(0,-1),first[1]],results,teams),null);
  const wrong=match("PREQF",0,"team1","team4");assert.deepEqual(getSelectableMatches([...first,wrong],results,teams,"SUPER32"),[]);
});
test("10B legacy mismap is reported and blocks new match/start even with verified cache; does not mutate history", async () => {
  const a=match("PREQF",0,"team1","team2");const list=[a];assert.match(getStartingRoundIssue(legacy),/expected SUPER32/);assert.deepEqual(getConfirmedPrematchOptions(data(list,[]),legacy),[]);assert.equal(getPrematchPayload(data(list,[]),legacy,a.id),null);
  const report=validateTournamentReadiness(legacy,{tournamentId:"A",status:"ready",teams,matches:list,results:[],canonical:[]});const check=report.checks.find(c=>c.id==="configuration");assert.equal(check.status,READINESS.blocking);assert.match(check.detail,/SUPER32/);assert.deepEqual(list,[a]);
  const f=bracketFixture(legacy);await assert.rejects(f.transact(a),/expected SUPER32/);assert.equal(f.matches.length,0);
});
for(const size of [8,16]) test(`10B ${size}-team configuration and progression remain compatible`,()=>{const first=getStartingRound(size),rounds=ROUND_ORDER.slice(ROUND_ORDER.indexOf(first)),cfg={...tournament,teamCount:size,firstRound:first},roster=teams.slice(0,size);let entrants=roster.map(t=>t.id),matches=[],results=[];for(const round of rounds){const slots=[];for(let i=0;i<entrants.length;i+=2)slots.push(match(round,i/2,entrants[i],entrants[i+1]));matches.push(...slots);assert.deepEqual(getConfirmedPrematchOptions(data(matches,results,roster),cfg).map(m=>m.id),slots.map(m=>m.id));results.push(...slots.map(result));entrants=slots.map(m=>m.teamAId);}assert.equal(results.length,size-1);assert.deepEqual(getConfirmedPrematchOptions(data(matches,results,roster),cfg),[]);});


test("10G metadata-only edit of a legacy or live tournament does not read scoring state; structural safety is target-scoped and fail-closed", async()=>{
  const docs=new Map([["config",{name:"Old",teamCount:8,firstRound:"QF",gameFormat:15}],["live",{gameState:{matchStatus:"live"}}]]), reads=[], writes=[];
  const transaction={get:async key=>{reads.push(key);return{exists:()=>docs.has(key),data:()=>docs.get(key)}},set:(key,patch)=>{writes.push(patch);docs.set(key,{...docs.get(key),...patch})}};
  const edit=input=>editTournamentConfiguration({transaction,refs:{tournament:"config",live:"live",guard:"guard",finalSlot:"slot",registrationGuard:"registration"},input,timestamp:1,assertLocalSafe:async()=>{},readBracketEvidence:async()=>false,readTeamCount:async()=>0});
  await edit({name:"Renamed",date:"2027-01-01"});assert.deepEqual(reads,["config"]);assert.equal(docs.get("config").name,"Renamed");
  await assert.rejects(edit({teamCount:16}),/ongoing/);docs.set("live",{gameState:{matchStatus:"idle"}});await assert.rejects(edit({teamCount:16}),/legacy tournament/);
  docs.set("config",{...docs.get("config"),configurationSafetyVersion:1});await edit({teamCount:16}); assert.equal(docs.get("config").firstRound,"PREQF");
  docs.set("guard",{revision:1});await assert.rejects(edit({gameFormat:21}),/bracket activity/);
  assert.equal(planTournamentConfigurationEdit({name:"Missing size"},{name:"Renamed"}).shapeChanged,false);
});
