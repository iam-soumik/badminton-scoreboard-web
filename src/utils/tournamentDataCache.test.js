import { startReview } from "./startReview.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createTournamentDataCache, ALL_TOURNAMENT_DATA, TEAM_DATA, compactResult, tournamentDataReady } from "./tournamentDataCache.js";
import { getConfirmedPrematchOptions, getPrematchPayload, isPreparedMatchEligible } from "./prematchData.js";
import { watchActiveTournament } from "./activeTournamentSubscription.js";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { buildMatchResultPayload } from "./utility.js";
import { createLatestStateSync } from "./latestStateSync.js";

const tournament = { id: "A", firstRound: "SF", gameFormat: 15, _serverVerified: true };
const teams = ["a","b","c","d"].map(id => ({ id, teamName: id.toUpperCase(), players: [id+"1",id+"2"] }));
const matches = [
  { id: "sf2", label: "SF2", round: "SF", teamAId: "c", teamBId: "d" },
  { id: "sf1", label: "SF1", round: "SF", teamAId: "a", teamBId: "b" },
  { id: "final", label: "Final", round: "F", teamAId: "a", teamBId: "c" }
];
const result = (id, winner) => ({ id, matchId: id, round: "SF", winnerTeamId: winner });
const wins = [result("sf1","b"), result("sf2","d")];

function fixture() {
  const calls = [], stopped = [];
  const cache = createTournamentDataCache({ listen(id, kind, receive, error) {
    const call = { id, kind, receive, error }; calls.push(call);
    return () => stopped.push(call);
  }});
  function active(id, kind) { return calls.findLast(x => x.id === id && x.kind === kind && !stopped.includes(x)); }
  function emit(kind, records, verified = true, id = "A") { active(id,kind).receive({ records, verified }); }
  function seed(id = "A", resultList = []) { emit("teams", teams, true, id); emit("matches",matches,true,id); emit("results", resultList,true,id); }
  const acquire = (id = "A", kinds = ALL_TOURNAMENT_DATA) => cache.acquire(id,kinds);
  return { cache, calls, stopped, active, emit, seed, acquire, data: (id = "A") => cache.read(id), options: () => getConfirmedPrematchOptions(cache.read("A"),tournament) };
}

function ready() { const f = fixture(); f.acquire(); f.seed(); return f; }

test("7 cold cache distinguishes unloaded, loading and ready", () => {
  const f = fixture(); assert.equal(f.data().teams.status,"not-loaded"); f.acquire();
  assert.equal(f.data().teams.status,"loading"); assert.equal(f.calls.length,3); f.seed(); assert.ok(tournamentDataReady(f.data()));
});
test("7 concurrent consumers coalesce all three collection subscriptions", () => {
  const f = fixture(), a = f.acquire(), b = f.acquire(); f.seed();
  assert.equal(f.calls.length,3); a(); assert.equal(f.stopped.length,0); b(); assert.equal(f.stopped.length,3);
});
test("7 Team Registration and Match Creator share exactly one team subscription", () => {
  const f = fixture(), a = f.acquire("A",TEAM_DATA), b = f.acquire(); assert.equal(f.calls.length,3);
  b(); assert.equal(f.stopped.length,2); a(); assert.equal(f.stopped.length,3);
});
test("7 repeated Prematch and match selections incur no new subscription", () => {
  const f = ready(); for(let i=0;i<50;i++){ assert.equal(f.options().length,2); assert.equal(getPrematchPayload(f.data(),tournament,"sf1").teamA.players[0],"a1"); }
  assert.equal(f.calls.length,3);
});
test("7 match selection sorts rounds and resolves teams and format without point reads", () => {
  const f=ready(); assert.deepEqual(f.options().map(m=>m.id),["sf1","sf2"]);
  f.emit("matches",matches.map(m=>m.id==="sf1"?{...m,gameFormat:21}:m));
  assert.equal(getPrematchPayload(f.data(),tournament,"sf1").gameFormat,21);
  assert.equal(getPrematchPayload(f.data(),tournament,"sf2").gameFormat,15);
});
test("7 unverified initial SDK cache cannot authorize matches", () => {
  const f=fixture(); f.acquire(); f.emit("teams",teams,false); f.emit("matches",matches,false); f.emit("results",[],false); assert.deepEqual(f.options(),[]);
});
test("7 cached or pending snapshots retain prior verified records but block starts", () => {
  const f=ready(); f.emit("results",wins,false); assert.deepEqual(f.data().results.records,[]); assert.deepEqual(f.options(),[]);
  f.emit("results",[]); assert.equal(f.options().length,2);
});
test("7 missing acknowledgement of any collection or config blocks selection", () => {
  const f=ready(); assert.deepEqual(getConfirmedPrematchOptions(f.data(),{...tournament,_serverVerified:false}),[]);
  f.emit("teams",teams,false); assert.equal(getPrematchPayload(f.data(),tournament,"sf1"),null);
});
test("7 offline scoring preserves engine state while reconnect revalidates cache", () => {
  const f=ready(), e=createScoringEngine(); e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1")); e.startMatch();
  f.emit("teams",[],false); f.emit("matches",[],false); f.emit("results",[],false); e.addPoint("left"); assert.equal(e.getState().rallyHistory.length,1);
  f.seed(); assert.equal(e.getState().rallyHistory.length,1); assert.equal(f.calls.length,3);
});
test("7 stale team roster blocks prepared start, then reselection uses edited roster", () => {
  const f=ready(), e=createScoringEngine(); e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1"));
  assert.ok(isPreparedMatchEligible(f.data(),tournament,e.getState()));
  f.emit("teams",teams.map(t=>t.id==="a"?{...t,players:["new","a2"]}:t));
  assert.equal(isPreparedMatchEligible(f.data(),tournament,e.getState()),false);
  e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1")); assert.ok(isPreparedMatchEligible(f.data(),tournament,e.getState()));
});
test("7 prepared side and player swaps remain eligible", () => {
  const f=ready(), e=createScoringEngine(); e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1"));
  e.swapTeams(); assert.ok(isPreparedMatchEligible(f.data(),tournament,e.getState()));
});
test("7 remote team deletion or invalid roster blocks affected match", () => {
  const f=ready(); f.emit("teams",teams.filter(t=>t.id!=="a")); assert.deepEqual(f.options().map(x=>x.id),["sf2"]);
  f.emit("teams",teams.map(t=>t.id==="c"?{...t,players:[]}:t)); assert.deepEqual(f.options().map(x=>x.id),["sf1"]);
});
test("7 remote schedule create, edit, deletion become visible without reload", () => {
  const f=ready(); f.emit("matches",[]); assert.deepEqual(f.options(),[]);
  f.emit("matches",[matches[1]]); assert.equal(f.options()[0].id,"sf1");
  f.emit("matches",[{...matches[1],teamAId:"d"}]); assert.equal(getPrematchPayload(f.data(),tournament,"sf1").teamAId,"d");
});
test("7 local team write acknowledgment waits for corresponding snapshot", () => {
  const f=ready(), a={...teams[0],teamName:"Updated"}; f.cache.expect("A","teams","a",a); assert.deepEqual(f.options(),[]);
  f.emit("teams",teams); assert.equal(f.data().teams.status,"stale");
  f.emit("teams",[a,...teams.slice(1)]); assert.equal(getPrematchPayload(f.data(),tournament,"sf1").teamA.name,"Updated");
});
test("7 acknowledged schedule delete blocks stale selection until deletion observed", () => {
  const f=ready(); f.cache.expect("A","matches","sf1",null); assert.deepEqual(f.options(),[]);
  f.emit("matches",matches.filter(m=>m.id!=="sf1")); assert.deepEqual(f.options().map(m=>m.id),["sf2"]);
});
test("7 already delivered acknowledged write does not invalidate cache", () => {
  const f=ready(); f.emit("results",[wins[0]]); f.cache.expect("A","results","sf1",wins[0]); assert.deepEqual(f.options().map(m=>m.id),["sf2"]);
});
test("7 completion before collection acknowledgement cannot prematurely advance", () => {
  const f=ready(); f.cache.expect("A","results","sf1",wins[0]); assert.deepEqual(f.options(),[]);
  f.emit("results",[wins[0]],false); assert.deepEqual(f.options(),[]); f.emit("results",[wins[0]]); assert.deepEqual(f.options().map(m=>m.id),["sf2"]);
});
test("7 all acknowledged semifinal results gate the single Final and resolve winners", () => {
  const f=ready(); f.emit("results",[wins[0]]); assert.equal(f.options()[0].id,"sf2");
  f.cache.expect("A","results","sf2",wins[1]); assert.deepEqual(f.options(),[]); f.emit("results",wins);
  assert.deepEqual([f.options()[0].id,f.options()[0].teamAId,f.options()[0].teamBId],["final","b","d"]);
});
test("7 completed-match Undo invalidates Final until result deletion and re-completion", () => {
  const f=ready(); f.emit("results",wins); f.cache.expect("A","results","sf1",null); assert.deepEqual(f.options(),[]);
  f.emit("results",[wins[1]]); assert.equal(f.options()[0].id,"sf1"); const corrected=result("sf1","a"); f.cache.expect("A","results","sf1",corrected); f.emit("results",[corrected,wins[1]]); assert.equal(f.options()[0].teamAId,"a");
});
test("7 New Match after acknowledged completion uses same cache and immutable identity", () => {
  const f=ready(), e=createScoringEngine(); e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1")); e.startMatch();
  const point=()=>e.addPoint(e.getState().courtSides.left==="teamA"?"left":"right");
  for(let i=0;i<15;i++)point(); e.clearLastSetResult(); e.startMatch(); for(let i=0;i<15;i++)point();
  assert.equal(e.getState().matchFinished,true);
  const payload=buildMatchResultPayload(e.getState(),1), r=compactResult({...payload,id:"sf1",resultDocumentId:"sf1"});
  f.cache.expect("A","results","sf1",r); e.startNewMatch(); assert.deepEqual(f.options(),[]); f.emit("results",[r]);
  assert.equal(getPrematchPayload(f.data(),tournament,"sf2").matchId,"sf2"); assert.equal(f.calls.length,3); assert.equal(payload.rallyHistory.length,30);
});
test("7 compact permanent metadata cannot retain rally or Undo history", () => {
  const r=compactResult({...wins[0],rallyHistory:[1],history:[1],gameInitialStates:[1],setResults:[1]}); assert.deepEqual(r,wins[0]);
});
test("7 manual refresh deduplicates concurrent requests and blocks cached responses", () => {
  const f=ready(); f.cache.refresh("A"); f.cache.refresh("A"); assert.equal(f.calls.length,6); assert.equal(f.stopped.length,3); assert.deepEqual(f.options(),[]);
  f.seed(); assert.equal(f.options().length,2);
});
test("7 manual refresh revalidates intervening acknowledged remote edits safely", () => {
  const f=ready(); f.cache.expect("A","teams","a",{teamName:"Local"}); f.cache.refresh("A"); f.emit("teams",[{...teams[0],teamName:"Remote"},...teams.slice(1)]); f.emit("matches",matches); f.emit("results",[]);
  assert.equal(getPrematchPayload(f.data(),tournament,"sf1").teamA.name,"Remote");
});
test("7 failed collection read is visible and explicitly recoverable", () => {
  const f=ready(); f.active("A","teams").error(new Error("permission denied")); assert.equal(f.data().teams.error,"permission denied"); assert.deepEqual(f.options(),[]); f.cache.refresh("A"); f.seed(); assert.equal(f.options().length,2);
});
test("7 switching cancels old listeners and ignores delayed old snapshots", () => {
  const f=fixture(), stop=f.acquire(); f.seed(); const late=f.active("A","teams"); stop(); f.acquire("B"); f.seed("B"); late.receive({records:[{id:"wrong"}],verified:true});
  assert.equal(f.data("A").teams.status,"stale"); assert.deepEqual(f.data("B").teams.records,teams); assert.equal(f.stopped.length,3);
});
test("7 switching back preserves display but requires server verification", () => {
  const f=fixture(), stop=f.acquire(); f.seed(); stop(); f.acquire(); assert.equal(f.data().teams.records.length,4); assert.deepEqual(f.options(),[]); f.seed(); assert.equal(f.options().length,2);
});
test("7 bounded inactive caches evict old tournament scopes", () => {
  const f=fixture(); for(const id of ["A","B","C","D"]) { const release=f.acquire(id); release(); } assert.equal(f.cache.size(),2); assert.equal(f.data("A").teams.status,"not-loaded");
});
test("7 browser reload and new Primary use fresh isolated cache and require server confirmation", () => {
  const old=ready(), fresh=fixture(); old.emit("results",wins); fresh.acquire(); assert.equal(fresh.options().length,0); fresh.seed("A",wins); assert.equal(fresh.options()[0].id,"final");
});
test("7 viewer with no metadata lease causes zero collection reads", () => {
  const f=fixture(); const release=f.acquire(null); assert.equal(f.calls.length,0); release();
});
test("7 metadata changes cannot themselves cause new scoring revisions or sync writes", async () => {
  const f=ready(), e=createScoringEngine(); e.loadPrematchData(getPrematchPayload(f.data(),tournament,"sf1")); let writes=0;
  const sync=createLatestStateSync({write:async state=>{writes++;return {acknowledgedRevision:state.revision};}});
  await sync.enqueue(e.getState()); const initial=structuredClone(e.getState()); f.emit("results",wins); f.cache.refresh("A"); f.seed();
  assert.deepEqual(e.getState(),initial); await sync.enqueue(e.getState()); assert.equal(writes,1);
});
function pointerFixture() {
  let pointer, fail; const configs=[], output=[], stops=[];
  const close=watchActiveTournament({watchPointer(next,error){pointer=next; fail=error; return ()=>stops.push("pointer");},watchConfig(id,next,error){const c={id,next,error}; configs.push(c);return ()=>stops.push(id);},onChange:x=>output.push(x)});
  const snap=(data,verified=true)=>({data:()=>data,exists:()=>data!=null,metadata:{fromCache:!verified,hasPendingWrites:false}});
  return { pointer:(id,verified=true)=>pointer(snap(id?{tournamentId:id}:null,verified)), fail, configs, output, stops, close, snap, last:()=>output.at(-1) };
}
test("7 active config verification requires both authoritative pointer and config", () => {
  const f=pointerFixture(); f.pointer("A",false); f.configs[0].next(f.snap({gameFormat:15})); assert.equal(f.last()._serverVerified,false); f.pointer("A"); assert.equal(f.last()._serverVerified,true);
});
test("7 active config remote update needs no pointer reread or listener restart", () => {
  const f=pointerFixture(); f.pointer("A"); f.configs[0].next(f.snap({gameFormat:15})); f.configs[0].next(f.snap({gameFormat:21})); assert.equal(f.last().gameFormat,21); assert.equal(f.configs.length,1);
});
test("7 cached pointer or missing config cannot reset confirmed running tournament", () => {
  const f=pointerFixture(); f.pointer("A"); f.configs[0].next(f.snap({name:"A"})); f.pointer("B",false); assert.equal(f.last().id,"A"); assert.equal(f.last()._serverVerified,false); f.configs[0].next(f.snap(null,false)); assert.equal(f.last().id,"A");
});
test("7 confirmed switch detaches previous config and rejects queued old callback", () => {
  const f=pointerFixture(); f.pointer("A"); f.configs[0].next(f.snap({name:"A"})); f.pointer("B"); assert.equal(f.last(),undefined); f.configs[1].next(f.snap({name:"B"})); f.configs[0].next(f.snap({name:"OLD"})); assert.equal(f.last().id,"B"); assert.deepEqual(f.stops,["A"]); f.close(); assert.deepEqual(f.stops,["A","B","pointer"]);
});
for(const [teamCount, rounds] of [[16,[["PREQF",8],["QF",4],["SF",2],["F",1]]],[8,[["QF",4],["SF",2],["F",1]]]]) {
  test(`7 ${teamCount}-team bracket progression and repeated selections use three subscriptions`,()=>{
    const f=fixture(); f.acquire(); const ts=Array.from({length:teamCount},(_,i)=>({id:String(i),teamName:"T"+i,players:["P"+i,"Q"+i]}));
    f.emit("teams",ts); f.emit("results",[]); let remaining=ts.map(t=>t.id), schedule=[], results=[];
    const t={...tournament,firstRound:rounds[0][0]};
    for(const [round,count] of rounds) {
      const next=Array.from({length:count},(_,i)=>({id:round+i,label:round==="F"?"Final":(round==="PREQF"?"PQF":round)+(i+1),round,teamAId:remaining[i*2],teamBId:remaining[i*2+1]})); schedule.push(...next); f.emit("matches",schedule);
      for(const m of next){ assert.ok(getPrematchPayload(f.data(),t,m.id)); const r={id:m.id,matchId:m.id,round,winnerTeamId:m.teamAId}; f.cache.expect("A","results",m.id,r); assert.deepEqual(getConfirmedPrematchOptions(f.data(),t),[]); results.push(r); f.emit("results",[...results]); }
      remaining=next.map(m=>m.teamAId);
    }
    assert.equal(results.length,teamCount-1); assert.deepEqual(getConfirmedPrematchOptions(f.data(),t),[]); assert.equal(f.calls.length,3);
  });
}
 
// Exercise the rendered controls against the actual cache and scoring engine,
// including an event arriving between the last render and the Start click.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as utility from "./utility.js";
import * as cacheUtils from "./tournamentDataCache.js";
import * as prematchUtils from "./prematchData.js";

test("7 actual Prematch handlers select from the cache, reject stale Start and never read Firestore", () => {
  const f=ready(), e=createScoringEngine(), actions=[];
  const source=readFileSync(new URL("../components/PrematchPanel.jsx",import.meta.url),"utf8");
  const code=transformSync(source,{loader:"jsx",jsx:"automatic",format:"cjs"}).code;
  const require=createRequire(new URL("../components/PrematchPanel.jsx", import.meta.url)), module={exports:{}};
  const dispatch=action=>{actions.push(action.type); if(action.type==="load") e.loadPrematchData(action.payload); if(action.type==="start") e.startMatch();};
  const mockRequire=name=>{
    if(name==="react") return {useState:value=>[value,()=>{}]};
    if(name==="react-redux") return {useDispatch:()=>dispatch,useStore:()=>({getState:()=>({game:e.getState()})})};
    if(name==="../utils/tournament") return {useActiveTournament:()=>tournament};
    if(name==="../redux/gameSlice") return {loadPrematch:payload=>({type:"load",payload}),startMatch:()=>({type:"start"}),setFirstServerTeam:()=>({}),swapTeams:()=>({})};
    if(name==="../utils/utility") return utility;
    if(name==="../utils/tournamentDataCache") return cacheUtils;
    if(name==="../utils/prematchData") return prematchUtils;
    if(name==="./GuideHelp.js") return require("../components/GuideHelp.js");
    if(name.startsWith("firebase")) throw new Error("Unexpected Firestore dependency in Prematch");
    return require(name);
  };
  new Function("require","module","exports",code)(mockRequire,module,module.exports);
  let reviewed = false;
  const render=(allowed=true)=>{const wrapper=module.exports.default({game:e.getState(),canManageMatch:allowed,onStartGame:()=>{reviewed=true;},tournamentData:{cache:f.cache,data:f.data()}}); return wrapper.type(wrapper.props);};
  const find=(node,predicate)=>{
    if(Array.isArray(node)) return node.map(n=>find(n,predicate)).find(Boolean);
    if(!node || typeof node!=="object") return null;
    return predicate(node)?node:find(node.props?.children,predicate);
  };
  const previous=globalThis.window;
  globalThis.window={confirm:()=>true};
  try {
    const select=find(render(),n=>n.type==="select");
    select.props.onChange({target:{value:"sf1"}}); assert.deepEqual(actions,["load"]);
    let start=find(render(),n=>n.props?.className==="start-match-btn"); assert.ok(start);
    f.emit("teams",teams,false); start.props.onClick(); assert.deepEqual(actions,["load"]);
    assert.equal(reviewed,false);
    f.seed(); start=find(render(false),n=>n.props?.className==="start-match-btn"); assert.ok(start.props.disabled); start.props.onClick(); assert.deepEqual(actions,["load"]);
    assert.equal(reviewed,false);
    start=find(render(),n=>n.props?.className==="start-match-btn"); start.props.onClick();
    assert.equal(reviewed,true);
    assert.deepEqual(actions,["load"]);
    assert.equal(e.getState().started,false);
    const reviewModule={exports:{}};
    const jsx=readFileSync(new URL("../components/MatchReview.jsx",import.meta.url),"utf8");
    const reviewCode=transformSync(jsx,{loader:"jsx",jsx:"automatic",format:"cjs"}).code;
    let checked=false;
    const react={useEffect:()=>{},useRef:value=>({current:value}),useState:()=>[checked,value=>{checked=value;}]};
    new Function("require","module","exports",reviewCode)(name=>name==="react"?react:
      name.endsWith(".css")?{}:mockRequire(name),reviewModule,reviewModule.exports);
    const popup=()=>reviewModule.exports.default({details:startReview(e.getState(),tournament,f.data()),
      onConfirm:()=>dispatch({type:"start"})});
    find(popup(),n=>n.type==="input").props.onChange({target:{checked:true}});
    find(popup(),n=>n.props?.children==="Confirm & Start").props.onClick();
    assert.deepEqual(actions,["load","start"]); assert.equal(f.calls.length,3);
  } finally { if(previous===undefined) delete globalThis.window; else globalThis.window=previous; }
});
