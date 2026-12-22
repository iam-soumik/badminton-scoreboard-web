import { canonical } from "./durableRecovery.js";

const pendingSync = value => value === true || ["pending", "syncing", "failed", "error", "saving", "offline", "conflict"].includes(value);
const pendingResult = value => ["pending", "syncing", "failed", "error", "saving", "delete-pending", "delete-failed", "deleting"].includes(value);
// Use legacy pointer state only when no canonical live document is available.
export function switchingGame(liveData, activeData = {}) {
  return liveData != null ? liveData.gameState || {} : activeData.liveMatch || {};
}
export function getTournamentSwitchBlockReason({ liveData, activeData = {}, primary, verifyPrimary = false, tournamentId } = {}) {
  const game = switchingGame(liveData, activeData), live = liveData || {};
  if (game.matchStatus === "live" || game.matchStatus === "paused" || (game.started === true && game.matchFinished !== true)) return game.matchStatus === "paused"
    ? "Tournament switching is blocked because the current match is paused. Resume and finish it first."
    : "Tournament switching is blocked because a match is currently ongoing. Finish the match first.";
  if (pendingSync(game.syncPending) || pendingSync(live.syncPending) || pendingSync(game.syncStatus) || pendingSync(live.syncStatus)) return "Tournament switching is blocked because live-state synchronization is still pending or failed.";
  if (pendingResult(game.resultSyncStatus) || pendingResult(live.resultSyncStatus) || game.resultDeletePending === true || live.resultDeletePending === true) return "Tournament switching is blocked because permanent result persistence or deletion is still pending or failed.";
  if ([game, live].some(d => d.recoveryPending === true || d.pendingRecovery === true || d.pendingLive === true || d.resultOperation || d.handoverPending === true)) return "Tournament switching is blocked because recorded recovery or authority handover is unresolved.";
  if (verifyPrimary && live.authority?.deviceId) {
    const a = live.authority;
    if (!primary || primary.deleted || primary.retired || primary.mode !== "primary" || primary.deviceId !== a.deviceId || a.tournamentId !== tournamentId || primary.authorityTournamentId !== tournamentId || primary.authorityEpoch !== a.epoch || primary.primaryAssignmentEpoch !== a.epoch || primary.requiresManualPull !== false || primary.lastPulledAuthorityEpoch !== a.epoch || primary.manualPullConfirmedEpoch !== a.epoch) return "Tournament switching is blocked because Primary authority handover or Mandatory Pull confirmation is incomplete. On the assigned Primary device, open Scoreboard, Pull Latest Match State, review and select Confirm Restored State first.";
  }
  return null;
}
export function switchResultMatches(game, result, tournamentId) {
  const id = game?.prematch?.tournamentMatchId || game?.prematch?.matchId;
  if (!id || !result || result.tournamentId !== tournamentId || result.resultDocumentId !== id || result.tournamentMatchId !== id || result.matchId !== id || !game.gamesWon || !game.prematch?.teamAId || !game.prematch?.teamBId) return false;
  const winner = game.gamesWon.teamA > game.gamesWon.teamB ? game.prematch.teamAId : game.prematch.teamBId;
  return result.teamAId === game.prematch.teamAId && result.teamBId === game.prematch.teamBId && result.winnerTeamId === winner && ["gamesWon","setResults","rallyHistory","gameInitialStates"].every(k => canonical(result[k] ?? []) === canonical(game[k] ?? []));
}
