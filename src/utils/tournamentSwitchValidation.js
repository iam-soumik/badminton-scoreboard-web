/** Returns a user-facing safety reason, or null when switching is safe. */
export function getTournamentSwitchBlockReason({ liveData = {}, activeData = {} } = {}) {
  const game = liveData.gameState || activeData.liveMatch || {};
  if (game.matchStatus === "live" || game.matchStatus === "paused") {
    return game.matchStatus === "paused"
      ? "Tournament switching is blocked because the current match is paused. Resume and finish it first."
      : "Tournament switching is blocked because a match is currently ongoing. Finish the match first.";
  }
  if (game.syncPending === true || liveData.syncPending === true) {
    return "Tournament switching is blocked because live-state synchronization is still pending.";
  }
  if (game.resultSyncStatus === "syncing" || game.resultSyncStatus === "pending" || liveData.resultSyncStatus === "pending") {
    return "Tournament switching is blocked because permanent result persistence is still pending.";
  }
  return null;
}
