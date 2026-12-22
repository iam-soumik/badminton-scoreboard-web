import { deviceDisplayName } from "./deviceModel.js";
import { canOpenScreen, resolveRoles } from "./rolePolicy.js";
import { assignmentAfterRevocation } from "./accountPolicy.js";
import { canWriteLiveState, isCurrentPrimary, isPrimaryPullConfirmed } from "./deviceAuthority.js";
import { assignmentMatches, verifiedTournamentLiveData } from "./audioManagement.js";
import { getTournamentSwitchBlockReason } from "./tournamentSwitchValidation.js";
import { getConfirmedPrematchOptions } from "./prematchData.js";
import { ROUND_ORDER, getStartingRoundIssue, getActiveTournamentRound, getFinalConflict, getFinalParticipants, getMatchLabels, getRoundWinnerTeams, getTournamentMatchRound, getTournamentMatchSequence, isMatchCompleted, normalizeRound, parseTournamentMatchLabel, resolveLegacyWinnerTeam, resultMatchesTournamentMatch } from "./utility.js";

export const READINESS = Object.freeze({ ready: "Ready", warning: "Warning", blocking: "Blocking issue", manual: "Manual confirmation required", unknown: "Unable to verify" });
export const canAccessReadiness = permissions => Boolean(permissions && canOpenScreen("admin", permissions));
const { ready, warning, blocking, manual, unknown } = READINESS;
const check = (id, label, status, detail, action, target) => ({ id, label, status, detail, action, target });
const rounds = ROUND_ORDER;
const validId = id => typeof id === "string" && id.trim() === id && id.length > 0 && !id.includes("/");
const text = value => typeof value === "string" && value.trim().length > 0;
const bye = match => Boolean(match.bye || match.autoAdvance || match.autoAdvanced);
const label = match => match.label || match.id || "Unknown match";
const scopeOK = (item, id) => item.tournamentId == null || item.tournamentId === id;
const distinct = items => new Set(items).size === items.length;
const asReady = records => ({ records, status: "ready" });
const accountApproved = account => resolveRoles(account).length > 0;
const name = d => deviceDisplayName(d, d.id);
const resultIdentity = r => r.matchId || r.tournamentMatchId;

export function validateTournamentReadiness(tournament, snapshot) {
  const checks = [];
  const summary = { teamCount: null, matchCount: null, completed: null, advanced: null, pending: null, round: null, eligible: null };
  if (!tournament?.id || !tournament._serverVerified) {
    checks.push(check("configuration", "Active tournament", tournament === null ? blocking : unknown, tournament === null ? "No active tournament was confirmed." : "Active tournament configuration is not server verified.", "Verify or select the intended tournament.", "tournaments"));
    return { checks, summary };
  }
  const first = normalizeRound(tournament.firstRound), firstIndex = rounds.indexOf(first), count = Number(tournament.teamCount);
  const capacity = firstIndex >= 0 ? getMatchLabels(first).length * 2 : 0;
  const configIssue = getStartingRoundIssue(tournament);
  const validConfig = !configIssue && validId(tournament.id) && text(tournament.name) && Number.isInteger(count) && count >= 2 && count <= capacity && [15, 21].includes(tournament.gameFormat);
  checks.push(check("configuration", "Tournament configuration", validConfig ? ready : blocking, validConfig ? `${count} teams, ${tournament.gameFormat}-point games, first round ${first}.` : configIssue || "Invalid tournament identity, team count, starting round capacity, name or scoring format.", "Review Tournament Management; do not rewrite completed data.", "tournaments"));
  if (!snapshot || snapshot.tournamentId !== tournament.id || snapshot.status !== "ready") {
    checks.push(check("bracket", "Teams, match identities and results", unknown, "No successful current-tournament readiness scan. Cached bracket information cannot establish readiness.", "Run Readiness Check when connected."));
    return { checks, summary };
  }
  const { teams, matches, results, canonical } = snapshot;
  const teamIds = new Set(teams.map(t => t.id));
  const teamPairs = teams.map(t => Array.isArray(t.players) ? t.players.map(p => typeof p === "string" ? p.trim().toUpperCase() : "").sort().join("\u0000") : "");
  const badTeams = teams.filter(t => !validId(t.id) || !scopeOK(t, tournament.id) || !text(t.teamName) || !Array.isArray(t.players) || t.players.length !== 2 || !t.players.every(text) || t.players[0].trim().toLowerCase() === t.players[1].trim().toLowerCase());
  const teamErrors = badTeams.length || !distinct(teams.map(t => t.id)) || !distinct(teamPairs) || teams.length > count;
  checks.push(check("teams", "Registered teams and players", teamErrors ? blocking : teams.length < count ? warning : ready, `${teams.length}/${count} teams registered. ${teamErrors ? "Invalid team identity, player pair, duplicate pair or excess registered teams." : teams.length < count ? "Registration is incomplete; confirm the intended bracket or byes." : "Team identities and player pairs validated."}`, "Review Team Registration.", "teams"));
  const matchIssues = [], dependencyIssues = [], resultIssues = [], legacy = [], incomplete = [];
  if (!distinct(matches.map(m => m.id))) matchIssues.push("Duplicate match identities.");
  const slots = new Set(), roundTeam = new Set();
  for (const m of matches) {
    const round = getTournamentMatchRound(m), seq = getTournamentMatchSequence(m), index = rounds.indexOf(round);
    const participants = [m.teamAId, m.teamBId].filter(Boolean);
    const labelIdentity = parseTournamentMatchLabel(m.label || m.matchLabel);
    const invalidLabel = !labelIdentity.round || labelIdentity.round !== round || (labelIdentity.sequence !== Number.MAX_SAFE_INTEGER && labelIdentity.sequence !== seq) || (m.round && normalizeRound(m.round) !== round);
    const slot = `${round}:${seq}`;
    if (!validId(m.id) || invalidLabel || !scopeOK(m, tournament.id) || index < 0 || index < firstIndex || !Number.isInteger(seq) || seq < 1 || seq > getMatchLabels(round).length || slots.has(slot) || (m.gameFormat != null && ![15,21].includes(m.gameFormat))) matchIssues.push(`${label(m)}: invalid identity, round, slot, format or duplicated slot.`);
    slots.add(slot);
    if (participants.some(id => !teamIds.has(id)) || !distinct(participants) || (bye(m) ? participants.length < 1 : participants.length !== 2)) matchIssues.push(`${label(m)}: invalid or missing participants.`);
    for (const id of participants) {
      const key = `${round}:${id}`;
      if (roundTeam.has(key)) matchIssues.push(`${label(m)}: team already used in ${round}.`);
      roundTeam.add(key);
    }
    if (bye(m) && participants.length === 2 && !m.winnerTeamId && !results.some(r => resultMatchesTournamentMatch(r, m))) incomplete.push(`${label(m)}: recorded advancement has no resolved winner; verify before progressing.`);
    if (bye(m) && m.winnerTeamId && !participants.includes(m.winnerTeamId)) matchIssues.push(`${label(m)}: advancement winner is not a participant.`);
    if (index > firstIndex && firstIndex >= 0) {
      const previous = rounds[index - 1];
      const previousMatches = matches.filter(p => getTournamentMatchRound(p) === previous);
      const winners = new Set(getRoundWinnerTeams(previous, results, matches, teams).filter(e => e.team).map(e => e.team.id));
      for (const p of previousMatches.filter(bye)) {
        const ids = [p.teamAId, p.teamBId].filter(Boolean);
        const winner = p.winnerTeamId || (ids.length === 1 ? ids[0] : null);
        if (winner && ids.includes(winner)) winners.add(winner);
      }
      if (participants.some(id => !winners.has(id))) dependencyIssues.push(`${label(m)}: participant is not a confirmed previous-round winner or supported automatic advancement.`);
      if (round === "F") {
        const final = getFinalParticipants(matches, results, teams);
        if (!final.ready || final.teamA.id !== m.teamAId || final.teamB.id !== m.teamBId) dependencyIssues.push(`${label(m)}: Final must use confirmed SF1/SF2 winners in slot order.`);
      }
    }
  }
  const registeredInFirst = new Set(matches.filter(m => getTournamentMatchRound(m) === first).flatMap(m => [m.teamAId, m.teamBId].filter(Boolean)));
  if (registeredInFirst.size < teams.length) incomplete.push(`${teams.length - registeredInFirst.size} registered team(s) not yet assigned to first-round matches; verify intentional byes or complete setup.`);
  const finalConflict = getFinalConflict(matches, results);
  if (finalConflict) matchIssues.push(finalConflict);
  // Canonical and summary identities must agree. Legacy label-based results are
  // retained by the existing selectors, but cannot establish immutable storage.
  for (const [kind, records] of [["Permanent result", canonical], ["Result summary", results]]) {
    if (!distinct(records.map(r => r.id))) resultIssues.push(`${kind}: duplicate document identities.`);
    const associated = new Set();
    for (const r of records) {
      const candidates = matches.filter(m => resultMatchesTournamentMatch(r, m));
      const m = candidates[0], identity = resultIdentity(r);
      if (!validId(r.id) || !scopeOK(r, tournament.id) || candidates.length !== 1 || associated.has(m?.id) || (r.matchId && r.tournamentMatchId && r.matchId !== r.tournamentMatchId) || (r.resultDocumentId && r.resultDocumentId !== r.id)) { resultIssues.push(`${kind} ${r.id}: missing, duplicate, foreign or inconsistent match association.`); continue; }
      associated.add(m.id);
      if (identity !== m.id || r.id !== m.id) legacy.push(`${kind} ${r.id}: legacy identity; immutable canonical association requires review.`);
      const winner = resolveLegacyWinnerTeam(r, teams).team;
      const pair = [m.teamAId, m.teamBId];
      if (!winner || !pair.includes(winner.id) || (r.teamAId && !pair.includes(r.teamAId)) || (r.teamBId && !pair.includes(r.teamBId)) || (r.teamAId && r.teamBId && r.teamAId === r.teamBId) || (r.round && normalizeRound(r.round) !== getTournamentMatchRound(m))) resultIssues.push(`${kind} ${r.id}: participant, round or winner conflicts with its match.`);
    }
  }
  for (const r of canonical) {
    const counterpart = results.find(s => s.id === r.id);
    if (!counterpart || resultIdentity(counterpart) !== resultIdentity(r) || counterpart.winnerTeamId !== r.winnerTeamId || counterpart.teamAId !== r.teamAId || counterpart.teamBId !== r.teamBId || counterpart.winner !== r.winner || counterpart.winnerTeamName !== r.winnerTeamName || counterpart.round !== r.round || counterpart.matchLabel !== r.matchLabel) resultIssues.push(`Permanent result ${r.id}: summary missing or different. Recheck after synchronization.`);
  }
  for (const r of results) if (!canonical.some(c => c.id === r.id)) resultIssues.push(`Result summary ${r.id}: permanent result not found.`);
  const activeRound = getActiveTournamentRound(matches, results, tournament.firstRound, teams);
  const completed = matches.filter(m => isMatchCompleted(m, results)).length;
  const advanced = matches.filter(bye).length;
  const options = getConfirmedPrematchOptions({ teams: asReady(teams), matches: asReady(matches), results: asReady(results) }, tournament);
  Object.assign(summary, { teamCount: teams.length, matchCount: matches.length, completed, advanced, pending: matches.length - completed, round: activeRound, eligible: options.length });
  checks.push(check("matches", "Match configuration", matchIssues.length ? blocking : !matches.length || incomplete.length ? warning : ready, matchIssues.concat(incomplete).join(" ") || (matches.length ? `${matches.length} configured match slots validated.` : "No matches configured yet."), "Review Create Match; never delete completed matches.", "create-match"));
  checks.push(check("dependencies", "Round and winner dependencies", dependencyIssues.length ? blocking : ready, dependencyIssues.join(" ") || "Configured later-round participants validated against existing results and automatic advancement.", "Review round winners and match assignments.", "create-match"));
  checks.push(check("results", "Immutable match results", resultIssues.length ? blocking : legacy.length ? unknown : ready, resultIssues.concat(legacy).join(" ") || `${canonical.length} permanent result documents agree with their summaries and configured matches.`, "Inspect Match History; resolve acknowledgement or legacy identity before changing data.", "match-history"));
  const finalCompleted = matches.some(m => getTournamentMatchRound(m) === "F" && isMatchCompleted(m, results));
  const progress = activeRound ? options.length ? ready : blocking : finalCompleted ? ready : warning;
  checks.push(check("progression", "Current-round eligibility", progress, activeRound ? `${activeRound}: ${options.length} eligible pending match(es).` : finalCompleted ? "Final completed; no pending configured matches." : "No pending configured matches. Create the next eligible round or complete initial setup.", "Review Create Match and actual bracket; later rounds may be configured as winners become available.", "create-match"));
  return { checks, summary };
}

export function heartbeatDescription(value, now = Date.now()) {
  const stamp = typeof value?.toMillis === "function" ? value.toMillis() : typeof value?.seconds === "number" ? value.seconds * 1000 + (value.nanoseconds || 0) / 1e6 : typeof value === "number" ? value : value instanceof Date ? value.getTime() : NaN;
  if (!Number.isFinite(stamp) || stamp <= 0) return "No recorded heartbeat; physical availability unknown.";
  return `Last recorded heartbeat: ${new Date(stamp).toLocaleString()}. ${now >= stamp && now - stamp < 120000 ? "Recent" : "Stale or clock differs"}; physical availability not established.`;
}

export function validateDeviceReadiness({ tournament, snapshot, devices = [], devicesVerified, accountsByUid, now }) {
  const checks = [], standby = [], projectors = [];
  const verified = Boolean(devicesVerified && accountsByUid);
  const live = verifiedTournamentLiveData(snapshot?.live, tournament?.id);
  const authority = live?.authority;
  const primaries = devices.filter(d => d.mode === "primary");
  const role = d => resolveRoles(accountsByUid?.get(d.userId));
  const primary = primaries.length === 1 ? primaries[0] : null;
  const primaryAuthorized = Boolean(verified && primary && role(primary).includes("referee") && assignmentAfterRevocation(primary.authorityClaimedAt, accountsByUid.get(primary.userId)?.refereeRevokedAt));
  const formatDevice = d => ({ id: d.id, name: name(d), heartbeat: heartbeatDescription(d.lastHeartbeat, now) });
  if (verified) {
    standby.push(...devices.filter(d => d.mode === "standby" && role(d).includes("referee") && d.id !== authority?.deviceId).map(formatDevice));
    projectors.push(...devices.filter(d => d.mode === "projector" && accountApproved(accountsByUid.get(d.userId))).map(formatDevice));
  }
  checks.push(check("primary", "Primary assignment and account", !verified ? unknown : primaryAuthorized ? ready : blocking, !verified ? "Device roster or approved account directory is not server confirmed." : primary ? `${name(primary)}; ${role(primary).includes("referee") && assignmentAfterRevocation(primary.authorityClaimedAt, accountsByUid.get(primary.userId)?.refereeRevokedAt) ? "approved Referee account and assignment after revocation verified" : "Referee authorization missing, disabled, or assignment predates revocation"}. ${heartbeatDescription(primary.lastHeartbeat, now)}` : `${primaries.length} Primary devices recorded; exactly one is required.`, "Review Devices and Users; assign only an approved Referee.", "Devices"));
  const consistent = Boolean(primary && tournament?.id && authority?.tournamentId === tournament.id && primary.authorityTournamentId === tournament.id && Number.isSafeInteger(authority.epoch) && authority.epoch > 0 && isCurrentPrimary({ device: primary, deviceId: primary.id, authority, tournamentId: tournament.id }));
  checks.push(check("authority", "Primary authority", !verified || !live ? unknown : consistent ? ready : blocking, !verified || !live ? "Requires confirmed device and match state." : consistent ? `Server recorded authority epoch ${authority.epoch}.` : "Primary and tournament authority owner/epoch do not agree or authority is uninitialized.", "Review assignment; only existing safe authority procedures may change it.", "Devices"));
  const pulled = primaryAuthorized && consistent && primary.primaryAssignmentEpoch === authority.epoch && primary.manualPullConfirmedEpoch === authority.epoch && isPrimaryPullConfirmed(primary, tournament.id) && canWriteLiveState({ device: primary, authority, tournamentId: tournament.id }).allowed;
  checks.push(check("pull", "Mandatory Pull and confirmation", !verified || !live || !consistent || !primaryAuthorized ? unknown : pulled ? ready : blocking, pulled ? "Server records show current assignment epoch Pull confirmed. Operator still verifies restored state on Primary." : "A current confirmed Pull cannot be established for this assignment.", "Ask the referee on the assigned Primary device to open Scoreboard, select Pull Latest Match State, review and select Confirm Restored State."));
  checks.push(check("standby", "Eligible passive Standby", !verified ? unknown : standby.length ? ready : warning, !verified ? "Awaiting server-confirmed device/account information." : `${standby.length} approved Referee Standby device(s) recorded; availability must be checked physically.`, "Keep an eligible charged Standby accessible.", "Devices"));
  checks.push(check("projector", "Projector assignment", !verified ? unknown : projectors.length ? ready : warning, !verified ? "Awaiting server-confirmed device/account information." : `${projectors.length} approved Projector device(s) recorded; display connection must be checked physically.`, "Verify the assigned projector display.", "Devices"));
  const owner = devices.find(d => d.id === live?.audioAssignment?.deviceId);
  const audioValid = owner && accountApproved(accountsByUid?.get(owner.userId)) && (owner.mode !== "primary" || (owner.id === primary?.id && pulled)) && assignmentMatches({ assignment: live?.audioAssignment, game: live?.gameState, device: owner, authority, tournamentId: tournament?.id });
  checks.push(check("audio", "Audio assignment", !verified || !live ? unknown : !live.audioAssignment?.deviceId ? warning : audioValid ? ready : blocking, !verified || !live ? "Audio assignment not server verified." : !live.audioAssignment?.deviceId ? "Audio muted/unassigned; normal before match preparation." : audioValid ? `Recorded output: ${name(owner)}; physical playback not verified.` : "Recorded output is no longer eligible, approved, scoped or Pull-confirmed.", "Review Audio after match preparation; test actual output.", "Audio"));
  const safety = live && getTournamentSwitchBlockReason({ liveData: live });
  const finishedId = live?.gameState?.prematch?.tournamentMatchId || live?.gameState?.prematch?.matchId;
  const finishedUnacknowledged = live?.gameState?.matchStatus === "finished" && !snapshot?.canonical?.some(r => r.id === finishedId && resultIdentity(r) === finishedId);
  checks.push(check("safety", "Last server match and synchronization state", !live ? unknown : safety || finishedUnacknowledged ? warning : ready, !live ? "No verified match state." : safety || (finishedUnacknowledged ? "Finished match has no verified canonical result in this scan." : `Server match state: ${live.gameState?.matchStatus || "no match"}; no recorded switch blocker in this snapshot. This is not a remote synchronization guarantee.`), "Review Primary status, wait for acknowledgements and recheck at safe match boundaries."));
  checks.push(check("remote-recovery", "Remote recovery and pending local operations", unknown, "Admin cannot inspect another device's IndexedDB, unsent rallies or pending results from Firestore. Confirm on that device.", "Ask each operator to inspect local recovery and sync status; never discard unverified records."));
  checks.push(check("physical", "Physical device availability", manual, "Server assignments and heartbeat timestamps do not prove power, connectivity, projector or speaker operation.", "Complete the physical checklist below."));
  return { checks, primary: verified && primary ? formatDevice(primary) : null, standby, projectors };
}

export function overallReadiness(checks) {
  for (const status of [blocking, unknown, manual, warning]) if (checks.some(c => c.status === status)) return status;
  return checks.length ? ready : unknown;
}
