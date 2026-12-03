/** Return the immutable tournament match document id carried by a game. */
export function getTournamentMatchIdentity(game) {
  const identity = game?.prematch?.tournamentMatchId || game?.prematch?.matchId;
  if (typeof identity !== "string" || !identity.trim() || identity.includes("/")) {
    throw new Error("Cannot persist match result: missing or invalid tournament match identity");
  }
  return identity.trim();
}

export function getResultDocumentId(game) {
  return getTournamentMatchIdentity(game);
}

export function getResultKey(tournamentId, game) {
  if (typeof tournamentId !== "string" || !tournamentId.trim()) {
    throw new Error("Cannot persist match result: missing tournament identity");
  }
  return `${tournamentId.trim()}:${getTournamentMatchIdentity(game)}`;
}

/** Legacy ids are retained only for compatibility with already-saved records. */
export function getLegacyResultDocumentId(game) {
  const number = Number(game?.tournamentMatchNumber);
  return Number.isInteger(number) && number > 0 ? `match_${number}` : null;
}
