import { stateToken } from "./durableRecovery.js";

// Some browsers expose getRandomValues but not randomUUID. The attempt
// marker is opaque and must be generated before recording cancellation.
export function cancellationSession(source = globalThis.crypto) {
  if (source?.randomUUID) return source.randomUUID();
  if (!source?.getRandomValues) throw Error("This browser cannot create a cancellation ID. Keep the score and use a supported secure browser after a verified handover.");
  return Array.from(source.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export const restartSetup = game => game?.matchStatus === "idle" &&
  Number.isSafeInteger(game.lastCancellationRevision) && game.lastCancellationRevision === game.revision;

export function cancellationReason(game) {
  if (!game?.started || !["live", "paused"].includes(game.matchStatus) || game.matchFinished ||
      game.gameNumber !== 1 || game.gamesWon?.teamA !== 0 || game.gamesWon?.teamB !== 0 ||
      game.setResults?.length !== 0 || game.gameInitialStates?.length !== 1 ||
      game.gameInitialStates[0].gameNumber !== 1 || game.rallyHistory?.some(r => r.gameNumber !== 1) || game.lastSetResult || game.thirdGameSwapDone || game.thirdGameSwapPending)
    return "Available only during Game 1 before any game is completed.";
  const { teamA, teamB } = game.score || {};
  if (![teamA, teamB].every(n => Number.isInteger(n) && n >= 0) || teamA + teamB > 5)
    return "The combined score must be five or fewer.";
  if (!game.prematch?.tournamentMatchId || !game.preparationSessionId ||
      !Number.isSafeInteger(game.revision + 1) || !Number.isSafeInteger(game.tournamentMatchNumber) ||
      game.tournamentMatchNumber < 1) return "Verify the scheduled match and preparation.";
  return "";
}

export function cancelledGame(game, session) {
  const reason = cancellationReason(game);
  if (reason || !session || session === game.preparationSessionId) throw Error(reason || "New preparation required.");
  const revision = game.revision + 1;
  return { ...game, revision, lastCancellationRevision: revision, preparationSessionId: session,
    started: false, matchStatus: "idle", matchTiming: { startTime: null, endTime: null },
    score: { teamA: 0, teamB: 0 }, history: [], rallyHistory: [], gameInitialStates: [] };
}

// The predecessor was fully acknowledged before recording intent. Only a
// verified successor or an epoch change can fence an ambiguous commit.
export function cancellationOutcome(record, remote, authority) {
  const intent = record.pendingCancellation;
  if (!intent || !remote || authority?.tournamentId !== record.scope.tournamentId ||
      record.baseline !== stateToken(record.game) || record.resultOperation ||
      intent.previous !== record.baseline) return "blocked";
  if (remote.lastCancellationRevision === record.game.revision + 1 &&
      remote.preparationSessionId === intent.session && remote.revision >= remote.lastCancellationRevision &&
      remote.prematch?.tournamentMatchId === record.game.prematch.tournamentMatchId) return "committed";
  if (remote.revision > record.game.revision || authority.epoch > record.epoch) return "superseded";
  return authority.deviceId === record.scope.deviceId && authority.epoch === record.epoch &&
    stateToken(remote) === intent.previous ? "retry" : "blocked";
}
