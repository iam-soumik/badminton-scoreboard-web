const TEAMS = ["teamA", "teamB"];

export function getEffectiveRallyCount(game) {
  const total = (game.setResults || []).reduce((sum, score) => sum + Number(score.teamA || 0) + Number(score.teamB || 0), 0);
  return total + (game.matchFinished ? 0 : Number(game.score?.teamA || 0) + Number(game.score?.teamB || 0));
}

// A doubles team has exactly one right-court player. Store their index once
// per team instead of repeating every player's name and court in every rally.
export function getRallyPositions(game) {
  return Object.fromEntries(TEAMS.map(team => [team, Math.max(0, game.players?.[team]?.findIndex(player => player.court === "RIGHT") ?? 0)]));
}

export function getRallyRoster(game) {
  return Object.fromEntries(TEAMS.map(team => [team, (game.players?.[team] || []).map(player => player.name)]));
}

// Five bits encode an authoritative doubles court: serving team, server
// index, right-court index for each team, and the team on the visual left.
// Receiver is the opposing player on the same logical service court.
export function encodeCourtState(game) {
  return encodeCourtRecord({ server: game.server, positions: getRallyPositions(game), leftTeam: game.courtSides.left });
}

function encodeCourtRecord({ server, positions, leftTeam }) {
  return (server.team === "teamB" ? 1 : 0) |
    (server.playerIndex << 1) | (positions.teamA << 2) |
    (positions.teamB << 3) | (leftTeam === "teamB" ? 16 : 0);
}

export function decodeCourtState(value) {
  if (!Number.isInteger(value) || value < 0 || value > 31) return null;
  return {
    server: { team: TEAMS[value & 1], playerIndex: (value >> 1) & 1 },
    positions: { teamA: (value >> 2) & 1, teamB: (value >> 3) & 1 },
    leftTeam: TEAMS[(value >> 4) & 1],
  };
}

function validCourt(court) {
  return TEAMS.includes(court?.server?.team) && [0, 1].includes(court.server.playerIndex) &&
    TEAMS.every(team => [0, 1].includes(court.positions?.[team])) && TEAMS.includes(court.leftTeam);
}

function hasKnownPositions(game) {
  return TEAMS.every(team => game.players?.[team]?.length === 2 &&
    game.players[team].filter(player => player.court === "RIGHT").length === 1 &&
    game.players[team].filter(player => player.court === "LEFT").length === 1);
}

// Only use a live legacy snapshot to reconstruct a historical court if
// both its service positions and its physical orientation are known.
function hasKnownCourt(game) {
  return hasKnownPositions(game) && TEAMS.includes(game.courtSides?.left) &&
    game.courtSides?.right === TEAMS.find(team => team !== game.courtSides.left) &&
    validCourt({ server: game.server, positions: getRallyPositions(game), leftTeam: game.courtSides.left });
}

function hasCompleteRallies(game, rallies, expected) {
  if (rallies.length !== expected) return false;
  const ids = new Set();
  let gameNumber = 1;
  let score = { teamA: 0, teamB: 0 };
  for (let index = 0; index < rallies.length; index++) {
    const rally = rallies[index];
    if (rally.rallyNumber !== index + 1 || !rally.eventId || ids.has(rally.eventId) || !TEAMS.includes(rally.winnerTeam)) return false;
    ids.add(rally.eventId);
    if (rally.gameNumber !== gameNumber) {
      const completed = game.setResults?.[gameNumber - 1];
      if (rally.gameNumber !== gameNumber + 1 || completed?.teamA !== score.teamA || completed?.teamB !== score.teamB) return false;
      gameNumber++;
      score = { teamA: 0, teamB: 0 };
    }
    score[rally.winnerTeam]++;
    if (rally.score?.teamA !== score.teamA || rally.score?.teamB !== score.teamB) return false;
  }
  if (!rallies.length) return expected === 0;
  const finalScore = game.setResults?.[gameNumber - 1] || game.score;
  return finalScore?.teamA === score.teamA && finalScore?.teamB === score.teamB;
}

export function buildRallyHistoryPayload(game) {
  const rallies = game.rallyHistory || [];
  const initialStates = game.gameInitialStates || [];
  const expected = getEffectiveRallyCount(game);
  const complete = hasCompleteRallies(game, rallies, expected);
  const startedGames = (game.setResults?.length || 0) + (game.started && !game.matchFinished ? 1 : 0);
  const matchId = game.prematch?.tournamentMatchId || game.prematch?.matchId || null;
  const hasV2Data = initialStates.length > 0 || rallies.some(rally => Object.hasOwn(rally, "after"));
  return {
    historyVersion: hasV2Data ? 2 : 1,
    rallyHistory: rallies,
    rallyRoster: getRallyRoster(game),
    rallyCount: expected,
    historyComplete: complete,
    ...(hasV2Data ? {
      gameInitialStates: initialStates,
      stateHistoryComplete: complete && initialStates.length === startedGames && initialStates.every((entry, index) =>
        entry.gameNumber === index + 1 && entry.score?.teamA === 0 && entry.score?.teamB === 0 && entry.matchId === matchId && decodeCourtState(entry.court) !== null
      ) && rallies.every(rally => decodeCourtState(rally.after) !== null),
    } : {}),
    gameFormat: game.gameFormat === 21 ? 21 : 15,
  };
}

export function getRallyDisplay(rally, roster) {
  const players = Object.fromEntries(TEAMS.map(team => [team, (roster?.[team] || []).map((name, index) => ({ name, court: index === rally.positions?.[team] ? "RIGHT" : "LEFT" }))]));
  const serverTeam = rally.server.team;
  const receiverTeam = serverTeam === "teamA" ? "teamB" : "teamA";
  const server = players[serverTeam][rally.server.playerIndex];
  const receiver = players[receiverTeam].find(player => player.court === server?.court);
  return {
    server, receiver, serverTeam, receiverTeam,
    snapshot: { players, courtSides: { left: rally.leftTeam, right: rally.leftTeam === "teamA" ? "teamB" : "teamA" } },
  };
}

// Legacy records have the pre-rally court. The existing service rotation is
// deterministic from that court and the winning team's resulting score.
// Prefer an actual next pre-rally court when available (including side swaps).
function legacyAfter(rally, next, game) {
  if (!validCourt(rally) || !TEAMS.includes(rally.winnerTeam)) return null;
  if (next?.gameNumber === rally.gameNumber && next.rallyNumber === rally.rallyNumber + 1 && validCourt(next)) return next;
  const team = rally.winnerTeam;
  const score = rally.score?.[team];
  if (!Number.isInteger(score)) return null;
  const positions = { ...rally.positions };
  const right = score % 2 === 0;
  const playerIndex = rally.server.team === team ? rally.server.playerIndex : (right ? positions[team] : 1 - positions[team]);
  if (rally.server.team === team) positions[team] = right ? playerIndex : 1 - playerIndex;
  const terminal = isTerminalRally(rally, game);
  const current = game.gameNumber === rally.gameNumber && game.score?.teamA === rally.score.teamA && game.score?.teamB === rally.score.teamB;
  if (current && hasKnownCourt(game) && !terminal) return decodeCourtState(encodeCourtState(game));
  // At the deciding-game changeover, an isolated legacy rally cannot prove
  // whether the operator ever confirmed the change of ends.
  const threshold = game.gameFormat === 21 ? 11 : 8;
  if (!terminal && rally.gameNumber === 3 && score === threshold && rally.score[team === "teamA" ? "teamB" : "teamA"] < threshold) return null;
  return { server: { team, playerIndex }, positions, leftTeam: rally.leftTeam };
}

function isTerminalRally(rally, game) {
  const end = game.setResults?.[rally.gameNumber - 1];
  return Boolean(end && end.teamA === rally.score.teamA && end.teamB === rally.score.teamB);
}

// Display-only projection: never mutate hydrated data, invent timestamps or
// schedule a synchronization write for legacy reconstruction.
export function getHistoryRows(game) {
  const history = game.rallyRoster ? game : buildRallyHistoryPayload(game);
  const rallies = [...(history.rallyHistory || []), ...(history.historyComplete ? [] : getLegacyRallyRows(game))].sort((a, b) => a.rallyNumber - b.rallyNumber);
  const initials = new Map((history.gameInitialStates || []).map(entry => [entry.gameNumber, entry]));
  const matchId = game.prematch?.tournamentMatchId || game.prematch?.matchId || null;
  for (const rally of rallies) {
    if (!initials.has(rally.gameNumber) && rally.score?.teamA + rally.score?.teamB === 1 && rally.score[rally.winnerTeam] === 1 && validCourt(rally) && rally.positions[rally.server.team] === rally.server.playerIndex) {
      initials.set(rally.gameNumber, { gameNumber: rally.gameNumber, score: { teamA: 0, teamB: 0 }, court: encodeCourtRecord(rally), matchId, reconstructed: true });
    }
  }
  if (game.started && !game.matchFinished && game.score?.teamA === 0 && game.score?.teamB === 0 && !initials.has(game.gameNumber) && hasKnownCourt(game)) {
    initials.set(game.gameNumber, { gameNumber: game.gameNumber, score: { teamA: 0, teamB: 0 }, court: encodeCourtState(game), matchId, reconstructed: true });
  }
  const rows = [...initials.values()].map(entry => ({ ...entry, eventId: `initial-${entry.gameNumber}`, initial: true, courtState: decodeCourtState(entry.court) }));
  rallies.forEach((rally, index) => {
    const terminal = isTerminalRally(rally, game);
    const captured = decodeCourtState(rally.after);
    rows.push({ ...rally, courtState: captured || legacyAfter(rally, rallies[index + 1], game), reconstructed: !captured, terminal, matchTerminal: terminal && game.matchFinished && rally.gameNumber === game.setResults.length });
  });
  rows.sort((a, b) => a.gameNumber - b.gameNumber || (a.initial ? 0 : a.rallyNumber) - (b.initial ? 0 : b.rallyNumber));
  return { history, rallies, rows };
}

export function getHistoryRowDisplay(row, roster) {
  if (!validCourt(row.courtState) || !TEAMS.every(team => roster?.[team]?.length === 2)) return null;
  const display = getRallyDisplay(row.courtState, roster);
  return row.terminal ? { ...display, server: null, receiver: null } : display;
}

// Match History scores are a display projection only. Use exactly the court
// state selected for this row (the same snapshot used by MiniCourt), never the
// current match orientation. Keep the canonical team scores untouched.
export function getHistoryScoreDisplay(row, teamInfo = {}) {
  const courtOrdered = validCourt(row.courtState);
  const first = courtOrdered ? row.courtState.leftTeam : "teamA";
  const second = TEAMS.find(team => team !== first);
  const score = team => Number.isInteger(row.score?.[team]) && row.score[team] >= 0 ? row.score[team] : "—";
  const name = team => teamInfo?.[team] || (team === "teamA" ? "Team A" : "Team B");
  const label = (team, side) => `${side}: ${name(team)} ${score(team)}`;
  return {
    text: `${score(first)}–${score(second)}`,
    courtOrdered,
    description: courtOrdered ? `${label(first, "Left court")}; ${label(second, "Right court")}.`
      : `Court order unavailable. Team A: ${name(first)} ${score(first)}; Team B: ${name(second)} ${score(second)}.`,
  };
}

// Logical service courts are mirrored across the net, just as in the live
// scoreboard: left team L/R top-to-bottom; right team R/L top-to-bottom.
export function getCourtDiagramCells(snapshot, servingTeam, receivingTeam, serviceCourt) {
  return [snapshot.courtSides.left, snapshot.courtSides.right].map((team, side) =>
    (side === 0 ? ["LEFT", "RIGHT"] : ["RIGHT", "LEFT"]).map(court => ({
      team, court,
      name: snapshot.players[team]?.find(player => player.court === court)?.name || "",
      server: team === servingTeam && court === serviceCourt,
      receiver: team === receivingTeam && court === serviceCourt,
    })));
}

// Firestore may reorder map keys. Compare values structurally, including all
// event identifiers and court/score metadata, rather than array length alone.
function equalData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equalData(a[key], b[key]));
}

export function matchesRallyHistory(saved, expected) {
  if (!expected?.historyVersion) return true;
  // An old client snapshot of the same rallies must not cause an already
  // enriched permanent result to be rewritten with fewer court records.
  if (expected.historyVersion === 1 && saved?.historyVersion === 2) {
    const oldRallies = (saved.rallyHistory || []).map(({ after: _after, ...rally }) => { void _after; return rally; });
    return ["historyComplete", "rallyCount", "rallyRoster", "gameFormat"].every(key => equalData(saved[key], expected[key])) && equalData(oldRallies, expected.rallyHistory);
  }
  const keys = ["historyVersion", "historyComplete", "rallyCount", "rallyRoster", "rallyHistory", "gameFormat"];
  if (expected.historyVersion === 2) keys.push("gameInitialStates", "stateHistoryComplete");
  return keys.every(key => equalData(saved?.[key], expected[key]));
}

export function hasConflictingRallyRevision(remoteGame, localGame, serverRevision) {
  return Number(serverRevision) === Number(localGame.revision) && (!equalData(remoteGame?.rallyHistory || [], localGame.rallyHistory || []) || !equalData(remoteGame?.gameInitialStates || [], localGame.gameInitialStates || []));
}

export function getResultHistoryGame(result) {
  return {
    prematch: { matchLabel: result.matchLabel || result.matchId || result.id, round: result.round, tournamentMatchId: result.tournamentMatchId || result.matchId || null },
    teamInfo: { teamA: result.teamAName || "Team A", teamB: result.teamBName || "Team B" },
    setResults: result.setResults || [],
    matchFinished: true,
    rallyHistory: result.rallyHistory || [],
    gameInitialStates: result.gameInitialStates || [],
    gameFormat: result.gameFormat,
    stateHistoryComplete: result.stateHistoryComplete === true,
    rallyRoster: result.rallyRoster || {},
    historyComplete: result.historyComplete === true,
    rallyCount: result.rallyCount ?? getEffectiveRallyCount({ ...result, matchFinished: true }),
  };
}

// Recover only old snapshots whose following score proves a single rally.
// Original event timestamps and a truncated prefix cannot be recovered.
export function getLegacyRallyRows(game) {
  const recorded = new Set((game.rallyHistory || []).map(rally => rally.rallyNumber));
  const snapshots = game.history || [];
  return snapshots.flatMap((before, index) => {
    const next = snapshots[index + 1] || game;
    if (!before.score || !before.server || !before.courtSides || (!before.positions && !hasKnownPositions(before))) return [];
    const after = next.gameNumber === before.gameNumber && !next.matchFinished
      ? next.score : game.setResults?.[before.gameNumber - 1] || next.score;
    if (!after) return [];
    const a = after.teamA - before.score.teamA;
    const b = after.teamB - before.score.teamB;
    if (!((a === 1 && b === 0) || (a === 0 && b === 1))) return [];
    const rallyNumber = getEffectiveRallyCount(before) + 1;
    if (recorded.has(rallyNumber)) return [];
    return [{ eventId: `legacy-${rallyNumber}`, rallyNumber, gameNumber: before.gameNumber, winnerTeam: a ? "teamA" : "teamB", score: after, server: before.server, positions: before.positions || getRallyPositions(before), leftTeam: before.courtSides.left, legacy: true }];
  });
}
