import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { planIntegrityMigration } from "./phase10h-migration-plan.mjs";

// This tool is deliberately out of the browser bundle. It requires an IAM
// OAuth token for a real project; owner credentials are accepted only locally.
const DEMO="demo-badminton-security-tests", PROD="badminton-tournament-nasibpur";
const encode=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(encode)}}:typeof v==="object"?{mapValue:{fields:fields(v)}}:typeof v==="boolean"?{booleanValue:v}:typeof v==="number"?{integerValue:String(v)}:{stringValue:v};
const fields=v=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)]));
function decode(v){if(!v)return undefined;if(v.nullValue!==undefined)return null;if(v.arrayValue)return (v.arrayValue.values||[]).map(decode);if(v.mapValue)return unpack(v.mapValue.fields);if(v.integerValue!==undefined)return Number(v.integerValue);if(v.doubleValue!==undefined)return v.doubleValue;if(v.booleanValue!==undefined)return v.booleanValue;if(v.timestampValue!==undefined)return v.timestampValue;return v.stringValue??v.referenceValue??v.bytesValue??v.geoPointValue;}
const unpack=(v={})=>Object.fromEntries(Object.entries(v).map(([k,x])=>[k,decode(x)]));
const record=d=>d?{...unpack(d.fields),id:d.name.split("/").at(-1)}:null;
const paths={config:"",proof:"/rosterIntegrity/verified",registration:"/teamRegistration/revision",bracket:"/matchManagement/revision",slot:"/matchSlots/final",live:"/live/current"};
const collections={teams:"teams",matches:"tournamentMatches",results:"matchResults",summaries:"resultSummaries"};
const stable=v=>Array.isArray(v)?v.map(stable):v!==null&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const digest=v=>createHash("sha256").update(JSON.stringify(stable(v))).digest("hex");
export async function migrateIntegrity({project,id,apply=false,maintenanceConfirmed=false,expectedDigest,backup,token=process.env.FIRESTORE_MIGRATION_ACCESS_TOKEN}){
  const endpoint=process.env.FIRESTORE_EMULATOR_HOST;
  const local=endpoint==="127.0.0.1:18080"||endpoint==="localhost:18080";
  if((endpoint&&!local)||(local&&project!==DEMO)||(!local&&project!==PROD))throw new Error("Explicit authorized project and endpoint required; refusing other targets.");
  if(!local&&!token)throw new Error("Set a short-lived operator IAM OAuth token in FIRESTORE_MIGRATION_ACCESS_TOKEN.");
  if(!id||id.includes("/")||id==="."||id==="..")throw new Error("Specify one exact tournament document ID.");
  if(apply&&(!maintenanceConfirmed||!expectedDigest||!backup))throw new Error("--apply requires maintenance confirmation, reviewed dry-run digest and a new private backup filename.");
  const prefix=`projects/${project}/databases/(default)/documents`;
  const host=local?`http://${endpoint}`:"https://firestore.googleapis.com";
  const base=`${host}/v1/${prefix}`;
  const path="tournaments/"+encodeURIComponent(id);
  const full="tournaments/"+id;
  const headers={Authorization:"Bearer "+(local?"owner":token),"Content-Type":"application/json"};
  const request=async(url,body)=>{
    const r=await fetch(url,{headers,method:body===undefined?"GET":"POST",...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw new Error(`Firestore migration request failed (HTTP ${r.status}): ${await r.text()}`);
    return r.json();
  };
  async function snapshot(tx){
    // Use POST batchGet/runQuery to avoid the emulator REST query-string
    // decoder bug for transaction bytes.
    const names=Object.fromEntries(Object.entries(paths).map(([k,suffix])=>[k,prefix+"/"+full+suffix]));
    names.pointer=prefix+"/appConfig/activeTournament";
    const entries=await request(base+":batchGet",{documents:Object.values(names),transaction:tx});
    const docs={};
    for(const [key,name] of Object.entries(names)){
      const item=entries.find(e=>e.found?.name===name||e.missing===name);
      if(!item)throw new Error("Snapshot did not return "+key);
      docs[key]=item.found||null;
    }
    for(const [key,collection] of Object.entries(collections)){
      const query=await request(base+"/"+path+":runQuery",{structuredQuery:{from:[{collectionId:collection}]},transaction:tx});
      docs[key]=query.filter(x=>x.document).map(x=>x.document).sort((a,b)=>a.name.localeCompare(b.name));
    }
    return docs;
  }
  function review(raw){
    const data={id,...Object.fromEntries(Object.keys(paths).concat("pointer").map(k=>[k,record(raw[k])]))};
    for(const key of Object.keys(collections))data[key]=raw[key].map(record);
    const plan=planIntegrityMigration(data);
    return {...plan,counts:Object.fromEntries(Object.keys(collections).map(k=>[k,data[k].length])),digest:digest(raw)};
  }
  async function readOnly(){
    const {transaction}=await request(base+":beginTransaction",{options:{readOnly:{}}});
    try{return review(await snapshot(transaction));}
    finally{await request(base+":rollback",{transaction});}
  }
  if(!apply)return readOnly();
  const {transaction}=await request(base+":beginTransaction",{options:{readWrite:{}}});
  let committed=false, result;
  try{
    const raw=await snapshot(transaction);result=review(raw);
    // Idempotent rerun may verify successfully even if the prior apply response
    // was lost, but no changed/invalid plan can be applied under an old digest.
    if(result.conflicts.length||result.alreadyVerified)return result;
    if(result.digest!==expectedDigest)throw new Error("Tournament changed after dry-run. Review a fresh plan and digest; no data changed.");
    await writeFile(backup,JSON.stringify({project,id,raw,review:result},null,2),{flag:"wx",mode:0o600});
    const writes=Object.entries(result.writes).map(([key,value])=>{
      const prior=raw[key];
      return {update:{name:prefix+"/"+full+paths[key],fields:fields(value)},
        ...(key==="config"?{updateMask:{fieldPaths:["registrationIntegrityVersion"]}}:{}),
        currentDocument:prior?{updateTime:prior.updateTime}:{exists:false}};
    });
    await request(base+":commit",{transaction,writes});committed=true;
  }finally{
    if(!committed)try{await request(base+":rollback",{transaction});}catch(error){console.error("Transaction rollback not acknowledged; verify server state before retrying.",error.message);}
  }
  const verified=await readOnly();
  if(!verified.alreadyVerified||verified.conflicts.length)throw new Error("Commit acknowledgement received but post-migration verification failed. Keep maintenance window active and review backup.");
  return {...verified,applied:Object.keys(result.writes)};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const {values}=parseArgs({options:{project:{type:"string"},tournament:{type:"string"},"dry-run":{type:"boolean"},apply:{type:"boolean"},"maintenance-confirmed":{type:"boolean"},"expected-digest":{type:"string"},backup:{type:"string"}}});
    if(values.apply&&values["dry-run"])throw new Error("Choose one execution mode.");
    const r=await migrateIntegrity({project:values.project,id:values.tournament,apply:values.apply,maintenanceConfirmed:values["maintenance-confirmed"],expectedDigest:values["expected-digest"],backup:values.backup});
    console.log(JSON.stringify({...r,writes:Object.keys(r.writes)},null,2));if(r.conflicts.length)process.exitCode=2;
  }catch(error){console.error(error.message);process.exitCode=1;}
}
