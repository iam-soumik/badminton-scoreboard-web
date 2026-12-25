import { newestAnnouncement } from "./audioManagement.js";

export const PUBLIC_GAME_FIELDS = ["gameFormat", "score", "players", "courtSides", "server", "gameNumber", "gamesWon", "setResults", "started", "matchFinished", "teamInfo", "prematch", "matchTiming", "matchStatus", "tournamentMatchNumber", "preparationSessionId", "lastCancellationRevision", "revision"];
export const PUBLIC_RESULT_FIELDS = ["matchNumber", "matchId", "tournamentMatchId", "matchLabel", "round", "teamAId", "teamAName", "teamBId", "teamBName", "winnerTeamId", "winnerTeamName", "winner", "gamesWon", "setResults", "durationSeconds", "gameFormat", "completedAt", "createdAt", "timestamp", "tournamentId", "resultDocumentId"];
const pick = (value, fields) => Object.fromEntries(fields.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
export function projectLive(data) {
  const game = data?.gameState;
  const publicGame = game ? pick(game, PUBLIC_GAME_FIELDS) : null;
  if (game) {
    const last = newestAnnouncement(game, -1);
    const rev = Math.max(Number(game.rallyHistory?.at(-1)?.revision ?? -1), Number(game.gameInitialStates?.at(-1)?.revision ?? -1));
    publicGame.latestAnnouncement = last ? { ...last, revision: rev } : null;
  }
  return { gameState: publicGame, revision: data?.revision ?? 0, tournamentId: data?.tournamentId ?? null, authority: data?.authority ?? null, audioAssignment: data?.audioAssignment ?? null };
}
export function projectResult(data) { return pick(data, PUBLIC_RESULT_FIELDS); }
// Full state and allowlisted public projection are committed together.
export function writeProjectedLive(tx, fullRef, publicRef, previous, patch) {
  tx.set(fullRef, patch, { merge: true });
  if (publicRef) tx.set(publicRef, projectLive({ ...previous, ...patch }));
}
