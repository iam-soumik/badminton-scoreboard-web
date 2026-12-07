// Shared by the Firestore adapter and in-memory transaction regression tests.
export async function writeHistoryResult({ transaction, resultRef, payload, tournamentId, resultDocumentId, deviceId, expectedEpoch, validateAuthority }) {
  const { authority } = await validateAuthority({ deviceId, tournamentId, transaction });
  if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) throw new Error("Primary authority changed before result save");
  if (payload.historyComplete === false || payload.stateHistoryComplete !== true) {
    const existing = await transaction.get(resultRef);
    if (payload.historyComplete === false && existing.data()?.historyComplete) throw new Error("Cannot replace complete permanent history with partial history");
    if (existing.data()?.stateHistoryComplete) throw new Error("Cannot replace complete permanent court history with partial court history");
  }
  transaction.set(resultRef, { ...payload, tournamentId, resultDocumentId, writerDeviceId: deviceId, authorityEpoch: Number(authority.epoch) }, { merge: true });
  return { saved: true, authorityEpoch: Number(authority.epoch) };
}

export async function removeHistoryResult({ transaction, resultRef, tournamentId, deviceId, expectedEpoch, validateAuthority }) {
  const { authority } = await validateAuthority({ deviceId, tournamentId, transaction });
  if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) throw new Error("Primary authority changed before result removal");
  transaction.delete(resultRef);
  return { deleted: true, authorityEpoch: Number(authority.epoch) };
}
