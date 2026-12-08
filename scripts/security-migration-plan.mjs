import { readFileSync } from "node:fs";
import { projectLive, projectResult } from "../src/utils/publicProjections.js";
import { getTournamentMatchRound } from "../src/utils/utility.js";

// Pure offline planner. Input: exported JSON of { documents: { "path": data } }.
// No SDK, credentials, network access or write mode.
const input=process.argv[2];
if (!input) {
  console.error("Usage: node scripts/security-migration-plan.mjs <offline-export.json>");
  process.exit(1);
}
const {documents}=JSON.parse(readFileSync(input,"utf8"));
if (!documents || typeof documents!=="object" || Array.isArray(documents)) throw new Error("Expected a documents map.");
const operations=[], blockers=[], notes=[];
const put=(path,data,reason)=>operations.push({operation:"set",path,data,reason});
for(const [path,data] of Object.entries(documents)){
  if(/^devices\/[^/]+$/.test(path)){
    if(!data.userId)blockers.push(path+": missing trusted device owner UID; verify manually.");
    if(!documents["appUsers/"+data.userId])notes.push(path+": provision approved account roles without inferring from legacy device.role.");
  }
  const live=path.match(/^tournaments\/([^/]+)\/live\/current$/);
  if(live)put("tournaments/"+live[1]+"/livePublic/current",projectLive(data),"allowlisted live snapshot");
}
for(const t of Object.keys(documents).filter(p=>/^tournaments\/[^/]+$/.test(p))){
  const matches=Object.entries(documents).filter(([p])=>p.startsWith(t+"/tournamentMatches/")&&p.split("/").length===4);
  const finals=matches.filter(([,d])=>getTournamentMatchRound(d)==="F");
  if(finals.length>1)blockers.push(t+": multiple Finals exist; reconcile manually without discarding history.");
  if(finals.length===1)put(t+"/matchSlots/final",{matchId:finals[0][0].split("/").at(-1)},"reserve existing Final without renaming match identity");
  const resultIds=new Set();
  for(const [path,record] of Object.entries(documents).filter(([p])=>p.startsWith(t+"/matchResults/")&&p.split("/").length===4)){
    const id=record.tournamentMatchId||record.matchId;
    if(!id||typeof id!=="string"||id.includes("/")||!matches.some(([p])=>p.split("/").at(-1)===id)){
      blockers.push(path+": immutable match identity is missing or ambiguous; resolve manually.");continue;
    }
    if(resultIds.has(id)){blockers.push(path+": multiple results for immutable match "+id);continue;}resultIds.add(id);
    const canonical=t+"/matchResults/"+id;
    const data={...record,tournamentId:t.split("/")[1],resultDocumentId:id,tournamentMatchId:id,matchId:id};
    if(path!==canonical){
      if(documents[canonical]){blockers.push(path+": canonical result already exists; compare data manually.");continue;}
      put(canonical,data,"copy full history under immutable match ID; verify before manually removing legacy duplicate");
      notes.push(path+": retain backup; remove legacy duplicate only after verified canonical copy.");
    }
    if(path===canonical && (record.resultDocumentId!==id||record.tournamentId!==data.tournamentId||record.tournamentMatchId!==id||record.matchId!==id)) put(canonical,data,"normalize canonical identity metadata without removing history");
    put(t+"/resultSummaries/"+id,projectResult(data),"ordinary result summary without history");
  }
}
console.log(JSON.stringify({dryRun:true,operations,blockers,notes},null,2));
if(blockers.length)process.exitCode=2;
