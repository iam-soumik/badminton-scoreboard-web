import { getRallyPositions } from "./rallyHistory.js";
import { getPrematchPayload, isPreparedMatchEligible } from "./prematchData.js";

export function reviewStillCurrent(review, { key, token, epoch, ready, details }) {
  return Boolean(review && ready && key === review.key && token === review.token && epoch === review.epoch &&
    JSON.stringify(details) === JSON.stringify(review.details));
}

export function startReview(game, tournament, data) {
  if (!tournament || !data || game.started || game.matchFinished || game.lastSetResult || game.score.teamA || game.score.teamB ||
      ![15,21].includes(game.gameFormat) ||
      !(game.gameNumber === 1 ? game.matchStatus === "idle" :
        [2,3].includes(game.gameNumber) && game.matchStatus === "live") ||
      !isPreparedMatchEligible(data, tournament, game)) return null;
  const scheduled = getPrematchPayload(data,tournament,game.prematch.matchId);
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
  return { tournament: tournament.name, format: tournament.gameFormat, scheduled: scheduled.gameFormat,
    label: scheduled.matchLabel, round: scheduled.round, number: game.gameNumber, points: game.gameFormat, court };
}
