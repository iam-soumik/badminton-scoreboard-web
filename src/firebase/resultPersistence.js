import { runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { validatePermanentResultAuthority } from "../utils/primaryAuthority";

export async function savePermanentMatchResult({ resultRef, payload, tournamentId, resultDocumentId, deviceId }) {
  if (!resultRef || !payload || !tournamentId || !resultDocumentId || !deviceId) {
    throw new Error("A tournament, result identity and device are required");
  }
  return runTransaction(db, async (transaction) => {
    const { authority } = await validatePermanentResultAuthority({ deviceId, tournamentId, transaction });
    transaction.set(resultRef, {
      ...payload,
      tournamentId,
      resultDocumentId,
      writerDeviceId: deviceId,
      authorityEpoch: Number(authority.epoch),
    }, { merge: true });
    return { saved: true, authorityEpoch: Number(authority.epoch) };
  });
}

export async function deletePermanentMatchResult({ resultRef, tournamentId, deviceId }) {
  if (!resultRef || !tournamentId || !deviceId) {
    throw new Error("A tournament, result reference and device are required");
  }
  return runTransaction(db, async (transaction) => {
    const { authority } = await validatePermanentResultAuthority({ deviceId, tournamentId, transaction });
    transaction.delete(resultRef);
    return { deleted: true, authorityEpoch: Number(authority.epoch) };
  });
}
