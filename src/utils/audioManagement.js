import { isCurrentPrimary, isPrimaryPullConfirmed } from "./deviceAuthority.js";
import { decodeCourtState } from "./rallyHistory.js";

// A match identity plus its preparation sequence; no authorization is carried
// over to a different selected match or to a fresh, unselected preparation.
export function audioScope(game) {
  const id = game?.prematch?.tournamentMatchId || game?.prematch?.matchId;
  return id ? JSON.stringify([game.tournamentMatchNumber ?? 1, id, game.preparationSessionId || null]) : null;
}
export function audioEligible(device, authority, tournamentId) {
  return !device?.deleted && !device?.retired && (device?.mode === "projector" || isCurrentPrimary({ device, deviceId: device?.id, authority, tournamentId }));
}
export function authorizedAdmin(device, uid) {
  return Boolean(uid && !device?.deleted && !device?.retired && (device?.permissions ? device.permissions.includes("admin") : device?.role === "admin") && device.userId === uid);
}
export function nextAudioAssignment(previous, { tournamentId, game, device, authority, actorId }) {
  if (device && (!audioScope(game) || !audioEligible(device, authority, tournamentId))) throw new Error("Select a prepared match and an eligible Primary or Projector.");
  return {
    tournamentId,
    scope: audioScope(game),
    deviceId: device?.id || null,
    mode: device?.mode || null,
    authorityEpoch: device?.mode === "primary" ? Number(authority.epoch) : null,
    revision: (Number(previous?.revision) || 0) + 1,
    updatedBy: actorId || null,
  };
}
export function assignmentMatches({ assignment, game, device, authority, tournamentId }) {
  return Boolean(assignment?.deviceId && audioScope(game) && assignment.tournamentId === tournamentId &&
    assignment.scope === audioScope(game) && assignment.deviceId === device?.id &&
    assignment.mode === device.mode && audioEligible(device, authority, tournamentId) &&
    (device.mode !== "primary" || (Number(assignment.authorityEpoch) === Number(authority.epoch) && isPrimaryPullConfirmed(device, tournamentId))));
}
export function shouldRevokeAudio(assignment, previousGame, nextGame) {
  return Boolean(assignment?.deviceId && (audioScope(previousGame) !== audioScope(nextGame) || assignment.scope !== audioScope(nextGame)));
}
export function revokeAudio(assignment, tournamentId, game, actorId) {
  return nextAudioAssignment(assignment, { tournamentId, game, actorId });
}
export function revokeOnModeChange(assignment, deviceId, mode) {
  return Boolean(assignment?.deviceId === deviceId && assignment.mode !== mode);
}
export function revokeOnPrimaryHandover(assignment, deviceId, epoch) {
  return Boolean(assignment?.deviceId && (
    (assignment.mode === "primary" && (assignment.deviceId !== deviceId || Number(assignment.authorityEpoch) !== Number(epoch))) ||
    (assignment.deviceId === deviceId && assignment.mode !== "primary")
  ));
}

function scoreText(game, rally) {
  const after = decodeCourtState(rally.after);
  const server = after?.server?.team || rally.winnerTeam;
  const other = server === "teamA" ? "teamB" : "teamA";
  const score = rally.score;
  const end = game.setResults?.[rally.gameNumber - 1];
  const terminal = end?.teamA === score.teamA && end?.teamB === score.teamB;
  if (terminal) {
    const result = `Game over. ${score[rally.winnerTeam]} ${score[rally.winnerTeam === "teamA" ? "teamB" : "teamA"]}.`;
    if (game.matchFinished && rally.gameNumber === game.setResults.length) return `${result} ${game.teamInfo[rally.winnerTeam]} wins the match ${game.gamesWon[rally.winnerTeam]} to ${game.gamesWon[rally.winnerTeam === "teamA" ? "teamB" : "teamA"]}.`;
    return result;
  }
  const target = game.gameFormat === 21 ? 21 : 15;
  const threshold = target === 21 ? 11 : 8;
  const service = rally.server?.team !== server ? `Service over. ${game.teamInfo[server]} to serve. ` : "";
  const deuce = score.teamA === score.teamB && score.teamA >= target - 1 ? " Deuce." : "";
  const swap = rally.gameNumber === 3 && score[rally.winnerTeam] === threshold && score[other] < threshold ? " Change court sides." : "";
  return `${service}${score[server]} ${score[other]}.${deuce}${swap}`;
}

// No backlogs: at most the newest newly observed event per confirmed snapshot.
// A game start is not a rally; a new revision of an existing event (court
// confirmation, Undo of a later point) is never a second score announcement.
export function newestAnnouncement(game, previousRevision) {
  if (Object.hasOwn(game, "latestAnnouncement")) return game.latestAnnouncement?.revision > previousRevision ? game.latestAnnouncement : null;
  const rallies = (game.rallyHistory || []).filter(r => r.eventId && Number(r.revision) > previousRevision);
  const starts = (game.gameInitialStates || []).filter(s => Number(s.revision) > previousRevision);
  const rally = rallies.at(-1), start = starts.at(-1);
  if (start && (!rally || start.revision > rally.revision)) {
    const team = decodeCourtState(start.court)?.server.team;
    return { key: `start:${start.gameNumber}:${start.revision}`, timestamp: start.timestamp, text: `${start.gameNumber === 1 ? "Match starts. " : ""}Game ${start.gameNumber}. ${game.teamInfo?.[team] || ""} to serve. Love all.` };
  }
  return rally ? { key: rally.eventId, timestamp: rally.timestamp, text: scoreText(game, rally) } : null;
}

export function createAudioController({ play, cancel, now = Date.now }) {
  let previous = null, maxAssignment = -1, maxGame = -1, scope = null, assignmentKey = null, ready = false, tournament = null;
  const seen = new Set();
  function suspend() {
    if (ready) cancel();
    ready = false;
    previous = null;
  }
  function pausePending() {
    if (ready) cancel();
    ready = false;
  }
  function observe({ data, verified, online, initialized, device, tournamentId, blocked = false, baselineOnly = false, pendingOnly = false }) {
    if (tournament !== tournamentId) {
      suspend(); maxAssignment = -1; maxGame = -1; assignmentKey = null; scope = null; seen.clear(); tournament = tournamentId;
    }
    const game = data?.gameState;
    const assignment = data?.audioAssignment;
    const revision = Number(data?.revision ?? game?.revision ?? -1);
    const assignmentRevision = Number(assignment?.revision ?? 0);
    const nextScope = audioScope(game);
    if (pendingOnly && online) { pausePending(); return false; }
    if (!verified || !online) { suspend(); return false; }
    const key = JSON.stringify([assignmentRevision, assignment?.deviceId, assignment?.mode, assignment?.authorityEpoch, nextScope]);
    if (assignmentRevision < maxAssignment || (nextScope === scope && revision < maxGame) ||
        (assignmentRevision === maxAssignment && assignment?.deviceId && assignmentKey !== null && key !== assignmentKey)) { suspend(); return false; }
    maxAssignment = Math.max(maxAssignment, assignmentRevision);
    maxGame = nextScope === scope ? Math.max(maxGame, revision) : revision;
    const changed = key !== assignmentKey || nextScope !== scope;
    const allowed = !blocked && initialized && assignmentMatches({ assignment, game, device, authority: data?.authority, tournamentId });
    if (!allowed || changed) suspend();
    if (nextScope !== scope) seen.clear();
    assignmentKey = key; scope = nextScope;
    if (!allowed) return false;
    const baseline = previous;
    ready = true;
    previous = revision;
    if (baselineOnly || baseline == null || changed || revision <= baseline) return true;
    const event = newestAnnouncement(game, baseline);
    // If the browser never noticed a network partition, an old local rally
    // may arrive on reconnection as a new server commit. Drop old timestamps.
    if (event && Number.isFinite(event.timestamp) && Math.abs(now() - event.timestamp) <= 10000 && !seen.has(event.key)) {
      seen.add(event.key);
      // The revision watermark also prevents old events restored by Undo from
      // playing; bound the set even for exceptionally long sessions.
      if (seen.size > 512) seen.delete(seen.values().next().value);
      play(event.text);
    }
    return true;
  }
  return { observe, suspend, pausePending, manual(text) { if (!ready || !text) return false; play(text); return true; } };
}

// An empty tournament and absent listener snapshot are both normal at bootstrap.
export function verifiedTournamentLiveData(snapshot, tournamentId) {
  return tournamentId && snapshot?.tournamentId === tournamentId && snapshot.verified ? snapshot.data : null;
}
