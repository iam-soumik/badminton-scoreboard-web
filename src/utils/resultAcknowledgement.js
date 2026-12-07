import { matchesRallyHistory } from "./rallyHistory.js";

export function isExistingResultAcknowledged({ exists, fromCache, data, resultDocumentId, documentId, expectedHistory }) {
  if (!exists || fromCache) return false;
  const identity = data?.resultDocumentId || data?.tournamentMatchId || data?.matchId;
  return (!identity || identity === resultDocumentId || documentId === resultDocumentId) && matchesRallyHistory(data, expectedHistory);
}
