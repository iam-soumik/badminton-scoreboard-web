import { sha256 } from "./recoveryFingerprint.js";

export const RECOVERY_SCHEMA = 1;
const DB_NAME = "badminton-scoreboard-recovery";
const STORE = "matches";

export function recoveryKey({ projectId, userId, deviceId, tournamentId }) {
  if (![projectId, userId, deviceId, tournamentId].every(Boolean)) throw new Error("Incomplete recovery scope");
  return JSON.stringify([projectId, userId, deviceId, tournamentId]);
}

// Exact canonical comparison, including Undo, court state and timer. No lossy
// score-only comparison. This baseline is local only, never sent to Firestore.
export function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(v => canonical(v) ?? "null").join(",") + "]";
  return "{" + Object.keys(value).sort().filter(k => value[k] !== undefined)
    .map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}
const frozenTokens = new WeakMap();
export function stateToken(game) {
  if (game && Object.isFrozen(game) && frozenTokens.has(game)) return frozenTokens.get(game);
  // The wire-only authority stamp is validated independently against the
  // device/authority epoch; it is not part of the scoring-state lineage.
  let scoringState = game ?? null;
  if (game && Object.hasOwn(game, "syncAuthorityEpoch")) {
    const { syncAuthorityEpoch: _epoch, ...rest } = game;
    scoringState = rest;
  }
  const token = sha256(canonical(scoringState));
  if (game && Object.isFrozen(game)) frozenTokens.set(game, token);
  return token;
}
export const unresolved = record => Boolean(record && (record.schema !== RECOVERY_SCHEMA || !record.game || record.pendingCancellation || record.pendingLive || record.resultOperation));
export function resultIntent(type, id, epoch, expectation) {
  return { type, id, expected: expectation, operationId: sha256(canonical([type, id, epoch, expectation])) };
}
export function matchIdentity(game) {
  return game ? [game.prematch?.tournamentMatchId || game.prematch?.matchId || null,
    game.preparationSessionId || null, game.tournamentMatchNumber] : null;
}
export function inspectRecovery(record, { remote, authority, device, scope, verified, pullConfirmed }) {
  if (!record || !unresolved(record)) return "clean";
  if (!verified) return "waiting";
  if (record.schema !== RECOVERY_SCHEMA || record.key !== recoveryKey(scope) || canonical(record.scope) !== canonical(scope) || !record.game || canonical(record.identity) !== canonical(matchIdentity(record.game)) || !/^[a-f0-9]{64}$/.test(record.baseline || "")) return "conflict";
  if (authority?.deviceId !== scope.deviceId || device?.mode !== "primary" ||
      Number(authority?.epoch) !== record.epoch || Number(device?.authorityEpoch) !== record.epoch ||
      !pullConfirmed || (authority.tournamentId && authority.tournamentId !== scope.tournamentId) ||
      (device.authorityTournamentId && device.authorityTournamentId !== scope.tournamentId) ||
      (device.userId && device.userId !== scope.userId)) return "authority-conflict";
  if (record.pendingCancellation) return "cancellation";
  const token = stateToken(remote);
  if (record.game.lastCancellationRevision !== remote?.lastCancellationRevision) return "conflict";
  if (token === stateToken(record.game)) return "equal";
  if (remote && Number(remote.revision) >= Number(record.game.revision)) return "conflict";
  if (token === record.baseline || token === record.inFlight) return "resume";
  return "conflict";
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, RECOVERY_SCHEMA);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Recovery storage upgrade blocked by another tab"));
  });
}
async function transact(mode, action) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      // Strict durability where supported; transaction completion is the only
      // local acknowledgement, never merely request success.
      const transaction = database.transaction(STORE, mode, { durability: "strict" });
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error || request.error || new Error("Recovery storage failed"));
    });
  } finally { database.close(); }
}
export const recoveryStorage = {
  get: key => transact("readonly", store => store.get(key)),
  put: record => transact("readwrite", store => store.put(record)),
  delete: key => transact("readwrite", store => store.delete(key)),
  all: () => transact("readonly", store => store.getAll()),
};

const journals = new Map();
export function createRecoveryJournal(scope, { storage = recoveryStorage, onStatus = () => {} } = {}) {
  const key = recoveryKey(scope);
  let record = null, dirty = false, running = null, failure = null, statusListener = onStatus, generation = 0;
  const notify = () => statusListener(failure ? "failed" : dirty || running ? "saving" : "saved", failure);
  function flush() {
    if (running) return running;
    if (!dirty) return failure ? Promise.reject(failure) : Promise.resolve();
    failure = null;
    running = (async () => {
      while (dirty) {
        dirty = false;
        const snapshot = record;
        try {
          if (snapshot) await storage.put(snapshot);
          else await storage.delete(key);
        } catch (error) { dirty = true; failure = error; throw error; }
      }
    })().finally(() => { running = null; notify(); });
    notify();
    return running;
  }
  function change(next) {
    record = next;
    dirty = true;
    void flush().catch(() => {});
  }
  return {
    key, scope,
    async load() { await flush(); record = (await storage.get(key)) || null; return record; },
    setStatusListener(listener) { statusListener = listener; notify(); },
    get: () => record, generation: () => generation, flush,
    updateBlocked: () => Boolean(dirty || running || failure || unresolved(record) || record?.inFlight),
    beginCancellation(session) {
      if (!session || !record || dirty || running || failure || unresolved(record) || record.inFlight ||
          record.baseline !== stateToken(record.game)) throw Error("Wait for synchronization and local recovery.");
      generation++;
      change({ ...record, pendingCancellation: { previous: record.baseline, session } });
      return record;
    },
    async resolveCancellation(expected, game, epoch) {
      if (!expected?.pendingCancellation || expected !== record) throw Error("Cancellation record changed.");
      const next = { ...record, game, epoch, identity: matchIdentity(game), baseline: stateToken(game),
        baselineRevision: game.revision, pendingCancellation: null };
      await flush();
      if (record !== expected) throw Error("Cancellation record changed.");
      await storage.put(next);
      generation++;
      record = next;
      notify();
    },
    initialize(game, epoch, remote = game, clean = false) {
      if (record?.pendingCancellation) return;
      generation++;
      change({ schema: RECOVERY_SCHEMA, key, scope, epoch: Number(epoch), game,
        identity: matchIdentity(game), baseline: stateToken(remote), baselineRevision: remote?.revision ?? null, inFlight: null,
        pendingLive: !clean && stateToken(game) !== stateToken(remote), resultOperation: null });
    },
    capture(game, resultOperation = record?.resultOperation) {
      if (!record || record.pendingCancellation || (stateToken(game) === stateToken(record.game) && resultOperation === record.resultOperation)) return;
      change({ ...record, game, identity: matchIdentity(game), pendingLive: stateToken(game) !== record.baseline, resultOperation: resultOperation || null });
    },
    markSending(game) { if (record && !record.pendingCancellation && record.inFlight !== stateToken(game)) change({ ...record, inFlight: stateToken(game) }); },
    acknowledge(game, expectedGeneration = generation) {
      if (!record || record.pendingCancellation || expectedGeneration !== generation) return;
      const baseline = stateToken(game);
      change({ ...record, baseline, baselineRevision: game?.revision ?? null, inFlight: null, pendingLive: stateToken(record.game) !== baseline });
    },
    setResult(operation, expectedGeneration = generation) { if (record && !record.pendingCancellation && expectedGeneration === generation) change({ ...record, resultOperation: operation }); },
    discard() { if (record?.pendingCancellation) throw Error("Resolve cancellation online first."); generation++; change(null); return flush(); },
  };
}
export function getRecoveryJournal(scope, onStatus = () => {}) {
  const key = recoveryKey(scope);
  if (!journals.has(key)) journals.set(key, createRecoveryJournal(scope, { onStatus }));
  const journal = journals.get(key);
  journal.setStatusListener(onStatus);
  return journal;
}
// Orderly session release waits for the already-running local journal flush.
// No record is deleted or reconciled, and no new journal is opened.
export async function flushDeviceRecovery(projectId, deviceId) {
  await Promise.all([...journals.values()].filter(journal => journal.scope.projectId === projectId && journal.scope.deviceId === deviceId).map(journal => journal.flush()));
}

export async function listRecoveryRecords(scope, { includePreviousDevices = false, strictScope = false } = {}) {
  for (const journal of journals.values()) {
    if (journal.scope.projectId === scope.projectId && journal.scope.userId === scope.userId &&
        (includePreviousDevices || journal.scope.deviceId === scope.deviceId)) await journal.flush();
  }
  const records = await recoveryStorage.all();
  return records.filter(r => {
    const matches = r.scope?.projectId === scope.projectId && r.scope?.userId === scope.userId &&
      (includePreviousDevices || r.scope?.deviceId === scope.deviceId);
    if (strictScope) {
      // A damaged journal must not disappear from retirement verification just
      // because its scope is missing or disagrees with its persistent key.
      let key;
      try { key = JSON.parse(r.key); } catch { key = null; }
      if (!Array.isArray(key) || key.length !== 4 || key.some(v => typeof v !== "string" || !v)) throw new Error("Recovery journal scope is unverified. Preserve the local storage and reconcile before retirement.");
      const keyMatches = key[0] === scope.projectId && key[1] === scope.userId && key[2] === scope.deviceId;
      if (keyMatches || matches) return true;
    }
    return matches;
  });
}

// Read-only, browser-origin-wide check for version updates. Never flush, clear,
// merge or export another account's records; report only an aggregate reason.
export function inMemoryRecoveryUpdateReason() {
  return [...journals.values()].some(journal => journal.updateBlocked()) ? "Unresolved or unsaved local recovery exists. Resolve it before updating." : "";
}
export async function inspectRecoveryForUpdate(storage = recoveryStorage, memoryReason = inMemoryRecoveryUpdateReason) {
  const initial = memoryReason(); if (initial) return initial;
  const records = await storage.all();
  if (records.some(record => unresolved(record) || record?.inFlight)) return "Unresolved durable recovery exists on this browser. Resolve it before updating.";
  return memoryReason();
}
