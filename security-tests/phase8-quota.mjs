// Offline, reproducible Phase 8 resource model. No Firebase connection.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const dir = "docs/phase8-metrics";
const scenarios = ["normal15", "max15", "normal21", "max21"];
const populations = [1, 5, 10, 20];
const GiB = 1024 ** 3, MiB = 1024 ** 2;
const limits = { reads: 50000, writes: 20000, deletes: 20000, storage: GiB, monthlyOutbound: 10 * GiB };
const reserve = { reads: Number(process.env.PHASE8_PRIOR_READS ?? 2500), writes: Number(process.env.PHASE8_PRIOR_WRITES ?? 1000), deletes: Number(process.env.PHASE8_PRIOR_DELETES ?? 100), monthlyOutbound: Number(process.env.PHASE8_PRIOR_OUTBOUND_GIB ?? 1) * GiB, storage: Number(process.env.PHASE8_PRIOR_STORAGE_GIB ?? 0.1) * GiB };
const total = (record = {}) => Object.values(record).reduce((a, b) => a + b, 0);
const get = (s, n) => { const file = `${dir}/${s}-${n}.json`; return existsSync(file) ? JSON.parse(readFileSync(file)) : null; };
const sameRun = (a, b) => a && b && a.id.replace(/-\d+$/, "") === b.id.replace(/-\d+$/, "");
function sdkDelta(t, prior) {
  const x = t.sdkCumulative, y = sameRun(t, prior) ? prior.sdkCumulative : {};
  const delta = k => total(x[k]) - total(y[k]);
  const byteDelta = key => (x.sizes[key]?.bytes || 0) - (y.sizes?.[key]?.bytes || 0);
  return { reads: delta("directReads") + delta("queryReads") + delta("transactionReads"), writes: delta("writes"), deletes: delta("deletes"), deliveries: delta("deliveries"), liveWrites: (x.writes.live || 0) - (y.writes?.live || 0), nonLiveBytes: Object.keys(x.sizes).filter(k => !["transaction:live", "delivery:livePublic"].includes(k)).reduce((a, k) => a + byteDelta(k), 0), actualPayloadBytes: Object.keys(x.sizes).reduce((a, k) => a + byteDelta(k), 0) };
}
function model(t, prior, n, hours) {
  const sdk = sdkDelta(t, prior);
  // Never extrapolate the tested maximum burst write reduction to live play.
  const commits = Math.max(sdk.liveWrites, t.scoringEvents + 9 * t.matches + 15);
  const otherReads = Math.max(0, sdk.reads - 2 * t.liveWriteCalls), otherWrites = Math.max(0, sdk.writes - 2 * sdk.liveWrites);
  const privateClients = Math.max(1, Math.ceil(n * .4)), publicClients = n - privateClients, administrators = n >= 10 ? 2 : 1;
  const heartbeats = Math.ceil(hours * 3600 / 90) * Math.min(n, 2);
  // Exact writer: two transactional reads, each may require an account lookup;
  // upper planning allowance of 8 additional rule-dependent docs per paired
  // live/projection commit (including pointer, authority device, schedule,
  // result, private/public and user data; duplicate docs may be cached).
  // Each live listener delivery + up to one approved-account rule read.
  // Conservative non-live allowance, per-client setup and reconnect overhead.
  const scoringReads = commits * (2 + 2 + 8 + 2 * n);
  const heartbeatReads = heartbeats * (1 + 2 + 2 * administrators);
  const setupReads = 2 * otherReads + 5 * (otherWrites + sdk.deletes) + n * (40 + 3 * t.teamCount) + administrators * n * 2;
  const reads = Math.ceil((scoringReads + heartbeatReads + setupReads) * 1.1);
  const writes = 2 * commits + otherWrites + heartbeats + n * 2;
  const deletes = sdk.deletes;
  const metadataScale = commits / Math.max(1, t.coalescedEnqueues + t.matches * 4);
  const privateBytes = Math.ceil(t.privateSteadyPayloadBytes * Math.max(1, metadataScale) * 1.05);
  const publicBytes = Math.ceil(t.publicSteadyPayloadBytes * Math.max(1, metadataScale) * 1.05);
  // Read payload: previous private live snapshot in every scoring transaction,
  // plus all private/public deliveries. 20% overhead, 10% reconnection margin;
  // this is not measured wire transfer or a guaranteed billing upper bound.
  const outbound = Math.ceil(((privateClients + 1) * privateBytes + publicClients * publicBytes + sdk.nonLiveBytes + n * 65536 + heartbeats * (administrators + 1) * 1024) * 1.2 * 1.1);
  const inbound = Math.ceil((privateBytes + publicBytes + t.retainedResultBytes + heartbeats * 1024) * 1.2);
  const retained = t.retainedResultBytes + t.matches * (t.summaryMaxBytes + 1024) + t.teamCount * 1024 + n * 2048 + 8192;
  return { commits, otherReads, otherWrites, heartbeats, privateClients, publicClients, administrators, reads, writes, deletes, outbound, inbound, retained, sdk };
}
const add = (a, b) => Object.fromEntries(["reads", "writes", "deletes", "outbound", "inbound", "retained"].map(k => [k, a[k] + b[k]]));
function risk(a) {
  const u = Math.max((a.reads + reserve.reads) / limits.reads, (a.writes + reserve.writes) / limits.writes, (a.deletes + reserve.deletes) / limits.deletes);
  return { utilization: u, band: u >= 1 ? "EXCEEDS" : u >= .7 ? "CAUTION" : "HEADROOM" };
}
const rows = [], missing = [];
for (const s of scenarios) {
  const outdoor = get(s, 16), indoor = get(s, 8);
  if (!outdoor || !indoor || outdoor.matches !== 15 || indoor.matches !== 7) { missing.push(s); continue; }
  for (const n of populations) {
    const o = model(outdoor, null, n, 8), i = model(indoor, outdoor, n, 5), together = add(o, i);
    const extended = add(model(outdoor, null, n, 12), model(indoor, outdoor, n, 8));
    rows.push({ scenario: s, devices: n, outdoor: o, semiIndoor: i, together, extended, peakDaily: Math.max(risk(o).utilization, risk(i).utilization), outdoorRisk: risk(o), semiIndoorRisk: risk(i), combinedRisk: risk(together), extendedRisk: risk(extended), monthlyTransferUtilization: (together.outbound + reserve.monthlyOutbound) / limits.monthlyOutbound, storageUtilizationAt4x: (together.retained * 4 + reserve.storage) / limits.storage });
  }
}
const nfmt = n => Math.round(n).toLocaleString("en-US"), mb = n => (n / MiB).toFixed(1), pct = n => `${(100 * n).toFixed(1)}%`;
const header = `# Phase 8 — Firestore quota and bandwidth analysis\n\nGenerated from completed emulator checkpoints by \`node security-tests/phase8-quota.mjs\`. This is a **planning estimate**, not actual billing, production usage or measured HTTP/WSS byte counts. No production reads were made. Missing/incomplete scenario pairs: ${missing.join(", ") || "none"}.\n\n## Free tier and calendar\n\nOfficial [Firestore quotas](https://firebase.google.com/docs/firestore/quotas): 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day, 1 GiB stored, 10 GiB outbound/month for the eligible free database. [Billing](https://firebase.google.com/docs/firestore/pricing) explains listener deliveries/reconnects and dependent security-rule reads; [storage size](https://firebase.google.com/docs/firestore/storage-size) explains field/document/index sizes. Daily quotas reset around midnight Pacific (Jan 2, 2027: approximately **13:30 IST**, PST). Assumed Outdoor Jan 1 18:00–Jan 2 02:00 IST (8h) and Semi-indoor Jan 2 18:00–23:00 IST (5h), on separate quota days; combined-day and extended 12h/8h sensitivity below. Verify actual event times and console quota usage before play. Outbound is monthly, not reset between events.\n\n## Model and limitations\n\n- 1, 5, 10, 20 simultaneous clients; 40% rounded up private (at least one), remaining public; one Admin, two at 10/20. Each gets one live listener. Additional Admin devices/account dataset, teams/matches/results reads are estimated with setup allowances; actual screen routes may differ.\n- Raw SDK direct/query/transaction/delivery counts come from the isolated harness. Empty queries counted as at least one; rejected reads, query index-entry charges, rule evaluations and transport bytes cannot be inferred exactly from the emulator. Approved account REST fixture seeds not counted as SDK writes.\n- Pace forecast uses max(actual live writes, scoring events + 9 transitions/match + 15), not accelerated burst counts. Each paired write = 2 documents; two transaction gets and up to two separate rule-dependent account reads plus conservative eight distinct rule-dependent read allowance per scoring commit. Listener charge modeled as delivery plus one dependent account read per client. Rule access caching can lower charges. Security-dependent reads are estimated, never presented as measured.\n- Other SDK reads ×2; other writes/deletes ×5 rule-read allowance; per device setup and Admin list allowances. 90s heartbeat only in live Primary/Active with granted tab; conservatively assume both eligible all match day. One write per heartbeat, with rule read and own/Admin delivery allowances. Add 10% reads for reconnection/retries. Writes exclude failed attempts; daily writes include 2/device setup. No new runtime polling or heartbeat.\n- Outbound estimated from measured private/public document payload sums at paced events (including prior private read per transaction), other read/query sizes, setup/heartbeat allowance; 5% metadata, 20% serialization/protocol proxy and 10% reconnect margin. Not physical wire measurement; TLS framing is not necessarily billed. Inbound is estimated separately and excluded from outbound quota. Index overhead unknown; storage uses retained results/summaries/teams/device metadata and 2–4× illustrative index multiplier. Default indexing of large arrays/maps can affect storage; no production index state inspected and no index changes made.\n- Daily reserve ${nfmt(reserve.reads)} reads, ${nfmt(reserve.writes)} writes, ${nfmt(reserve.deletes)} deletes; monthly outbound reserve ${(reserve.monthlyOutbound/GiB).toFixed(2)} GiB; existing storage reserve ${(reserve.storage/GiB).toFixed(2)} GiB. Change via PHASE8_PRIOR_READS, PHASE8_PRIOR_WRITES, PHASE8_PRIOR_DELETES, PHASE8_PRIOR_OUTBOUND_GIB, PHASE8_PRIOR_STORAGE_GIB. Daily risk: <70% HEADROOM, 70–<100% CAUTION, ≥100% EXCEEDS (with reserves). These are assumptions, not guarantees.\n\n## Expected daily operations and monthly payloads\n\nNumbers exclude reserve, which is included in risk. O/S = Outdoor/Semi-indoor. Combined risk assumes same Pacific quota day.\n\n| Workload | Devices | O reads / writes / deletes | S reads / writes / deletes | O / S risk | Combined reads / writes / deletes | Combined risk | O/S outbound MiB | Combined inbound MiB | Monthly outbound incl. reserve |\n|---|---:|---:|---:|---|---:|---|---:|---:|---:|\n`;
const ops = a => [a.reads,a.writes,a.deletes].map(nfmt).join(" / ");
let md = header + rows.map(r=>`| ${r.scenario} | ${r.devices} | ${ops(r.outdoor)} | ${ops(r.semiIndoor)} | ${r.outdoorRisk.band} / ${r.semiIndoorRisk.band} | ${ops(r.together)} | ${r.combinedRisk.band} | ${mb(r.outdoor.outbound)} / ${mb(r.semiIndoor.outbound)} | ${mb(r.together.inbound)} | ${pct(r.monthlyTransferUtilization)} |`).join("\n");
md += `\n\n## Extended event sensitivity and storage\n\n| Workload | Devices | 12h/8h combined reads | Writes | Daily utilization with reserve | Retained payload MiB | Estimated indexed storage 2–4× MiB | Storage utilization at 4× incl. reserve |\n|---|---:|---:|---:|---:|---:|---:|---:|\n` + rows.map(r=>`| ${r.scenario} | ${r.devices} | ${nfmt(r.extended.reads)} | ${nfmt(r.extended.writes)} | ${pct(r.extendedRisk.utilization)} | ${mb(r.together.retained)} | ${mb(r.together.retained*2)}–${mb(r.together.retained*4)} | ${pct(r.storageUtilizationAt4x)} |`).join("\n");
md += `\n\n## Operating guidance\n\nBenchmark populations are load-test sizes, not safe production allowances. Under the assumptions above, the recommended planning ceiling and hard-limit sensitivity by population on separate quota days are:\n`;
for (const s of scenarios) {
  const o = get(s, 16), i = get(s, 8);
  if (!o || !i || missing.includes(s)) { md += `- ${s}: not yet measured.\n`; continue; }
  const assessed = Array.from({length:20}, (_,j)=>j+1).map(n=>{const a=model(o,null,n,8), b=model(i,o,n,5), c=add(a,b);return { n, u:Math.max(risk(a).utilization,risk(b).utilization,(c.outbound+reserve.monthlyOutbound)/limits.monthlyOutbound,(c.retained*4+reserve.storage)/limits.storage) };});
  const headroom = assessed.filter(x=>x.u<.7).at(-1)?.n;
  const cap = assessed.filter(x=>x.u<1).at(-1)?.n; const coreO=model(o,null,3,8),coreI=model(i,o,3,5);
  md += `- ${s}: ${headroom ?? "no population"} at <70% planning utilization; ${cap ?? "no population"} below modeled hard limits, including reserves (interpolated integer populations, not additional measured load tests). A 3-device core gives ${nfmt(coreO.reads+reserve.reads)} Outdoor and ${nfmt(coreI.reads+reserve.reads)} Semi-indoor modeled reads including reserve (${risk(coreO).band}/${risk(coreI).band}).\n`;
}
md += `\nStart with one Primary, one necessary Admin/Referee device and only necessary Projectors/Viewers. Treat additional devices, reconnects, 21-point overrides and unexpectedly long matches as budget-consuming. Check actual usage in Firebase Console before the event and between rounds; avoid duplicate tabs, leave historical screens when not in use, and do not enable extra heartbeat or polling. If usage approaches quota, reduce concurrent nonessential displays; retain scoring authority and recovery safeguards. Do not assume paid capacity or upgrade automatically.\n`;
writeFileSync(`${dir}/quota-model.json`, JSON.stringify({limits,reserve,missing,rows},null,2)+"\n");
writeFileSync("docs/phase8-firestore-quota-analysis.md",md);
console.log(`Generated ${rows.length} quota rows; missing ${missing.join(", ")||"none"}`);
