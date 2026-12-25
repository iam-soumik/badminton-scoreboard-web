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
  const service = rally.server?.team !== server ? "Service over. " : "";
  const swap = rally.gameNumber === 3 && score[rally.winnerTeam] === threshold && score[other] < threshold ? " Change court sides." : "";
  return `${service}${score[server]} ${score[other]}.${swap}`;
}

// No backlogs: at most the newest newly observed event per confirmed snapshot.
// A game start is not a rally; a new revision of an existing event (court
// confirmation, Undo of a later point) is never a second score announcement.
export function newestAnnouncement(game, previousRevision) {
  if (Object.hasOwn(game, "latestAnnouncement")) {
    const event = game.latestAnnouncement;
    if (!(event?.revision > previousRevision)) return null;
    // Older Primary builds can publish the former service phrase and tied-score suffix.
    const text = typeof event.text === "string" ? event.text
      .replace(/(\d+ \d+\.) Deuce\.$/, "$1")
      .replace(/^Service over\. .+ to serve\. (?=\d+ \d+\.)/s, "Service over. ") : event.text;
    return text === event.text ? event : { ...event, text };
  }
  const rallies = (game.rallyHistory || []).filter(r => r.eventId && Number(r.revision) > previousRevision);
  const starts = (game.gameInitialStates || []).filter(s => Number(s.revision) > previousRevision);
  const rally = rallies.at(-1), start = starts.at(-1);
  if (start && (!rally || start.revision > rally.revision)) {
    const team = decodeCourtState(start.court)?.server.team;
    return { key: `start:${start.gameNumber}:${start.revision}`, timestamp: start.timestamp, text: `${start.gameNumber === 1 ? "Match starts. " : ""}Game ${start.gameNumber}. ${game.teamInfo?.[team] || ""} to serve. Love all.` };
  }
  return rally ? { key: rally.eventId, timestamp: rally.timestamp, text: scoreText(game, rally) } : null;
}

// Playback uses the already permitted view, not the legacy assignment. Passive
// Standby Scoreboard has no rally feed; explicit public display is permitted.
export function localAudioEligible({ device, authority, tournamentId, publicView = false }) {
  if (!device?.id || device.deleted || device.retired) return false;
  if (device.mode === "primary") return isCurrentPrimary({ device, deviceId: device.id, authority, tournamentId }) && isPrimaryPullConfirmed(device, tournamentId);
  return ["active", "projector"].includes(device.mode) || (publicView && device.mode === "standby");
}

export function createAudioController({ play, cancel, now = Date.now }) {
  let previous = null, maxGame = -1, maxEpoch = -1, matchNumber = -1, scope = null, key = null, ready = false, tournament = null;
  const seen = new Set(), retiredScopes = new Set();
  function suspend() {
    if (ready) cancel();
    ready = false;
    previous = null;
  }
  function pausePending() {
    if (ready) cancel();
    ready = false;
  }
  function observe({ data, verified, online, initialized, device, tournamentId, enabled = true, publicView = false, blocked = false, baselineOnly = false, pendingOnly = false }) {
    if (tournament !== tournamentId) {
      suspend(); maxGame = -1; maxEpoch = -1; matchNumber = -1; key = null; scope = null; seen.clear(); retiredScopes.clear(); tournament = tournamentId;
    }
    const game = data?.gameState;
    const revision = Number(data?.revision ?? game?.revision ?? -1);
    const number = Number(game?.tournamentMatchNumber ?? 1);
    const epoch = Number(data?.authority?.epoch ?? 0);
    const nextScope = audioScope(game);
    if (!enabled || blocked || !initialized) suspend();
    if (pendingOnly && online) { pausePending(); return false; }
    if (!verified || !online || !tournamentId || (data?.tournamentId && data.tournamentId !== tournamentId)) { suspend(); return false; }
    if (epoch < maxEpoch || number < matchNumber || (nextScope && retiredScopes.has(nextScope)) ||
        (nextScope === scope && revision < maxGame)) { suspend(); return false; }
    const nextKey = JSON.stringify([device?.id, device?.mode, publicView, data?.authority?.deviceId, epoch, nextScope]);
    const changed = nextKey !== key;
    if (scope && nextScope !== scope) retiredScopes.add(scope);
    maxEpoch = Math.max(maxEpoch, epoch);
    matchNumber = Math.max(matchNumber, number);
    maxGame = nextScope === scope ? Math.max(maxGame, revision) : revision;
    const allowed = Boolean(enabled && !blocked && initialized && nextScope && localAudioEligible({ device, authority: data?.authority, tournamentId, publicView }));
    if (!allowed || changed) suspend();
    if (nextScope !== scope) seen.clear();
    key = nextKey; scope = nextScope;
    if (!allowed) return false;
    const baseline = previous;
    ready = true;
    previous = revision;
    if (baselineOnly || baseline == null || changed || revision <= baseline) return true;
    const event = newestAnnouncement(game, baseline);
    if (event && Number.isFinite(event.timestamp) && Math.abs(now() - event.timestamp) <= 10000 && !seen.has(event.key)) {
      seen.add(event.key);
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
