import { getTournamentMatchIdentity } from "./resultIdentity.js";

export function validatePullServerData({ serverData, tournamentId }) {
  const serverGame = serverData?.gameState || null;
  if (serverData?.tournamentId && serverData.tournamentId !== tournamentId) {
    throw new Error("The server match belongs to a different tournament");
  }
  if (serverGame && serverGame.matchStatus !== "idle") {
    try {
      getTournamentMatchIdentity(serverGame);
    } catch {
      throw new Error("The server match has no valid immutable match identity");
    }
  }
  return {
    serverGame,
    revision: Number(serverData?.revision) || 0,
    hasLiveMatch: Boolean(serverGame),
  };
}
