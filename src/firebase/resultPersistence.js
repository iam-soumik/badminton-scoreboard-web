import { runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { validatePermanentResultAuthority } from "../utils/primaryAuthority";
import { assertHistoryDocumentSize } from "../utils/historyDocumentSize";
import { writeHistoryResult, removeHistoryResult } from "../utils/historyResultTransaction";

export async function savePermanentMatchResult({ resultRef, payload, tournamentId, resultDocumentId, deviceId, expectedEpoch }) {
  if (!resultRef || !payload || !tournamentId || !resultDocumentId || !deviceId) {
    throw new Error("A tournament, result identity and device are required");
  }
  assertHistoryDocumentSize(payload);
  return runTransaction(db, transaction => writeHistoryResult({ transaction, resultRef, payload, tournamentId, resultDocumentId, deviceId, expectedEpoch, validateAuthority: validatePermanentResultAuthority }));
}

export async function deletePermanentMatchResult({ resultRef, tournamentId, deviceId, expectedEpoch }) {
  if (!resultRef || !tournamentId || !deviceId) {
    throw new Error("A tournament, result reference and device are required");
  }
  return runTransaction(db, transaction => removeHistoryResult({ transaction, resultRef, tournamentId, deviceId, expectedEpoch, validateAuthority: validatePermanentResultAuthority }));
}
