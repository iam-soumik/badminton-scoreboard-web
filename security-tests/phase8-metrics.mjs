import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { estimateHistoryBytes } from "../src/utils/historyDocumentSize.js";

export const PROJECT = "demo-badminton-security-tests";
export function requireEmulator() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099") throw Error("Phase 8 requires isolated loopback emulators");
}
export function verifyDb(db) { requireEmulator(); if (db.app.options.projectId !== PROJECT || db._getSettings().host !== "127.0.0.1:18080" || db._getSettings().ssl !== false) throw Error("Unsafe Firebase project or Firestore endpoint"); }
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function until(predicate, label, timeout = 15000) {
  const start = performance.now();
  while (!predicate()) { if (performance.now()-start > timeout) throw Error(`Timed out: ${label}`); await wait(10); }
  return performance.now()-start;
}
export function stats(samples) {
  if (!samples.length) return { n: 0 };
  const values = [...samples].sort((a,b)=>a-b), at=p=>Number(values[Math.max(0,Math.ceil(p*values.length)-1)].toFixed(3));
  return { n:values.length, min:at(0), median:at(.5), p95:at(.95), max:at(1) };
}
export function documentBytes(path,data) {
  // Firestore document-name components (UTF-8 + 1), 16 path overhead,
  // field values/keys + 32 document overhead using app size estimator.
  return 16 + path.split("/").reduce((n,s)=>n+Buffer.byteLength(s)+1,0) + estimateHistoryBytes(data);
}
export function metricFile(name,data) {
  // Allow a validation run to keep generated evidence outside tracked historical metrics.
  const dir=resolve(process.env.PHASE8_METRICS_DIR || "docs/phase8-metrics"); mkdirSync(dir,{recursive:true});
  const path=resolve(dir,`${name}.json`); writeFileSync(path,JSON.stringify(data,null,2)+"\n");
  console.log("PHASE8_METRIC",name,JSON.stringify(data));
}
export function category(path="") {
  const parts=path.split("/"); return parts[0]==="tournaments" ? parts[2] || "tournaments" : parts[0] || "unknown";
}
