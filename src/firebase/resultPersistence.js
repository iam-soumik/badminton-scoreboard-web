import { doc, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { validatePermanentResultAuthority } from "../utils/primaryAuthority";
import { assertHistoryDocumentSize } from "../utils/historyDocumentSize";
import { writeHistoryResult, removeHistoryResult } from "../utils/historyResultTransaction";

export async function savePermanentMatchResult({ resultRef, payload, tournamentId, resultDocumentId, deviceId, expectedEpoch, guardExisting, expectedResult, recoveryGuard }) {
  if (!resultRef || !payload || !tournamentId || !resultDocumentId || !deviceId) {
    throw new Error("A tournament, result identity and device are required");
  }
  assertHistoryDocumentSize(payload);
  return runTransaction(db, async transaction => {
    if (recoveryGuard?.recovered) {
      const active = await transaction.get(doc(db, "appConfig", "activeTournament"));
      if (active.data()?.tournamentId !== tournamentId) throw new Error("Recovery tournament is no longer active");
    }
    return writeHistoryResult({ transaction, resultRef, summaryRef: doc(db, "tournaments", tournamentId, "resultSummaries", resultRef.id), payload, tournamentId, resultDocumentId, deviceId, expectedEpoch, guardExisting, expectedResult, recoveryGuard, validateAuthority: validatePermanentResultAuthority });
  });
}

export async function deletePermanentMatchResult({ resultRef, tournamentId, deviceId, expectedEpoch, guardExisting, expectedResult, recoveryGuard }) {
  if (!resultRef || !tournamentId || !deviceId) {
    throw new Error("A tournament, result reference and device are required");
  }
  return runTransaction(db, async transaction => {
    if (recoveryGuard?.recovered) {
      const active = await transaction.get(doc(db, "appConfig", "activeTournament"));
      if (active.data()?.tournamentId !== tournamentId) throw new Error("Recovery tournament is no longer active");
    }
    return removeHistoryResult({ transaction, resultRef, summaryRef: doc(db, "tournaments", tournamentId, "resultSummaries", resultRef.id), tournamentId, deviceId, expectedEpoch, guardExisting, expectedResult, recoveryGuard, validateAuthority: validatePermanentResultAuthority });
  });
}
