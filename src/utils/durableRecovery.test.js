import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { createRecoveryJournal, inspectRecovery, recoveryKey, unresolved, stateToken, RECOVERY_SCHEMA } from "./durableRecovery.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { writeHistoryResult, removeHistoryResult } from "./historyResultTransaction.js";
import { buildMatchResultPayload } from "./utility.js";
import { estimateHistoryBytes } from "./historyDocumentSize.js";

const scope = { projectId: "fake-project", userId: "u", deviceId: "d", tournamentId: "t" };
const authority = { deviceId: "d", epoch: 2, tournamentId: "t" };
const verified = { authority, device: { mode: "primary", authorityEpoch: 2 }, scope, verified: true, pullConfirmed: true };
function memoryStore() {
  const data = new Map();
  return { data, async put(record) { data.set(record.key, structuredClone(record)); }, async get(key) { return data.get(key); }, async delete(key) { data.delete(key); } };
}
function engine(format = 15) {
  const e = createScoringEngine();
  e.loadPrematchData({ matchId: "qf1", tournamentMatchId: "qf1", matchLabel: "QF1", teamAId: "A", teamBId: "B", teamA: { name: "A", players: ["A1", "A2"] }, teamB: { name: "B", players: ["B1", "B2"] }, gameFormat: format });
  e.startMatch();
  return e;
}
function point(e, team, count = 1) {
  for (let i = 0; i < count; i++) e.addPoint(e.getState().courtSides.left === team ? "left" : "right");
}
async function fixture() {
  const storage = memoryStore(), journal = createRecoveryJournal(scope, { storage }), e = engine();
  const remote = e.getState();
  journal.initialize(remote, 2);
  point(e, "teamA", 3);
  journal.capture(e.getState());
  await journal.flush();
  return { storage, journal, e, remote, record: journal.get() };
}
test("7A full state survives journal recreation, including initial court state, timer and Undo", async () => {
  const { storage, e } = await fixture();
  const reopened = createRecoveryJournal(scope, { storage });
  const record = await reopened.load();
  assert.equal(record.schema, RECOVERY_SCHEMA);
  assert.deepEqual(record.game, e.getState());
  const restored = createScoringEngine();
  restored.setFullState(record.game);
  e.undo(); restored.undo();
  assert.deepEqual(restored.getState(), e.getState());
});
test("7A storage key isolates project, account, device and tournament", () => {
  for (const field of Object.keys(scope)) assert.notEqual(recoveryKey(scope), recoveryKey({ ...scope, [field]: "other" }));
});
test("7A pending state restores only against exact acknowledged lineage", async () => {
  const { record, remote } = await fixture();
  assert.equal(inspectRecovery(record, { ...verified, remote }), "resume");
});
test("7A server identical to local is already acknowledged", async () => {
  const { record } = await fixture();
  assert.equal(inspectRecovery(record, { ...verified, remote: record.game }), "equal");
});
test("wire authority epoch does not change recovery lineage or enter restored scoring state", async () => {
  const { record, remote } = await fixture();
  const stamped = { ...remote, syncAuthorityEpoch: 2 };
  assert.equal(stateToken(stamped), stateToken(remote));
  assert.equal(inspectRecovery(record, { ...verified, remote: stamped }), "resume");
  assert.equal(inspectRecovery(record, { ...verified, remote: { ...record.game, syncAuthorityEpoch: 2 } }), "equal");
  assert.equal(inspectRecovery(record, { ...verified, remote: stamped, authority: { ...authority, epoch: 3 } }), "authority-conflict");
  const restored = createScoringEngine();
  restored.setFullState(stamped);
  assert.deepEqual(restored.getState(), remote);
});
for (const [name, alter, expected] of [
  ["offline/cached server", x => ({ ...x, verified: false }), "waiting"],
  ["former Primary", x => ({ ...x, device: { ...x.device, mode: "standby" } }), "authority-conflict"],
  ["authority device changed", x => ({ ...x, authority: { ...x.authority, deviceId: "other" } }), "authority-conflict"],
  ["authority epoch changed", x => ({ ...x, authority: { ...x.authority, epoch: 3 } }), "authority-conflict"],
  ["device epoch changed", x => ({ ...x, device: { ...x.device, authorityEpoch: 3 } }), "authority-conflict"],
  ["mandatory Pull incomplete", x => ({ ...x, pullConfirmed: false }), "authority-conflict"],
  ["different tournament", x => ({ ...x, scope: { ...scope, tournamentId: "other" } }), "conflict"],
  ["different user", x => ({ ...x, scope: { ...scope, userId: "other" } }), "conflict"],
  ["different match", x => ({ ...x, remote: { ...x.remote, prematch: { ...x.remote.prematch, tournamentMatchId: "other" } } }), "conflict"],
  ["different preparation session", x => ({ ...x, remote: { ...x.remote, preparationSessionId: "other" } }), "conflict"],
  ["newer server revision", x => ({ ...x, remote: { ...x.remote, revision: x.remote.revision + 100 } }), "conflict"],
  ["same revision divergent score", x => ({ ...x, remote: { ...x.remote, score: { teamA: 2, teamB: 2 } } }), "conflict"],
  ["same revision divergent Undo", x => ({ ...x, remote: { ...x.remote, history: ["invalid"] } }), "conflict"],
  ["same revision divergent court", x => ({ ...x, remote: { ...x.remote, courtSides: { left: "teamB", right: "teamA" } } }), "conflict"],
  ["server no longer has match", x => ({ ...x, remote: null }), "conflict"],
]) {
  test("7A denies recovery: " + name, async () => {
    const { record, remote } = await fixture();
    assert.equal(inspectRecovery(record, alter({ ...verified, remote })), expected);
  });
}
test("7A received server write before crash is accepted as in-flight lineage", async () => {
  const { journal, e } = await fixture();
  const inFlight = e.getState();
  journal.markSending(inFlight);
  point(e, "teamB");
  journal.capture(e.getState());
  await journal.flush();
  assert.equal(inspectRecovery(journal.get(), { ...verified, remote: inFlight }), "resume");
});
test("7A cloud ack of earlier state does not clear newer local points", async () => {
  const { journal, e } = await fixture();
  const previous = e.getState();
  point(e, "teamB");
  journal.capture(e.getState());
  journal.acknowledge(previous);
  assert.equal(journal.get().pendingLive, true);
  assert.equal(journal.get().baseline, stateToken(previous));
  journal.acknowledge(e.getState());
  assert.equal(unresolved(journal.get()), false);
});
test("7A local storage ack waits for commit and coalesces intermediate snapshots", async () => {
  const gates = [], writes = [], statuses = [];
  const storage = { put: record => new Promise(resolve => { writes.push(record); gates.push(resolve); }) };
  const journal = createRecoveryJournal(scope, { storage, onStatus: status => statuses.push(status) });
  const e = engine();
  journal.initialize(e.getState(), 2);
  for (let i = 0; i < 8; i++) { point(e, "teamA"); journal.capture(e.getState()); }
  assert.equal(writes.length, 1);
  assert.equal(statuses.at(-1), "saving");
  gates.shift()();
  await Promise.resolve();
  assert.equal(writes.length, 2);
  assert.equal(writes[1].game.score.teamA, 8);
  gates.shift()(); await journal.flush();
  assert.equal(statuses.at(-1), "saved");
});
test("7A storage failure is not acknowledged and retries retain the new state", async () => {
  const storage = memoryStore(), put = storage.put;
  let fail = true;
  storage.put = record => fail ? Promise.reject(new Error("quota")) : put(record);
  const statuses = [], e = engine();
  const journal = createRecoveryJournal(scope, { storage, onStatus: status => statuses.push(status) });
  journal.initialize(e.getState(), 2);
  await assert.rejects(journal.flush(), /quota/);
  assert.equal(statuses.at(-1), "failed");
  point(e, "teamA", 3); journal.capture(e.getState());
  fail = false;
  await journal.flush().catch(() => {});
  await journal.flush();
  assert.equal((await storage.get(journal.key)).game.score.teamA, 3);
});
test("7A pending save survives restart even when live state is acknowledged", async () => {
  const { journal, storage, e } = await fixture();
  journal.setResult({ type: "save", id: "qf1" });
  journal.acknowledge(e.getState());
  await journal.flush();
  const restored = await createRecoveryJournal(scope, { storage }).load();
  assert.equal(restored.resultOperation.type, "save");
  assert.equal(unresolved(restored), true);
});
test("7A pending delete survives reload with the undone state", async () => {
  const { journal, storage, e } = await fixture();
  journal.setResult({ type: "delete", id: "qf1", expected: { matchId: "qf1" } });
  e.undo(); journal.capture(e.getState());
  await journal.flush();
  const record = await createRecoveryJournal(scope, { storage }).load();
  assert.equal(record.resultOperation.type, "delete");
  assert.deepEqual(record.game, e.getState());
});
test("7A explicit discard removes only its own record", async () => {
  const { journal, storage } = await fixture();
  const other = createRecoveryJournal({ ...scope, tournamentId: "other" }, { storage });
  other.initialize(engine().getState(), 3); await other.flush();
  await journal.discard();
  assert.equal(await storage.get(journal.key), undefined);
  assert.ok(await storage.get(other.key));
});
test("7A empty server baseline allows first local preparation", async () => {
  const e = createScoringEngine(), storage = memoryStore(), journal = createRecoveryJournal(scope, { storage });
  journal.initialize(e.getState(), 2, null, true);
  assert.equal(unresolved(journal.get()), false);
  journal.capture(engine().getState());
  assert.equal(inspectRecovery(journal.get(), { ...verified, remote: null }), "resume");
  await journal.flush();
});
test("7A recovered queue sends latest state once and suppresses duplicate revisions", async () => {
  const { journal, e, remote } = await fixture();
  let cloud = remote, writes = 0;
  const sync = createLatestStateSync({ write: async state => {
    assert.ok([journal.get().baseline, journal.get().inFlight].includes(stateToken(cloud)));
    journal.markSending(state); await journal.flush();
    cloud = state; writes++;
    journal.acknowledge(state);
    return { acknowledgedRevision: state.revision };
  } });
  await sync.enqueue(e.getState()); await sync.enqueue(e.getState());
  assert.equal(writes, 1); assert.equal(unresolved(journal.get()), false);
});
function resultTransaction(existing, liveGame) {
  let writes = 0, deletes = 0;
  const transaction = {
    async get() { return { exists: () => Boolean(existing), data: () => existing }; },
    set() { writes++; }, delete() { deletes++; },
  };
  return { transaction, counts: () => ({ writes, deletes }),
    validateAuthority: async () => ({ authority, liveGame }) };
}
const payload = { tournamentMatchId: "qf1", rallyHistory: [{ eventId: "a" }], historyComplete: true, stateHistoryComplete: true, createdAt: null, completedAt: null };
const resultArgs = { resultRef: {}, payload, tournamentId: "t", deviceId: "d", resultDocumentId: "qf1", expectedEpoch: 2, guardExisting: true };
test("7A recovered result save is idempotent for identical history", async () => {
  const tx = resultTransaction({ ...payload, createdAt: 123 });
  await writeHistoryResult({ ...tx, ...resultArgs });
  assert.deepEqual(tx.counts(), { writes: 0, deletes: 0 });
});
test("7A recovered result save cannot overwrite a divergent completion", async () => {
  const tx = resultTransaction({ ...payload, rallyHistory: [{ eventId: "b" }] });
  await assert.rejects(writeHistoryResult({ ...tx, ...resultArgs }), /conflict/);
  assert.equal(tx.counts().writes, 0);
});
test("7A recovered result save rejects live lineage change even for same epoch", async () => {
  const tx = resultTransaction(null, { revision: 5 });
  await assert.rejects(writeHistoryResult({ ...tx, ...resultArgs, recoveryGuard: { allowed: [stateToken({ revision: 4 })] } }), /lineage/);
  assert.equal(tx.counts().writes, 0);
});
test("7A result delete is idempotent when already absent", async () => {
  const tx = resultTransaction(null);
  await removeHistoryResult({ ...tx, ...resultArgs, expectedResult: payload });
  assert.equal(tx.counts().deletes, 0);
});
test("7A delete rejects a later completion of same immutable match", async () => {
  const tx = resultTransaction({ ...payload, rallyHistory: [{ eventId: "b" }] });
  await assert.rejects(removeHistoryResult({ ...tx, ...resultArgs, expectedResult: payload }), /conflict/);
  assert.equal(tx.counts().deletes, 0);
});
test("7A exact recovered deletion succeeds", async () => {
  const tx = resultTransaction(payload);
  await removeHistoryResult({ ...tx, ...resultArgs, expectedResult: payload });
  assert.equal(tx.counts().deletes, 1);
});
for (const [format, max] of [[15, 21], [21, 30]]) {
  test("7A maximum-length " + format + "-point match restores full history and remains bounded", async () => {
    const e = engine(format);
    for (const winner of ["teamA", "teamB", "teamA"]) {
      const loser = winner === "teamA" ? "teamB" : "teamA";
      for (let i = 0; i < max - 1; i++) {
        point(e, winner); if (e.getState().thirdGameSwapPending) e.confirmThirdSetSwap();
        point(e, loser); if (e.getState().thirdGameSwapPending) e.confirmThirdSetSwap();
      }
      point(e, winner);
      if (!e.getState().matchFinished) { e.clearLastSetResult(); e.startMatch(); }
    }
    const game = e.getState(), storage = memoryStore(), journal = createRecoveryJournal(scope, { storage });
    assert.equal(game.rallyHistory.length, 3 * (2 * max - 1));
    assert.equal(game.gameInitialStates.length, 3);
    journal.initialize(game, 2);
    journal.setResult({ type: "save", id: "qf1" }); await journal.flush();
    const restored = await createRecoveryJournal(scope, { storage }).load();
    assert.deepEqual(restored.game, game);
    assert.ok(estimateHistoryBytes(game) < 900 * 1024);
    assert.ok(estimateHistoryBytes(buildMatchResultPayload(game, null)) < 900 * 1024);
    assert.ok(JSON.stringify(restored).length < 2 * 1024 * 1024);
  });
}
import { createHash } from "node:crypto";
import { sha256 } from "./recoveryFingerprint.js";
import { acquireRecoveryLock } from "./recoveryTabLock.js";

for (const text of ["", "abc", "Bengali: বাঙালি 🏸", "long".repeat(10000)]) {
  test("7A compact SHA-256 token matches standard implementation (" + text.length + " characters)", () => {
    assert.equal(sha256(text), createHash("sha256").update(text).digest("hex"));
  });
}
test("7A state tokens ignore property ordering but include history and timer", () => {
  assert.equal(stateToken({ a: 1, b: 2 }), stateToken({ b: 2, a: 1 }));
  assert.notEqual(stateToken({ timer: 1 }), stateToken({ timer: 2 }));
  assert.equal(stateToken({ a: 1 }).length, 64);
});
test("7A former in-flight acknowledgement cannot modify a newly initialized record", async () => {
  const { journal, e } = await fixture(), old = e.getState(), generation = journal.generation();
  const next = engine().getState();
  journal.initialize(next, 3);
  journal.acknowledge(old, generation);
  assert.equal(journal.get().baseline, stateToken(next));
  assert.equal(journal.get().epoch, 3);
  await journal.flush();
});
test("7A late result completion cannot clear a new generation's pending operation", async () => {
  const { journal, e } = await fixture(), generation = journal.generation();
  journal.initialize(e.getState(), 3);
  journal.setResult({ type: "save", id: "new" });
  journal.setResult(null, generation);
  assert.equal(journal.get().resultOperation.id, "new");
  await journal.flush();
});
test("7A unsupported recovery record version is never silently discarded", async () => {
  const { record, remote } = await fixture();
  const incompatible = { ...record, schema: 100, pendingLive: false };
  assert.equal(unresolved(incompatible), true);
  assert.equal(inspectRecovery(incompatible, { ...verified, remote }), "conflict");
});
test("7A mismatched stored immutable identity is rejected", async () => {
  const { record, remote } = await fixture();
  assert.equal(inspectRecovery({ ...record, identity: ["other"] }, { ...verified, remote }), "conflict");
});
test("7A verified device belonging to a different account is denied", async () => {
  const { record, remote } = await fixture();
  assert.equal(inspectRecovery(record, { ...verified, remote, device: { ...verified.device, userId: "other" } }), "authority-conflict");
});
test("7A different authority tournament is denied", async () => {
  const { record, remote } = await fixture();
  assert.equal(inspectRecovery(record, { ...verified, remote, authority: { ...authority, tournamentId: "other" } }), "authority-conflict");
});
test("7A second tab is read-only while first tab owns the scoring lock", async () => {
  const held = new Set();
  const locks = { async request(key, options, callback) {
    assert.equal(options.ifAvailable, true);
    if (held.has(key)) return callback(null);
    held.add(key); try { await callback({ name: key }); } finally { held.delete(key); }
  } };
  const states = [];
  const close = acquireRecoveryLock(locks, "scope", value => states.push(value));
  const second = acquireRecoveryLock(locks, "scope", value => states.push(value));
  assert.deepEqual(states, [true, false]);
  second(); close(); await Promise.resolve(); await Promise.resolve();
  const third = acquireRecoveryLock(locks, "scope", value => states.push(value));
  assert.deepEqual(states, [true, false, true]); third();
});
test("7A unsupported locking API is fail-closed", async () => {
  const states = [];
  const close = acquireRecoveryLock(undefined, "scope", value => states.push(value));
  await Promise.resolve();
  assert.deepEqual(states, [false]); close();
});
test("7A lock request failure is fail-closed", async () => {
  const states = [];
  const close = acquireRecoveryLock({ request: () => Promise.reject(new Error("denied")) }, "scope", value => states.push(value));
  await Promise.resolve();
  assert.deepEqual(states, [false]); close();
});
test("7A forward clock is not used to infer or auto-delete unresolved state", async () => {
  const { journal, record, storage, remote } = await fixture();
  await storage.put({ ...record, updatedAt: 1 });
  const restored = await createRecoveryJournal(scope, { storage }).load();
  assert.equal(inspectRecovery(restored, { ...verified, remote }), "resume");
  assert.ok(await storage.get(journal.key));
});
import { resultExpectation, matchesResultExpectation } from "./historyResultTransaction.js";
test("7A deletion journal retains compact immutable result fingerprint, not a second rally history", () => {
  const expected = resultExpectation(payload);
  assert.equal(expected.fingerprint.length, 64);
  assert.ok(!("rallyHistory" in expected));
  assert.equal(matchesResultExpectation({ ...payload, completedAt: 99 }, expected), true);
  assert.equal(matchesResultExpectation({ ...payload, rallyHistory: [{ eventId: "other" }] }, expected), false);
});
test("7A deletion transaction accepts compact exact fingerprint", async () => {
  const tx = resultTransaction(payload);
  await removeHistoryResult({ ...tx, ...resultArgs, expectedResult: resultExpectation(payload) });
  assert.equal(tx.counts().deletes, 1);
});
test("7A recovered result deletion is fenced from different live state", async () => {
  const tx = resultTransaction(payload, { revision: 9 });
  await assert.rejects(removeHistoryResult({ ...tx, ...resultArgs, expectedResult: resultExpectation(payload), recoveryGuard: { allowed: [stateToken({ revision: 8 })] } }), /lineage/);
  assert.equal(tx.counts().deletes, 0);
});
import { mkdtemp, mkdir, writeFile, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { offlineShellPlugin } from "../../offlineShellPlugin.mjs";
import { recoveryStorage } from "./durableRecovery.js";

test("7A IndexedDB adapter acknowledges only transaction completion and uses strict durability", async () => {
  let tx, request, closed = false, mode;
  const database = {
    objectStoreNames: { contains: () => true },
    transaction(_store, access, options) {
      mode = { access, options };
      tx = { objectStore: () => ({ put: () => (request = { result: "key" }) }) };
      return tx;
    },
    close() { closed = true; },
  };
  const previous = globalThis.indexedDB;
  globalThis.indexedDB = { open() {
    const open = { result: database };
    queueMicrotask(() => open.onsuccess());
    return open;
  } };
  try {
    let acknowledged = false;
    const pending = recoveryStorage.put({ key: "key" }).then(() => { acknowledged = true; });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    assert.equal(mode.access, "readwrite");
    assert.equal(mode.options.durability, "strict");
    request.onsuccess?.();
    await Promise.resolve();
    assert.equal(acknowledged, false);
    tx.oncomplete();
    await pending;
    assert.equal(acknowledged, true);
    assert.equal(closed, true);
  } finally { globalThis.indexedDB = previous; }
});

test("7A production worker precaches only built shell assets and bypasses all Firebase/network mutations", async () => {
  const dir = await mkdtemp(join(tmpdir(), "badminton-shell-test-"));
  const assetDir = join(dir, "assets");
  await mkdir(assetDir);
  await writeFile(join(dir, "index.html"), "shell");
  await writeFile(join(assetDir, "app-abc.js"), "bundle");
  try {
    await offlineShellPlugin().writeBundle({ dir });
    const source = await readFile(join(dir, "recovery-sw.js"), "utf8");
    const listeners = {}, added = [], deleted = [];
    const cache = {
      async addAll(urls) { added.push(...urls); },
      async match(url) { return "cached:" + (url.url || url); },
    };
    const location = { href: "https://app.example.test/recovery-sw.js" };
    let networkResponse, fetchOptions;
    vm.runInNewContext(source, {
      URL, Set, Promise, Request, self: { location, addEventListener: (name, callback) => { listeners[name] = callback; } },
      caches: { open: async () => cache, keys: async () => ["badminton-shell-old", "unrelated"], delete: async key => { deleted.push(key); } },
      fetch: async (_, options) => { fetchOptions = options; if (!networkResponse) throw Error("offline"); return networkResponse; },
    });
    let work;
    listeners.install({ waitUntil: promise => { work = promise; } });
    await work;
    assert.deepEqual(added.map(request => request.url).sort(), ["https://app.example.test/assets/app-abc.js", "https://app.example.test/index.html"].sort());
    assert.ok(added.every(request => request.cache === "reload"));
    listeners.activate({ waitUntil: promise => { work = promise; } });
    await work;
    assert.deepEqual(deleted, ["badminton-shell-old"]);
    for (const request of [
      { url: "https://firestore.googleapis.com/v1/projects/test", method: "GET", mode: "cors" },
      { url: "https://app.example.test/api/commit", method: "POST", mode: "cors" },
      { url: "https://app.example.test/api/documents", method: "GET", mode: "cors" },
      { url: "https://app.example.test/version.json?check=1", method: "GET", mode: "cors" },
      { url: "https://app.example.test/recovery-sw.js", method: "GET", mode: "cors" },
    ]) {
      let handled = false;
      listeners.fetch({ request, respondWith: () => { handled = true; } });
      assert.equal(handled, false);
    }
    listeners.fetch({ request: { url: "https://app.example.test/", method: "GET", mode: "navigate" }, respondWith: promise => { work = promise; } });
    assert.equal(await work, "cached:https://app.example.test/index.html");
    networkResponse = { ok: true, html: "new deployment" };
    listeners.fetch({ request: { url: "https://app.example.test/?appUpdate=build-id", method: "GET", mode: "navigate" }, respondWith: promise => { work = promise; } });
    assert.equal(await work, networkResponse); assert.equal(fetchOptions.cache, "no-store");
    networkResponse = { ok: false };
    listeners.fetch({ request: { url: "https://app.example.test/?appUpdate=build-id", method: "GET", mode: "navigate" }, respondWith: promise => { work = promise; } });
    assert.equal(await work, "cached:https://app.example.test/index.html");
    assert.ok(!source.includes("skipWaiting"));
    assert.ok(!source.includes("clients.claim"));
  } finally {
    await unlink(join(dir, "recovery-sw.js"));
    await unlink(join(dir, "index.html"));
    await unlink(join(assetDir, "app-abc.js"));
    await rmdir(assetDir); await rmdir(dir);
  }
});
import { resultIntent } from "./durableRecovery.js";
test("7A result operation identity is stable across retries and changes for a new completion/epoch", () => {
  const expected = resultExpectation(payload);
  const first = resultIntent("save", "qf1", 2, expected);
  assert.deepEqual(first, resultIntent("save", "qf1", 2, expected));
  assert.notEqual(first.operationId, resultIntent("save", "qf1", 3, expected).operationId);
  assert.notEqual(first.operationId, resultIntent("delete", "qf1", 2, expected).operationId);
  assert.notEqual(first.operationId, resultIntent("save", "qf1", 2, resultExpectation({ ...payload, rallyHistory: [{ eventId: "new" }] })).operationId);
});
test("7A equal revision with different content is unsafe even if the old baseline matches", async () => {
  const { journal, remote, record } = await fixture();
  const divergent = { ...record.game, revision: remote.revision };
  journal.capture(divergent);
  assert.equal(inspectRecovery(journal.get(), { ...verified, remote }), "conflict");
});
