import { buildRallyHistoryPayload } from "./rallyHistory.js";
import { durationSeconds } from "./matchClock.js";

export default function confirmAction(message) {
  return window.confirm(message)
}

const ROUND_ALIASES = {
  SUPER32: "SUPER32",
  "SUPER 32": "SUPER32",
  S32: "SUPER32",
  PREQF: "PREQF",
  PQF: "PREQF",
  "PRE QF": "PREQF",
  "PRE QUARTER FINAL": "PREQF",
  "PRE QUARTER FINALS": "PREQF",
  "PRE-QUARTER FINAL": "PREQF",
  "PRE-QUARTER FINALS": "PREQF",
  "PRELIMINARY QUARTER FINAL": "PREQF",
  QF: "QF",
  QUARTERFINAL: "QF",
  "QUARTER FINAL": "QF",
  "QUARTER FINALS": "QF",
  SF: "SF",
  SEMIFINAL: "SF",
  "SEMI FINAL": "SF",
  "SEMI FINALS": "SF",
  "SEMI-FINAL": "SF",
  "SEMI-FINALS": "SF",
  F: "F",
  FINAL: "F",
  FINALS: "F",
};

const ROUND_PRIORITY = {
  SUPER32: 10,
  PREQF: 20,
  QF: 30,
  SF: 40,
  F: 50,
};

export const ROUND_ORDER = Object.freeze(["SUPER32", "PREQF", "QF", "SF", "F"]);
const STARTING_ROUNDS = Object.freeze({ 2: "F", 4: "SF", 8: "QF", 16: "PREQF", 32: "SUPER32" });
export const SUPPORTED_TEAM_COUNTS = Object.freeze([2, 4, 8, 16, 32]);
export const getStartingRound = teamCount => STARTING_ROUNDS[Number(teamCount)] || null;

// Older documents without a declared size retain their historical display
// behavior; Readiness still reports missing configuration as invalid.
export function getStartingRoundIssue(tournament) {
  if (tournament?.teamCount == null) return "";
  const expected = getStartingRound(tournament.teamCount);
  if (!expected) return `Unsupported tournament size: ${tournament.teamCount}. Review Tournament Management.`;
  if (normalizeRound(tournament.firstRound) !== expected) return `${tournament.teamCount}-team tournament has starting round ${tournament.firstRound || "missing"}; expected ${expected}. Review Tournament Management. Existing bracket data has not been changed.`;
  return "";
}

export function getMatchLabels(round) {
  round = normalizeRound(round);
  if (round === "F") return ["Final"];
  const map = {
    SUPER32: 16,
    PREQF: 8,
    QF: 4,
    SF: 2
  };
  const count = map[round] || 1;
  return Array.from({ length: count }, (_, i) => `${round === "PREQF" ? "PQF" : round}${i + 1}`);
}

export function normalizeText(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function normalizeRound(round) {
  const text = normalizeText(round);
  return ROUND_ALIASES[text] || ROUND_ALIASES[text.replace(/\s+/g, "")] || text;
}

export function getRoundPriority(round) {
  const normalized = normalizeRound(round);
  return ROUND_PRIORITY[normalized] || 999;
}

export function parseTournamentMatchLabel(label) {
  const text = normalizeText(label);

  if (!text) {
    return { round: "", sequence: Number.MAX_SAFE_INTEGER };
  }

  for (const [alias, round] of Object.entries(ROUND_ALIASES)) {
    const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escapedAlias}\\s*(\\d+)?$`);
    const compactPattern = new RegExp(`^${escapedAlias.replace(/\s+/g, "")}(\\d+)?$`);
    const match = text.match(pattern) || text.replace(/\s+/g, "").match(compactPattern);

    if (match) {
      return {
        round,
        sequence: match[1] ? Number(match[1]) : round === "F" ? 1 : Number.MAX_SAFE_INTEGER,
      };
    }
  }

  const sequenceMatch = text.match(/(\d+)\s*$/);
  return {
    round: normalizeRound(text.replace(/\d+\s*$/, "").trim()),
    sequence: sequenceMatch ? Number(sequenceMatch[1]) : Number.MAX_SAFE_INTEGER,
  };
}

export function getTournamentMatchRound(match) {
  const round = normalizeRound(match?.round);
  if (ROUND_PRIORITY[round]) return round;
  const parsed = parseTournamentMatchLabel(match?.label || match?.matchLabel || match?.round).round;
  return parsed || round;
}

export function getMatchDisplayLabel(match) {
  const label = match?.label || match?.matchLabel || "";
  const round = getTournamentMatchRound(match);
  if (round === "F") return "Final";
  const parsed = parseTournamentMatchLabel(label);
  if (round === "PREQF" && Number.isSafeInteger(parsed.sequence) && parsed.sequence !== Number.MAX_SAFE_INTEGER) return `PQF${parsed.sequence}`;
  return label;
}

export function getFinalConflict(matches = [], results = []) {
  const finals = matches.filter(match => getTournamentMatchRound(match) === "F");
  if (finals.length > 1) return `Conflicting Final matches: ${finals.map(m => `${m.label || "Final"} (${m.id})`).join(", ")}. Resolve the conflict before playing or creating a Final.`;
  const historical = results.filter(r => getTournamentMatchRound(r) === "F");
  if (finals.length === 1 && historical.some(r => !resultMatchesTournamentMatch(r, finals[0]))) return "Conflicting historical Final result does not match the existing Final identity. Resolve the conflict before playing or creating a Final.";
  return "";
}

// Resolve by actual semifinal slot, never by the order in which results arrive.
export function getFinalParticipants(matches = [], results = [], teams = []) {
  const semifinals = matches.filter(m => getTournamentMatchRound(m) === "SF");
  const slots = [1, 2].map(number => {
    const candidates = semifinals.filter(m => getTournamentMatchSequence(m) === number);
    if (candidates.length !== 1) return null;
    const match = candidates[0];
    const matching = results.filter(r => resultMatchesTournamentMatch(r, match));
    const bye = match.bye || match.autoAdvanced || match.autoAdvance;
    const winnerId = match.winnerTeamId || (bye && [match.teamAId, match.teamBId].filter(Boolean).length === 1 ? match.teamAId || match.teamBId : null);
    const resolved = matching.length ? matching.map(result => resolveLegacyWinnerTeam(result, teams).team) : [resolveLegacyWinnerTeam(bye && winnerId ? { winnerTeamId: winnerId } : null, teams).team];
    const team = resolved[0];
    if (!team || resolved.some(candidate => candidate?.id !== team.id)) return null;
    if (match.teamAId && match.teamBId && ![match.teamAId, match.teamBId].includes(team.id)) return null;
    return !teams.length || teams.some(t => t.id === team.id) ? team : null;
  });
  return { teamA: slots[0], teamB: slots[1], ready: Boolean(semifinals.length === 2 && slots[0] && slots[1] && slots[0].id !== slots[1].id) };
}

export function resolveFinalMatch(match, matches, results, teams, firstRound) {
  if (getTournamentMatchRound(match) !== "F") return match;
  if (getFinalConflict(matches, results)) return null;
  if (normalizeRound(firstRound) === "F" || (!firstRound && !matches.some(m => getTournamentMatchRound(m) === "SF"))) return match;
  const { teamA, teamB, ready } = getFinalParticipants(matches, results, teams);
  return ready ? { ...match, teamAId: teamA.id, teamBId: teamB.id } : null;
}

export function getTournamentMatchSequence(match) {
  const labelInfo = parseTournamentMatchLabel(match?.label);
  const rawNumber = match?.matchNumber ?? match?.sequence ?? match?.order;
  const structuredNumber = Number(rawNumber);

  if (Number.isFinite(structuredNumber)) {
    return structuredNumber;
  }

  return labelInfo.sequence;
}

export function sortTournamentMatches(matches) {
  return [...(matches || [])].sort((a, b) => {
    const roundDiff = getRoundPriority(getTournamentMatchRound(a)) - getRoundPriority(getTournamentMatchRound(b));
    if (roundDiff !== 0) return roundDiff;

    const sequenceDiff = getTournamentMatchSequence(a) - getTournamentMatchSequence(b);
    if (sequenceDiff !== 0) return sequenceDiff;

    return String(a?.label || "").localeCompare(String(b?.label || ""), undefined, { numeric: true });
  });
}

export function isMatchReady(match, teams = null) {
  if (!match) return false;
  if (match.bye || match.autoAdvanced || match.autoAdvance) return false;
  if (!match.teamAId || !match.teamBId) return false;

  if (!teams) return true;

  const teamIds = new Set((teams || []).map(team => team.id));
  return teamIds.has(match.teamAId) && teamIds.has(match.teamBId);
}

function sameResultRound(result, match) {
  const resultRound = normalizeRound(result?.round || parseTournamentMatchLabel(result?.matchLabel).round);
  const matchRound = getTournamentMatchRound(match);
  return !resultRound || !matchRound || resultRound === matchRound;
}

function sameResultLabel(result, match) {
  if (normalizeText(result?.matchLabel) === normalizeText(match?.label)) {
    return true;
  }

  const resultLabel = parseTournamentMatchLabel(result?.matchLabel);
  const matchLabel = parseTournamentMatchLabel(match?.label);

  return Boolean(
    resultLabel.round &&
    matchLabel.round &&
    resultLabel.round === matchLabel.round &&
    resultLabel.sequence === matchLabel.sequence
  );
}

export function resultMatchesTournamentMatch(result, match) {
  if (!result || !match) return false;

  const resultMatchId = result.matchId || result.tournamentMatchId;
  const matchId = match.id || match.matchId || match.tournamentMatchId;

  if (resultMatchId && matchId) {
    return resultMatchId === matchId;
  }

  return sameResultLabel(result, match) && sameResultRound(result, match);
}

export function isMatchCompleted(match, results = []) {
  if (!match) return false;
  if (match.bye || match.autoAdvanced || match.autoAdvance) return true;

  return (results || []).some(result => {
    return resultMatchesTournamentMatch(result, match);
  });
}

// A 32-team bracket requires every numbered slot (including explicit byes) to
// be resolved before the next round can be played. Do not compact missing slots.
export function getCompleteRoundWinners(round, matches = [], results = [], teams = []) {
  const slots = matches.filter(m => getTournamentMatchRound(m) === round);
  const count = getMatchLabels(round).length;
  if (slots.length !== count) return null;
  const winners = [], used = new Set();
  for (let i = 1; i <= count; i++) {
    const candidates = slots.filter(m => getTournamentMatchSequence(m) === i);
    if (candidates.length !== 1) return null;
    const m = candidates[0], participants = [m.teamAId, m.teamBId].filter(Boolean);
    const recorded = results.filter(r => resultMatchesTournamentMatch(r, m));
    const bye = m.bye || m.autoAdvanced || m.autoAdvance;
    if (participants.length < (bye ? 1 : 2) || new Set(participants).size !== participants.length || participants.some(id => used.has(id))) return null;
    participants.forEach(id => used.add(id));
    const ids = recorded.length ? recorded.map(r => resolveLegacyWinnerTeam(r, teams).team?.id) : [bye ? m.winnerTeamId || (participants.length === 1 ? participants[0] : null) : null];
    const id = ids[0];
    if (!id || ids.some(other => other !== id) || !participants.includes(id) || winners.includes(id)) return null;
    winners.push(id);
  }
  return winners;
}

// Resolve the entire path from SUPER32, not just the immediately preceding
// round. An out-of-order imported bracket cannot unlock future matches.
export function getSuper32PriorWinners(round, matches, results, teams = []) {
  const index = ROUND_ORDER.indexOf(round);
  if (index <= 0) return null;
  let previous;
  for (const candidate of ROUND_ORDER.slice(0, index)) {
    if (previous && matches.filter(m => getTournamentMatchRound(m) === candidate).some(m => [m.teamAId, m.teamBId].filter(Boolean).some(id => !previous.includes(id)))) return null;
    previous = getCompleteRoundWinners(candidate, matches, results, teams);
    if (!previous) return null;
  }
  return previous;
}

export function getActiveTournamentRound(matches, results = [], firstRound, teams = []) {
  if (normalizeRound(firstRound) === "SUPER32") {
    let previous;
    for (const round of ROUND_ORDER) {
      if (previous && matches.filter(m => getTournamentMatchRound(m) === round).some(m => [m.teamAId, m.teamBId].filter(Boolean).some(id => !previous.includes(id)))) return round;
      previous = getCompleteRoundWinners(round, matches, results, teams);
      if (!previous) return round;
    }
    return null;
  }
  const active = sortTournamentMatches(matches).find(match => !isMatchCompleted(match, results));
  return active ? getTournamentMatchRound(active) : null;
}

export function getSelectableMatches(matches, results = [], teams = null, firstRound, resultsConfirmed = true) {
  const activeRound = getActiveTournamentRound(matches, results, firstRound, teams || []);

  if (!activeRound) {
    return [];
  }

  const strict = normalizeRound(firstRound) === "SUPER32";
  const prior = strict && activeRound !== "SUPER32" ? getSuper32PriorWinners(activeRound, matches, results, teams || []) : null;
  return sortTournamentMatches(matches).filter(match =>
    getTournamentMatchRound(match) === activeRound && !isMatchCompleted(match, results)
  ).map(match => resolveFinalMatch(match, matches, results, teams || [], firstRound))
    .filter(match => isMatchReady(match, teams) && (getTournamentMatchRound(match) !== "F" || resultsConfirmed) && (!strict || activeRound === "SUPER32" || (prior?.includes(match.teamAId) && prior?.includes(match.teamBId))));
}

export function getTeamDisplayName(team) {
  return team?.teamName || team?.name || "";
}

function teamNameMatches(team, name) {
  return normalizeText(getTeamDisplayName(team)) === normalizeText(name);
}

export function resolveLegacyWinnerTeam(result, teams = []) {
  if (!result) {
    return { team: null, status: "missing-result" };
  }

  if (result.winnerTeamId) {
    const team = teams.find(t => t.id === result.winnerTeamId) || {
      id: result.winnerTeamId,
      teamName: result.winnerTeamName || result.winner,
    };
    return { team, status: "stable-id" };
  }

  const winnerName = result.winnerTeamName || result.winner;
  if (!winnerName) {
    return { team: null, status: "missing-winner" };
  }

  const matches = teams.filter(team => teamNameMatches(team, winnerName));

  if (matches.length === 1) {
    return { team: matches[0], status: "legacy-name" };
  }

  if (matches.length > 1) {
    return { team: null, status: "ambiguous-legacy-name" };
  }

  return { team: null, status: "unresolved-legacy-name" };
}

export function getRoundWinnerTeams(round, results = [], matches = [], teams = []) {
  const roundMatches = sortTournamentMatches(matches).filter(
    match => getTournamentMatchRound(match) === normalizeRound(round)
  );

  return roundMatches
    .map(match => {
      const recorded = (results || []).find(r => resultMatchesTournamentMatch(r, match));
      const participants = [match.teamAId, match.teamBId].filter(Boolean);
      const byeWinner = (match.bye || match.autoAdvanced || match.autoAdvance) && (match.winnerTeamId || (participants.length === 1 ? participants[0] : null));
      const result = recorded || (byeWinner && participants.includes(byeWinner) ? { winnerTeamId: byeWinner } : null);
      if (!result) return null;

      const resolution = resolveLegacyWinnerTeam(result, teams);
      if (!resolution.team?.id) {
        return {
          match,
          result,
          team: null,
          status: resolution.status,
        };
      }

      return {
        match,
        result,
        team: {
          id: resolution.team.id,
          teamName: getTeamDisplayName(resolution.team) || result.winnerTeamName || result.winner,
        },
        status: resolution.status,
      };
    })
    .filter(Boolean);
}

export function getProgressionAssignments(sourceRound, targetRound, results = [], matches = [], teams = []) {
  if (normalizeRound(targetRound) === "F") {
    if (getFinalConflict(matches)) return [];
    const { teamA, teamB } = getFinalParticipants(matches, results, teams);
    return matches.filter(m => getTournamentMatchRound(m) === "F").map(targetMatch => ({ targetMatch, teamA, teamB }));
  }
  const winners = getRoundWinnerTeams(sourceRound, results, matches, teams)
    .filter(entry => entry.team);
  const targetMatches = sortTournamentMatches(matches).filter(
    match => getTournamentMatchRound(match) === normalizeRound(targetRound)
  );

  return targetMatches.map((targetMatch, index) => ({
    targetMatch,
    teamA: winners[index * 2]?.team || null,
    teamB: winners[index * 2 + 1]?.team || null,
  }));
}

export function buildMatchResultPayload(game, createdAt) {
  const winner =
    game.gamesWon.teamA > game.gamesWon.teamB ? "teamA" : "teamB";
  const winnerTeamId = winner === "teamA"
    ? game.prematch?.teamAId
    : game.prematch?.teamBId;
  const winnerTeamName = game.teamInfo[winner];
  const start = game.matchTiming?.startTime;
  const end = game.matchTiming?.endTime;
  const duration = durationSeconds(start, end);

  return {
    matchNumber: game.tournamentMatchNumber,
    matchId: game.prematch?.tournamentMatchId || game.prematch?.matchId || null,
    tournamentMatchId: game.prematch?.tournamentMatchId || game.prematch?.matchId || null,
    matchLabel: game.prematch?.matchLabel || "",
    round: normalizeRound(game.prematch?.round || String(game.prematch?.matchLabel || "").replace(/[0-9]/g,'')),
    teamAId: game.prematch?.teamAId || null,
    teamAName: game.teamInfo.teamA,
    teamBId: game.prematch?.teamBId || null,
    teamBName: game.teamInfo.teamB,
    winnerTeamId: winnerTeamId || null,
    winnerTeamName,
    winner: winnerTeamName,
    gamesWon: game.gamesWon,
    setResults: game.setResults,
    ...buildRallyHistoryPayload(game),
    durationSeconds: duration,
    completedAt: createdAt,
    createdAt,
  };
}

export function getResultTimestampMillis(result) {
  const value = result?.completedAt ?? result?.timestamp ?? result?.createdAt ?? result?.updatedAt;

  if (!value) return null;

  if (typeof value.toMillis === "function") {
    const millis = value.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }

  if (typeof value.toDate === "function") {
    const millis = value.toDate().getTime();
    return Number.isFinite(millis) ? millis : null;
  }

  if (typeof value === "object" && typeof value.seconds === "number") {
    const millis = value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000);
    return Number.isFinite(millis) ? millis : null;
  }

  if (value instanceof Date) {
    const millis = value.getTime();
    return Number.isFinite(millis) ? millis : null;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string") {
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? millis : null;
  }

  return null;
}

export function sortMatchResultsNewestFirst(results = []) {
  return [...results]
    .map((result, index) => ({
      result,
      index,
      timestamp: getResultTimestampMillis(result),
    }))
    .sort((a, b) => {
      const aHasTime = a.timestamp !== null;
      const bHasTime = b.timestamp !== null;

      if (aHasTime && bHasTime && a.timestamp !== b.timestamp) {
        return b.timestamp - a.timestamp;
      }

      if (aHasTime !== bHasTime) {
        return aHasTime ? -1 : 1;
      }

      return a.index - b.index;
    })
    .map(entry => entry.result);
}

export function formatDuration(sec){
  if(!sec) return "-";
  const m = Math.floor(sec/60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2,'0')}`;
}
