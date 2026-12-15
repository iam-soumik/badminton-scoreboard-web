import { compactResult } from "./tournamentDataCache.js";

// Explicit one-shot verification. No listener, ticking timer or writes. The
// caller provides the existing Admin live verifier and active-pointer reader.
// Retain only the small result identity fields, never full rally history.
const collections = { teams: "teams", matches: "tournamentMatches", results: "resultSummaries", canonical: "matchResults" };
function verified(snap) {
  if (!snap || snap.metadata?.fromCache !== false || snap.metadata?.hasPendingWrites !== false) throw new Error("Server-confirmed data unavailable. Reconnect and retry.");
}
function records(snap, kind) {
  verified(snap);
  return snap.docs.map(doc => {
    verified(doc);
    const data = { ...doc.data(), id: doc.id };
    return kind === "results" || kind === "canonical" ? { ...compactResult(data), tournamentId: data.tournamentId } : data;
  });
}
function compactLive(live) {
  const data = live.data || {}, game = data.gameState;
  const subset = game ? { matchStatus: game.matchStatus, syncPending: game.syncPending, resultSyncStatus: game.resultSyncStatus,
    tournamentMatchNumber: game.tournamentMatchNumber, preparationSessionId: game.preparationSessionId,
    prematch: game.prematch ? { tournamentMatchId: game.prematch.tournamentMatchId, matchId: game.prematch.matchId } : null } : null;
  return { ...live, data: { tournamentId: data.tournamentId, authority: data.authority, audioAssignment: data.audioAssignment,
    syncPending: data.syncPending, resultSyncStatus: data.resultSyncStatus, gameState: subset } };
}
export function createReadinessVerifier({ publish, now = Date.now }) {
  let generation = 0, pending = false, lastVerifiedAt = null;
  async function run({ tournamentId, allowed, readCollection, readLive, readPointer }) {
    if (!allowed || !tournamentId || pending) return null;
    pending = true;
    const request = ++generation;
    publish({ tournamentId, status: "loading", lastVerifiedAt });
    try {
      const [entries, live] = await Promise.all([
        Promise.all(Object.entries(collections).map(async ([key, path]) => [key, records(await readCollection(tournamentId, path), key)])),
        readLive(),
      ]);
      if (request !== generation) return null;
      if (!live?.verified || live.tournamentId !== tournamentId || (live.data?.tournamentId && live.data.tournamentId !== tournamentId)) throw new Error("Match state was not verified for this tournament.");
      const pointer = await readPointer();
      if (request !== generation) return null;
      verified(pointer);
      if (pointer.data()?.tournamentId !== tournamentId) throw new Error("Active tournament changed. Run the check again for the current tournament.");
      lastVerifiedAt = now();
      const result = { tournamentId, status: "ready", verifiedAt: lastVerifiedAt, lastVerifiedAt, ...Object.fromEntries(entries), live: compactLive(live) };
      publish(result);
      return result;
    } catch (error) {
      if (request === generation) publish({ tournamentId, status: "error", lastVerifiedAt, message: error.message || "Readiness verification failed." });
      return null;
    } finally { if (request === generation) pending = false; }
  }
  return { run, cancel() { generation++; pending = false; lastVerifiedAt = null; } };
}
