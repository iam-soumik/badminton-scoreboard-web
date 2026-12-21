// Operator-only preparation utility. No Firestore mutation API is used.
// The snapshot layout/digest deliberately match scripts/phase10h-migrate.mjs.
import { createHash } from "node:crypto";
import { realpath, writeFile } from "node:fs/promises";
import { dirname, basename, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const PROD = "badminton-tournament-nasibpur", DEMO = "demo-badminton-security-tests";
const paths = { config:"", proof:"/rosterIntegrity/verified", registration:"/teamRegistration/revision", bracket:"/matchManagement/revision", slot:"/matchSlots/final", live:"/live/current" };
const collections = { teams:"teams", matches:"tournamentMatches", results:"matchResults", summaries:"resultSummaries" };
const stable = v => Array.isArray(v) ? v.map(stable) : v !== null && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])) : v;

export async function backupReadOnly({ project, id, backup, token=process.env.FIRESTORE_MIGRATION_ACCESS_TOKEN }) {
  const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
  const local=endpoint==="127.0.0.1:18080"||endpoint==="localhost:18080";
  if ((endpoint&&!local)||(local&&project!==DEMO)||(!local&&project!==PROD)) throw new Error("Explicit authorized project and endpoint required.");
  if (!local&&!token) throw new Error("Set a short-lived read-only IAM OAuth token.");
  if (!id||id.includes("/")||id==="."||id===".."||!backup) throw new Error("Specify one exact tournament ID and a new private backup filename.");
  const root=await realpath(fileURLToPath(new URL("..",import.meta.url)));
  const parent=await realpath(dirname(resolve(backup)));
  const inside=relative(root,parent);
  if (!inside||(!isAbsolute(inside)&&inside!==".."&&!inside.startsWith(".."+sep))) throw new Error("Store private backup outside the repository.");
  const target=resolve(parent,basename(backup));
  const prefix=`projects/${project}/databases/(default)/documents`;
  const base=(local?`http://${endpoint}`:"https://firestore.googleapis.com")+"/v1/"+prefix;
  const full="tournaments/"+id;
  const headers={Authorization:"Bearer "+(local?"owner":token),"Content-Type":"application/json"};
  // Closed allowlist of read-only transaction endpoints, with no commit,
  // write, patch or delete path even if credentials have broader permissions.
  const queryPath="/tournaments/"+encodeURIComponent(id)+":runQuery";
  const request=async(path,body)=>{
    if (![":beginTransaction",":batchGet",queryPath,":rollback"].includes(path)) throw new Error("Read-only endpoint required.");
    if (path===":beginTransaction"&&!Object.hasOwn(body.options,"readOnly")) throw new Error("Read-only transaction required.");
    const r=await fetch(base+path,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:"error"});
    if (!r.ok) throw new Error(`Read-only Firestore request failed (HTTP ${r.status}).`);
    return r.json();
  };
  const {transaction}=await request(":beginTransaction",{options:{readOnly:{}}});
  if (!transaction) throw new Error("Missing read-only transaction.");
  const raw={};
  try {
    const names=Object.fromEntries(Object.entries(paths).map(([key,suffix])=>[key,prefix+"/"+full+suffix]));
    names.pointer=prefix+"/appConfig/activeTournament";
    const entries=await request(":batchGet",{documents:Object.values(names),transaction});
    for (const [key,name] of Object.entries(names)) {
      const item=entries.find(e=>e.found?.name===name||e.missing===name);
      if (!item) throw new Error("Missing snapshot response: "+key);
      raw[key]=item.found||null;
    }
    if (!raw.config) throw new Error("Tournament configuration not found.");
    for (const [key,collectionId] of Object.entries(collections)) {
      const rows=await request(queryPath,{structuredQuery:{from:[{collectionId}]},transaction});
      raw[key]=rows.filter(x=>x.document).map(x=>x.document).sort((a,b)=>a.name.localeCompare(b.name));
    }
  } finally { await request(":rollback",{transaction}); }
  const digest=createHash("sha256").update(JSON.stringify(stable(raw))).digest("hex");
  const counts=Object.fromEntries(Object.keys(collections).map(k=>[k,raw[k].length]));
  await writeFile(target,JSON.stringify({project,id,digest,counts,capturedAt:new Date().toISOString(),raw},null,2)+"\n",{flag:"wx",mode:0o600});
  return {project,id,digest,counts,backup:target};
}

if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  try {
    const {values}=parseArgs({options:{project:{type:"string"},tournament:{type:"string"},backup:{type:"string"}}});
    console.log(JSON.stringify(await backupReadOnly({project:values.project,id:values.tournament,backup:values.backup}),null,2));
  } catch(error) { console.error(error.message); process.exitCode=1; }
}
