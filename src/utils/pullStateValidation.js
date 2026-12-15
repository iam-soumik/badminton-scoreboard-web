import { getTournamentMatchIdentity } from "./resultIdentity.js";

export function validatePullServerData({ serverData, tournamentId }) {
  const serverGame = serverData?.gameState || null;
  if (serverData?.tournamentId && serverData.tournamentId !== tournamentId) {
    throw new Error("The server match belongs to a different tournament");
  }
  if (serverGame?.tournamentId && serverGame.tournamentId !== tournamentId) throw new Error("The server game belongs to a different tournament");
  if (serverGame && serverGame.revision != null && serverData.revision != null && Number(serverData.revision) !== Number(serverGame.revision)) throw new Error("The server match revision does not match the restored game");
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
