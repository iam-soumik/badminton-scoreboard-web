// Test-only facade loaded by the stress harness/Vite SSR transform. Never
// imported by production application code. Counts SDK calls and successful
// commits, not HTTP frames or actual billing. Full snapshot bytes are estimated.
import * as sdk from "firebase/firestore";
import { category, documentBytes, verifyDb, stats } from "./phase8-metrics.mjs";
export * from "firebase/firestore";
const key=Symbol.for("phase8.metrics.sdk");
export function resetMetrics() { globalThis[key]={directReads:{},queryReads:{},transactionReads:{},retryReads:{},writes:{},deletes:{},deliveries:{},sizes:{},transactionCalls:0,attempts:0,failedTransactions:0,failedOperations:0,listenerStarts:0,listenerStops:0,listenerErrors:0,confirmedCallbacks:0,initialDeliveries:0,peakListeners:0,activeListeners:0,transactionsMs:[],reconnects:0}; }
const m=()=>globalThis[key];
function add(kind,path,n=1){const c=category(path);m()[kind][c]=(m()[kind][c]||0)+n;}
function size(kind,snap){if(!snap?.exists())return;const path=snap.ref.path,c=`${kind}:${category(path)}`,bytes=documentBytes(path,snap.data());const entry=m().sizes[c]??={count:0,bytes:0,max:0};entry.count++;entry.bytes+=bytes;entry.max=Math.max(entry.max,bytes);}
function safe(ref){verifyDb(ref.firestore);}
export function metrics(){const {transactionsMs,...values}=m();return structuredClone({...values,transactionLatencyMs:stats(transactionsMs)});}
async function read(ref,fn){safe(ref);try{const snap=await fn(ref); add("directReads",ref.path);size("read",snap);return snap;}catch(e){m().failedOperations++;throw e;}}
export const getDoc=ref=>read(ref,sdk.getDoc);
export const getDocFromServer=ref=>read(ref,sdk.getDocFromServer);
async function readQuery(ref,fn){safe(ref);try{const snap=await fn(ref);const path=ref.path||ref._query?.path.canonicalString();add("queryReads",path,Math.max(1,snap.size));for(const d of snap.docs)size("query",d);return snap;}catch(e){m().failedOperations++;throw e;}}
export const getDocsFromServer=ref=>readQuery(ref,sdk.getDocsFromServer);
export const getDocs=ref=>readQuery(ref,sdk.getDocs);
async function write(kind,ref,fn,args){safe(ref);try{const result=await fn(ref,...args);add(kind,ref.path);return result;}catch(e){m().failedOperations++;throw e;}}
export const setDoc=(ref,...args)=>write("writes",ref,sdk.setDoc,args);
export const updateDoc=(ref,...args)=>write("writes",ref,sdk.updateDoc,args);
export const deleteDoc=(ref,...args)=>write("deletes",ref,sdk.deleteDoc,args);
function wrapWrites(target,operations,extra={}) {
  const wrapper={...extra};
  for(const method of ["set","update","delete"])wrapper[method]=(ref,...args)=>{safe(ref);target[method](ref,...args);operations.push([method==="delete"?"deletes":"writes",ref.path]);return wrapper;};
  return wrapper;
}
export function writeBatch(db){verifyDb(db);const batch=sdk.writeBatch(db),ops=[];return wrapWrites(batch,ops,{commit:async()=>{try{await batch.commit();for(const [kind,path]of ops)add(kind,path);}catch(e){m().failedOperations++;throw e;}}});}
export async function runTransaction(db,callback,options){verifyDb(db);m().transactionCalls++;let attempt=0,ops=[];const start=performance.now();try{
  const result=await sdk.runTransaction(db,async tx=>{attempt++;m().attempts++;ops=[];const wrapper=wrapWrites(tx,ops,{get:async ref=>{safe(ref);add("transactionReads",ref.path);if(attempt>1)add("retryReads",ref.path);const snap=await tx.get(ref);size("transaction",snap);return snap;}});return callback(wrapper);},options);
  for(const [kind,path]of ops)add(kind,path);return result;
}catch(e){m().failedTransactions++;throw e;}finally{m().transactionsMs.push(performance.now()-start);}}
export function onSnapshot(ref,...args){safe(ref);let opts={},next,error;if(typeof args[0]==="function"){[next,error]=args;}else{[opts,next,error]=args;}
  m().listenerStarts++;m().activeListeners++;m().peakListeners=Math.max(m().peakListeners,m().activeListeners);let initial=true,closed=false,previous=new Map();
  const path=ref.path||ref._query?.path.canonicalString();
  function stopped(){if(!closed){closed=true;m().activeListeners--;m().listenerStops++;}}
  const stop=sdk.onSnapshot(ref,opts,snap=>{
    if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites){m().confirmedCallbacks++;const docs=snap.docs|| (snap.exists()?[snap]:[]);const current=new Map();
      for(const d of docs){const fingerprint=JSON.stringify(d.data());current.set(d.ref.path,fingerprint);if(initial||previous.get(d.ref.path)!==fingerprint){add("deliveries",d.ref.path);size("delivery",d);if(initial)m().initialDeliveries++;}}
      // Empty initial queries and document misses are tracked separately as a conservative delivery charge.
      if(initial&&!docs.length){add("deliveries",path);m().initialDeliveries++;}previous=current;initial=false;
    }next(snap);
  },e=>{m().listenerErrors++;stopped();error?.(e);});
  return ()=>{stop();stopped();};
}
export async function disableNetwork(db){verifyDb(db);return sdk.disableNetwork(db);}
export async function enableNetwork(db){verifyDb(db);m().reconnects++;return sdk.enableNetwork(db);}
