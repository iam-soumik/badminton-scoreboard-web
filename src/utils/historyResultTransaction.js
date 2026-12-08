import { projectResult } from "./publicProjections.js";
import { canonical, stateToken } from "./durableRecovery.js";

export function resultExpectation(payload) {
  const fields = Object.keys(payload).filter(key => !["createdAt", "completedAt", "updatedAt", "timestamp"].includes(key)).sort();
  return { fields, fingerprint: stateToken(Object.fromEntries(fields.map(key => [key, payload[key]]))) };
}
export function matchesResultExpectation(existing, expected) {
  if (!existing || !expected) return false;
  if (!Array.isArray(expected.fields) || !expected.fingerprint) return sameResultPayload(existing, expected);
  return stateToken(Object.fromEntries(expected.fields.map(key => [key, existing[key]]))) === expected.fingerprint;
}
export function sameResultPayload(existing, expected) {
  return Boolean(existing && expected && Object.keys(expected).filter(key => !["createdAt", "completedAt"].includes(key)).every(key => canonical(existing[key]) === canonical(expected[key])));
}

// Shared by the Firestore adapter and in-memory transaction regression tests.
export async function writeHistoryResult({ transaction, resultRef, summaryRef, payload, tournamentId, resultDocumentId, deviceId, expectedEpoch, validateAuthority, guardExisting = false, recoveryGuard }) {
  const { authority, liveGame } = await validateAuthority({ deviceId, tournamentId, transaction });
  if (recoveryGuard && !recoveryGuard.allowed.includes(stateToken(liveGame))) throw new Error("Permanent result conflict: live match lineage changed");
  if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) throw new Error("Primary authority changed before result save");
  if (guardExisting || payload.historyComplete === false || payload.stateHistoryComplete !== true) {
    const existing = await transaction.get(resultRef);
    if (guardExisting && existing.exists()) {
      if (sameResultPayload(existing.data(), payload)) return { saved: true, authorityEpoch: Number(authority.epoch) };
      throw new Error("Permanent result conflict: existing completion differs from local recovery");
    }
    if (payload.historyComplete === false && existing.data()?.historyComplete) throw new Error("Cannot replace complete permanent history with partial history");
    if (existing.data()?.stateHistoryComplete) throw new Error("Cannot replace complete permanent court history with partial court history");
  }
  const document = { ...payload, tournamentId, resultDocumentId, writerDeviceId: deviceId, authorityEpoch: Number(authority.epoch) };
  transaction.set(resultRef, document, { merge: true });
  if (summaryRef) transaction.set(summaryRef, projectResult(document));
  return { saved: true, authorityEpoch: Number(authority.epoch) };
}

export async function removeHistoryResult({ transaction, resultRef, summaryRef, tournamentId, deviceId, expectedEpoch, validateAuthority, expectedResult, recoveryGuard }) {
  const { authority, liveGame } = await validateAuthority({ deviceId, tournamentId, transaction });
  if (recoveryGuard && !recoveryGuard.allowed.includes(stateToken(liveGame))) throw new Error("Permanent result conflict: live match lineage changed");
  if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) throw new Error("Primary authority changed before result removal");
  if (expectedResult) {
    const existing = await transaction.get(resultRef);
    if (!existing.exists()) return { deleted: true, authorityEpoch: Number(authority.epoch) };
    if (!matchesResultExpectation(existing.data(), expectedResult)) throw new Error("Permanent result conflict: deletion target changed");
  }
  transaction.delete(resultRef);
  if (summaryRef) transaction.delete(summaryRef);
  return { deleted: true, authorityEpoch: Number(authority.epoch) };
}
