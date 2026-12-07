export function isExistingResultAcknowledged({ exists, fromCache, data, resultDocumentId, documentId }) {
  if (!exists || fromCache) return false;
  const identity = data?.resultDocumentId || data?.tournamentMatchId || data?.matchId;
  return !identity || identity === resultDocumentId || documentId === resultDocumentId;
}
