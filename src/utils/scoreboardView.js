import { restartSetup } from "./matchCancellation.js";
// Presentation policy only. Account roles and device authority remain enforced
// independently by ScoreboardScreen and the Firestore rules.
export function scoreboardViewFor(permissions, screen) {
  return screen === "scoreboard" && permissions.referee ? "scoring" : "display";
}

export function liveSnapshotStatus(snapshot) {
  return snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? "cached" : "connected";
}

export function displaySnapshotUpdate(snapshot) {
  const data = snapshot.data();
  const status = liveSnapshotStatus(snapshot);
  return { status, replace: Boolean(data || status === "connected"), game: data?.gameState ?? null, authority: data?.authority ?? null };
}

export function liveErrorStatus(error) {
  return ["permission-denied", "unauthenticated"].includes(error?.code) ? "permission-denied" : "error";
}

export function hasDisplayedMatch(game) {
  return Boolean(game && !restartSetup(game) && (game.matchStatus !== "idle" || game.prematch?.tournamentMatchId || game.prematch?.matchId));
}

export function readOnlyDescription(device, projectorView = false) {
  const mode = device?.mode;
  const modeLabel = projectorView || mode === "projector" ? "Projector display mode." :
    mode === "standby" ? "Standby device." : mode === "active" ? "Active device." : "Read-only display.";
  const roles = device?.permissions || [];
  const guidance = !roles.includes("referee")
    ? roles.includes("admin")
      ? "This Admin account is not authorized for scoring. In Admin Panel, assign an approved Referee's device as Primary; start the match from that Referee's Scoreboard."
      : "This account is not authorized for scoring. Only an approved Referee assigned as Primary can start or score a match."
    : projectorView || mode === "projector"
      ? "This display is read-only. Use the assigned Primary Referee's Scoreboard to start and score matches."
      : "Match controls are read-only. Ask Admin to assign this Referee device as Primary if it should control the match.";
  return { title: modeLabel, guidance };
}

export function liveConnectionMessage(status, hasGame = false) {
  const suffix = hasGame ? " Showing the last received score." : "";
  if (status === "permission-denied") return "Permission denied while reading the live scoreboard. Contact the tournament administrator." + suffix;
  if (status === "error") return "Live scoreboard synchronization unavailable. Check the connection and reload to retry." + suffix;
  if (status === "cached") return hasGame ? "Showing cached score while waiting for server confirmation." : "Waiting for server confirmation of the live scoreboard.";
  if (status === "connecting") return "Connecting to Firebase…";
  return "";
}

export function readOnlyWaitingMessage(status, authority, game) {
  const connection = liveConnectionMessage(status, hasDisplayedMatch(game));
  if (connection) return connection;
  if (!authority?.deviceId) return "No Primary assigned for this tournament.";
  if (!hasDisplayedMatch(game) || game.matchStatus === "idle") return "Waiting for Primary to start a match.";
  return "";
}

export function tournamentWaitingMessage(tournament, errorStatus, admin) {
  if (errorStatus === "permission-denied") return "Permission denied while reading the active tournament. Contact the tournament administrator.";
  if (errorStatus === "error") return "Unable to synchronize the active tournament. Check the connection and reload to retry.";
  if (tournament === undefined) return "Connecting to Firebase and loading the active tournament…";
  if (!tournament) return admin ? "No active tournament. Create or activate one in Tournament Management." : "No active tournament. Ask the tournament administrator to activate one.";
  return "";
}
