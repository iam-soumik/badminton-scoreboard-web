import { getRallyPositions } from "./rallyHistory.js";
import { getPrematchPayload, isPreparedMatchEligible } from "./prematchData.js";
import { matchIdentity, stateToken } from "./durableRecovery.js";

export function reviewStillCurrent(review, { key, token, epoch, ready, details }) {
  return Boolean(review && ready && key === review.key && token === review.token && epoch === review.epoch &&
    JSON.stringify(details) === JSON.stringify(review.details));
}

// Only the already-ready scoring session may use this path. A cached snapshot
// can corroborate its saved attempt, never establish authority or restore it.
export function continuationMatches(game, record, remote) {
  const id = game.prematch?.tournamentMatchId;
  const previous = game.gameNumber - 1;
  if (!id || !game.preparationSessionId || ![1, 2].includes(previous) ||
      !game.matchTiming?.startTime || game.matchTiming.endTime ||
      game.setResults?.length !== previous || game.gameInitialStates?.length !== previous ||
      !game.gameInitialStates.every((entry, i) => entry.gameNumber === i + 1 && entry.matchId === id) ||
      !remote || remote.lastCancellationRevision !== game.lastCancellationRevision ||
      remote.revision > game.revision) return false;
  const identity = JSON.stringify(matchIdentity(game));
  if (identity !== JSON.stringify(record.identity) || identity !== JSON.stringify(matchIdentity(remote))) return false;
  const token = stateToken(remote);
  return token === record.baseline || token === record.inFlight || token === stateToken(game);
}

export function startReview(game, tournament, data, localContinuation = false) {
  if (!tournament || !data || game.started || game.matchFinished || game.lastSetResult || game.score.teamA || game.score.teamB ||
      ![15,21].includes(game.gameFormat) ||
      !(game.gameNumber === 1 ? game.matchStatus === "idle" :
        [2,3].includes(game.gameNumber) && game.matchStatus === "live") ||
      (localContinuation ? game.gameNumber === 1 : !isPreparedMatchEligible(data, tournament, game))) return null;
  // Between games the roster, orientation and effective rules belong to the
  // running match. The bracket cache can become stale on a disconnect.
  const scheduled = localContinuation ? game.prematch : getPrematchPayload(data,tournament,game.prematch.matchId);
  const scheduledFormat = localContinuation
    ? data.matches.records.find(match => match.id === scheduled.tournamentMatchId)?.gameFormat
    : scheduled.gameFormat;
  const serving = game.gameNumber === 1 ? game.matchConfig.firstServerTeam : game.server.team;
  const positions = getRallyPositions(game);
  const court = ["left","right"].map(side => {
    const id = game.courtSides[side];
    const right = positions[id];
    const players = game.players[id];
    if (players[right]?.court !== "RIGHT" || players[1-right]?.court !== "LEFT") return null;
    return { side, team: game.teamInfo[id], role: id === serving ? "Server" : "Receiver",
      players: (side === "left" ? [players[1-right],players[right]] : [players[right],players[1-right]]) };
  });
  if (court.includes(null) || court[0].role === court[1].role) return null;
  return { tournament: tournament.name, format: tournament.gameFormat, scheduled: scheduledFormat,
    label: scheduled.matchLabel, round: scheduled.round, number: game.gameNumber, points: game.gameFormat, court };
}
