import { isDeepStrictEqual } from "node:util";
import { checkedRoster, participantReferences, pairEntries, verifyReferences, rosterPairs } from "../src/utils/registrationIntegrity.js";
import { getStartingRoundIssue, getTournamentMatchRound } from "../src/utils/utility.js";
import { getTournamentSwitchBlockReason, switchResultMatches } from "../src/utils/tournamentSwitchValidation.js";

// A trusted operator must reconstruct from a complete consistent snapshot,
// never infer completeness from the previous revision-only guards.
export function planIntegrityMigration({id,config,teams,matches,results,summaries,live,pointer,registration,bracket,slot,proof}) {
  const conflicts=[],warnings=[],writes={};
  const fail=(message)=>conflicts.push(message);
  if(!config) return {conflicts:["Tournament configuration is missing."],warnings,writes:{}};
  const cfgIssue=getStartingRoundIssue(config);
  if(cfgIssue || ![2,4,8,16,32].includes(Number(config.teamCount)))fail(cfgIssue||"Unsupported team capacity.");
  if(teams.length>Number(config.teamCount))fail(`Capacity exceeded: ${teams.length}/${config.teamCount} teams.`);
  const ids=new Set(), pairsByKey=new Map();
  for(const team of teams){
    if(!team.id||ids.has(team.id))fail(`Invalid or duplicate team ID: ${team.id}`);
    ids.add(team.id);
    try{for(const pair of pairEntries(team)){
      const key=JSON.stringify([pair.a,pair.b]), prior=pairsByKey.get(key);
      if(prior&&prior!==team.id)fail(`Duplicate player pair: team IDs ${prior}, ${team.id}.`);
      pairsByKey.set(key,team.id);
    }}catch(error){fail(`Team ${team.id}: ${error.message}`);}
  }
  const byMatch=new Map(),labels=new Set();
  for(const m of matches){
    if(!m.id||byMatch.has(m.id)||!ids.has(m.teamAId)||!ids.has(m.teamBId)||m.teamAId===m.teamBId)fail(`Match ${m.id}: missing, duplicate or unresolved participant/identity (including legacy byes).`);
    if(!["SUPER32","PREQF","QF","SF","F"].includes(m.round)||![15,21].includes(m.gameFormat)||typeof m.label!=="string")fail(`Match ${m.id}: noncanonical round/format/label; review without changing its identity.`);
    const label=m.round==="F"?"F":m.round+":"+m.label;
    if(labels.has(label))fail(`Match ${m.id}: duplicate bracket slot ${label}.`);
    labels.add(label);byMatch.set(m.id,m);
  }
  if(matches.length>31)fail("More than 31 scheduled records; inspect legacy bracket before enabling new mutations.");
  const resultMap=new Map();
  for(const r of results){
    const m=byMatch.get(r.id);
    if(!m||resultMap.has(r.id)||[r.matchId,r.tournamentMatchId,r.resultDocumentId].some(v=>v!=null&&v!==r.id)|| (r.tournamentId!=null&&r.tournamentId!==id) ||
      ![m.teamAId,m.teamBId].includes(r.teamAId)||![m.teamAId,m.teamBId].includes(r.teamBId)||r.teamAId===r.teamBId||![r.teamAId,r.teamBId].includes(r.winnerTeamId)||
      !r.gamesWon||![r.gamesWon.teamA,r.gamesWon.teamB].every(v=>Number.isInteger(v)&&v>=0&&v<=2)||Math.max(r.gamesWon.teamA,r.gamesWon.teamB)!==2||r.gamesWon.teamA===r.gamesWon.teamB||
      r.winnerTeamId!==(r.gamesWon.teamA>r.gamesWon.teamB?r.teamAId:r.teamBId))fail(`Result ${r.id}: canonical schedule/participant/winner identity cannot be verified; preserve record and resolve explicitly.`);
    resultMap.set(r.id,r);
  }
  const summaryIds=new Set();
  for(const summary of summaries){
    const r=resultMap.get(summary.id);
    if(!r||summaryIds.has(summary.id)||["teamAId","teamBId","winnerTeamId","gamesWon","setResults"].some(k=>!isDeepStrictEqual(summary[k],r[k])))fail(`Summary ${summary.id}: missing or inconsistent permanent result.`);
    summaryIds.add(summary.id);
  }
  for(const r of results)if(!summaryIds.has(r.id))warnings.push(`Result ${r.id}: no public summary; historical data left unchanged.`);
  const finals=matches.filter(m=>getTournamentMatchRound(m)==="F");
  if(finals.length>1||slot&&(finals.length!==1||slot.matchId!==finals[0].id))fail("Final reservation conflicts with the scheduled Final; verify before migration.");
  const activeData=pointer?.tournamentId===id?pointer:{};
  const block=getTournamentSwitchBlockReason({liveData:live,activeData});
  if(block)fail(block);
  const game=live?.gameState||activeData.liveMatch;
  const loaded=game?.prematch?.tournamentMatchId||game?.prematch?.matchId;
  if(loaded){
    const m=byMatch.get(loaded);
    if(!m||![m.teamAId,m.teamBId].includes(game.prematch.teamAId)||![m.teamAId,m.teamBId].includes(game.prematch.teamBId)||game.prematch.teamAId===game.prematch.teamBId)fail(`Loaded match ${loaded}: scheduled participants do not match.`);
    if(game.matchStatus!=="finished"||!switchResultMatches(game,resultMap.get(loaded),id))fail(`Loaded match ${loaded}: clear the prepared match or verify its acknowledged finished result before migration.`);
  }
  for(const [name,g] of [["registration",registration],["match",bracket]])if(g&&(!Number.isInteger(g.revision)||g.revision<1))fail(`Invalid existing ${name} revision.`);
  if(conflicts.length)return {conflicts:[...new Set(conflicts)],warnings,writes:{}};
  const candidate={...config,registrationIntegrityVersion:1};
  const already=proof?.version===1;
  if(proof&&!already)fail("Unknown verification record version; do not overwrite.");
  try{
    if(already||registration?.pairs!==undefined||registration?.count!==undefined)checkedRoster(candidate,teams,registration);
    if(already||bracket?.references!==undefined)verifyReferences(matches,bracket);
  }catch(error){fail(error.message);}
  if(already&&config.registrationIntegrityVersion!==1)fail("Verification record and config marker disagree.");
  if(already&&finals.length===1&&!slot)fail("Verified tournament is missing its Final reservation.");
  if(conflicts.length)return {conflicts,warnings,writes:{}};
  if(already)return {conflicts,warnings,writes:{},alreadyVerified:true};
  writes.config={registrationIntegrityVersion:1};
  writes.proof={version:1};
  if(teams.length||registration)writes.registration={revision:registration?.revision||1,teamId:"",action:"migration",count:teams.length,pairs:rosterPairs(teams)};
  if(matches.length||bracket)writes.bracket={revision:bracket?.revision||1,matchId:"",action:"migration",references:participantReferences(matches)};
  if(finals.length&&!slot)writes.slot={matchId:finals[0].id};
  return {conflicts,warnings,writes};
}
