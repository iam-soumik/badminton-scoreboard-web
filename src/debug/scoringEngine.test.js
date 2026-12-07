import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";

function scoreLogical(engine, team, points = 1) {
  for (let i = 0; i < points; i++) {
    const state = engine.getState();
    const side = state.courtSides.left === team ? "left" : "right";
    engine.addPoint(side);
  }
}

function reachTiedScore(engine, score) {
  for (let i = 0; i < score; i++) {
    scoreLogical(engine, "teamA");
    scoreLogical(engine, "teamB");
  }
}

function startEngine(format) {
  const engine = createScoringEngine();
  if (format !== undefined) engine.setGameFormat(format);
  engine.startMatch();
  return engine;
}

function completeGame(engine, winner, loserScore = 0) {
  const loser = winner === "teamA" ? "teamB" : "teamA";
  scoreLogical(engine, loser, loserScore);
  scoreLogical(engine, winner, engine.getState().gameFormat);
}

function startNextGame(engine) {
  engine.clearLastSetResult();
  engine.startMatch();
  assert.equal(engine.getState().started, true);
  assert.equal(engine.getState().matchStatus, "live");
}

function enterThirdGame(format) {
  const engine = startEngine(format);
  completeGame(engine, "teamA");
  startNextGame(engine);
  completeGame(engine, "teamB");
  startNextGame(engine);
  assert.equal(engine.getState().gameNumber, 3);
  return engine;
}

test("15-point format is the default", () => {
  const engine = createScoringEngine();
  assert.equal(engine.getState().gameFormat, 15);
});

test("scoring is blocked until the match is live", () => {
  const engine = createScoringEngine();

  engine.addPoint("left");

  assert.deepEqual(engine.getState().score, { teamA: 0, teamB: 0 });
  assert.equal(engine.getState().matchStatus, "idle");
});
test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  const target = format;
  const normalLoserScore = format - 2;

  test(`${format}-point game ends with a two-point winning margin`, () => {
    const engine = startEngine(format);

    scoreLogical(engine, "teamB", normalLoserScore);
    scoreLogical(engine, "teamA", target);

    const state = engine.getState();
    assert.equal(state.gameNumber, 2);
    assert.deepEqual(state.gamesWon, { teamA: 1, teamB: 0 });
    assert.deepEqual(state.setResults, [{ teamA: target, teamB: normalLoserScore }]);
    assert.deepEqual(state.score, { teamA: 0, teamB: 0 });
  });

  test(`${format}-point game handles deuce at ${format - 1}-${format - 1}`, () => {
    const engine = startEngine(format);

    reachTiedScore(engine, format - 1);
    scoreLogical(engine, "teamA");

    assert.equal(engine.getState().gameNumber, 1);
    assert.deepEqual(engine.getState().score, {
      teamA: format,
      teamB: format - 1,
    });

    scoreLogical(engine, "teamA");
    const state = engine.getState();
    assert.equal(state.gameNumber, 2);
    assert.deepEqual(state.setResults, [{ teamA: format + 1, teamB: format - 1 }]);
  });
}

test("15-point format uses 21-20 as the capped deciding result", () => {
  const engine = startEngine(15);

  reachTiedScore(engine, 20);
  scoreLogical(engine, "teamA");

  const state = engine.getState();
  assert.equal(state.gameNumber, 2);
  assert.deepEqual(state.setResults, [{ teamA: 21, teamB: 20 }]);
  assert.deepEqual(state.gamesWon, { teamA: 1, teamB: 0 });
});

test("21-point format uses 30-29 as the capped deciding result", () => {
  const engine = startEngine(21);

  reachTiedScore(engine, 29);
  scoreLogical(engine, "teamA");

  const state = engine.getState();
  assert.equal(state.gameNumber, 2);
  assert.deepEqual(state.setResults, [{ teamA: 30, teamB: 29 }]);
  assert.deepEqual(state.gamesWon, { teamA: 1, teamB: 0 });
});

test("21-point format can be explicitly selected before starting", () => {
  const engine = createScoringEngine();

  engine.setGameFormat(21);

  assert.equal(engine.getState().gameFormat, 21);
  engine.startMatch();
  scoreLogical(engine, "teamA", 21);
  assert.deepEqual(engine.getState().setResults, [{ teamA: 21, teamB: 0 }]);
});

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  test(`${format}-point format preserves service rotation`, () => {
    const engine = startEngine(format);

    assert.deepEqual(engine.getState().server, { team: "teamA", playerIndex: 0 });

    scoreLogical(engine, "teamA");
    let state = engine.getState();
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 0 });
    assert.equal(state.players.teamA[0].court, "LEFT");

    scoreLogical(engine, "teamB");
    state = engine.getState();
    assert.deepEqual(state.server, { team: "teamB", playerIndex: 1 });

    scoreLogical(engine, "teamB");
    state = engine.getState();
    assert.deepEqual(state.server, { team: "teamB", playerIndex: 1 });
    assert.equal(state.players.teamB[1].court, "RIGHT");
    assert.equal(state.players.teamB[0].court, "LEFT");
  });

  test(`${format}-point format preserves the winner as next-set server and swaps courts`, () => {
    const engine = startEngine(format);

    completeGame(engine, "teamA");
    let state = engine.getState();
    assert.equal(state.gameNumber, 2);
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 1 });
    assert.equal(state.started, false);
    assert.deepEqual(state.courtSides, { left: "teamB", right: "teamA" });
    assert.equal(state.players.teamA[1].court, "RIGHT");

    startNextGame(engine);
    scoreLogical(engine, "teamA");
    state = engine.getState();
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 1 });
    assert.equal(state.players.teamA[1].court, "LEFT");
  });
}

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  const threshold = format === 15 ? 8 : 11;

  test(`${format}-point format pauses the third set at ${threshold}`, () => {
    const engine = enterThirdGame(format);

    scoreLogical(engine, "teamA", threshold);
    let state = engine.getState();
    assert.equal(state.thirdGameSwapPending, true);
    assert.equal(state.score.teamA, threshold);

    scoreLogical(engine, "teamA");
    assert.equal(engine.getState().score.teamA, threshold);

    const beforeSwap = state.courtSides;
    engine.confirmThirdSetSwap();
    state = engine.getState();
    assert.equal(state.thirdGameSwapPending, false);
    assert.equal(state.thirdGameSwapDone, true);
    assert.deepEqual(state.courtSides, {
      left: beforeSwap.right,
      right: beforeSwap.left,
    });

    scoreLogical(engine, "teamA");
    assert.equal(engine.getState().score.teamA, threshold + 1);
  });

  test(`${format}-point format undoes the rally that triggers the third-set change`, () => {
    const engine = enterThirdGame(format);

    scoreLogical(engine, "teamA", threshold);
    engine.undo();

    const state = engine.getState();
    assert.equal(state.score.teamA, threshold - 1);
    assert.equal(state.thirdGameSwapPending, false);
    assert.equal(state.thirdGameSwapDone, false);
    assert.deepEqual(state.courtSides, { left: "teamA", right: "teamB" });
  });

  test(`${format}-point format preserves a confirmed court change when undoing the next rally`, () => {
    const engine = enterThirdGame(format);

    scoreLogical(engine, "teamA", threshold);
    engine.confirmThirdSetSwap();
    const swappedSides = engine.getState().courtSides;
    scoreLogical(engine, "teamA");
    engine.undo();

    const state = engine.getState();
    assert.equal(state.score.teamA, threshold);
    assert.equal(state.thirdGameSwapPending, false);
    assert.equal(state.thirdGameSwapDone, true);
    assert.deepEqual(state.courtSides, swappedSides);
  });
}

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  test(`${format}-point format completes a match after two set wins`, () => {
    const engine = startEngine(format);

    completeGame(engine, "teamA");
    startNextGame(engine);
    completeGame(engine, "teamA");
    const state = engine.getState();

    assert.equal(state.matchStatus, "finished");
    assert.equal(state.matchFinished, true);
    assert.deepEqual(state.gamesWon, { teamA: 2, teamB: 0 });
    assert.deepEqual(state.score, { teamA: format, teamB: 0 });
    assert.deepEqual(state.setResults, [
      { teamA: format, teamB: 0 },
      { teamA: format, teamB: 0 },
    ]);
    assert.equal(state.lastSetResult.setNumber, 2);
    assert.equal(state.lastSetResult.winner, "teamA");
    assert.equal(state.matchTiming.endTime > 0, true);

    scoreLogical(engine, "teamA");
    assert.deepEqual(engine.getState().score, { teamA: format, teamB: 0 });
  });
  test(`${format}-point format can undo the rally that completed the match`, () => {
    const engine = startEngine(format);

    completeGame(engine, "teamA");
    startNextGame(engine);
    completeGame(engine, "teamA");

    const finished = engine.getState();
    assert.equal(finished.matchStatus, "finished");
    assert.equal(finished.matchFinished, true);
    assert.equal(finished.matchTiming.endTime > 0, true);

    engine.undo();

    const restored = engine.getState();
    assert.equal(restored.matchStatus, "live");
    assert.equal(restored.matchFinished, false);
    assert.equal(restored.started, true);
    assert.equal(restored.gameNumber, 2);
    assert.deepEqual(restored.score, { teamA: format - 1, teamB: 0 });
    assert.deepEqual(restored.gamesWon, { teamA: 1, teamB: 0 });
    assert.deepEqual(restored.setResults, [{ teamA: format, teamB: 0 }]);
    assert.equal(restored.lastSetResult, null);
    assert.equal(restored.matchTiming.endTime, null);
    assert.equal(restored.revision > finished.revision, true);
  });
}

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  test(`${format}-point format undoes a normal rally`, () => {
    const engine = startEngine(format);

    scoreLogical(engine, "teamA", 2);
    engine.undo();

    assert.deepEqual(engine.getState().score, { teamA: 1, teamB: 0 });
    assert.equal(engine.getState().started, true);
  });

  test(`${format}-point format undoes a set-completing rally`, () => {
    const engine = startEngine(format);

    scoreLogical(engine, "teamB", format - 1);
    scoreLogical(engine, "teamA", format);
    engine.undo();

    const state = engine.getState();
    assert.equal(state.gameNumber, 1);
    assert.deepEqual(state.score, { teamA: format - 1, teamB: format - 1 });
    assert.deepEqual(state.gamesWon, { teamA: 0, teamB: 0 });
    assert.deepEqual(state.setResults, []);
    assert.equal(state.matchFinished, false);
    assert.equal(state.matchStatus, "live");
  });
}

test("prematch stable identifiers are retained across full-state restoration", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1-id",
    tournamentMatchId: "qf1-id",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "team-a-id",
    teamBId: "team-b-id",
    teamA: { name: "Team A", players: ["A1", "A2"] },
    teamB: { name: "Team B", players: ["B1", "B2"] },
  });
  const restored = createScoringEngine();

  restored.setFullState(engine.getState());

  assert.equal(restored.getState().prematch.tournamentMatchId, "qf1-id");
  assert.equal(restored.getState().prematch.teamAId, "team-a-id");
  assert.equal(restored.getState().prematch.teamBId, "team-b-id");
});

test("prematch team ids stay aligned when logical teams are swapped", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1-id",
    tournamentMatchId: "qf1-id",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "team-a-id",
    teamBId: "team-b-id",
    teamA: { name: "Team A", players: ["A1", "A2"] },
    teamB: { name: "Team B", players: ["B1", "B2"] },
  });

  engine.swapTeams();

  assert.equal(engine.getState().teamInfo.teamA, "Team B");
  assert.equal(engine.getState().prematch.teamAId, "team-b-id");
  assert.equal(engine.getState().prematch.teamBId, "team-a-id");
});

test("Game 1 start initializes the selected team and right-court server", () => {
  const engine = createScoringEngine();

  engine.swapPlayers("teamA");
  engine.setFirstServerTeam("teamA");
  assert.equal(engine.getState().started, false);

  engine.addPoint("left");
  assert.deepEqual(engine.getState().score, { teamA: 0, teamB: 0 });

  engine.startMatch();
  const state = engine.getState();
  assert.equal(state.matchStatus, "live");
  assert.equal(state.started, true);
  assert.deepEqual(state.server, { team: "teamA", playerIndex: 1 });
  assert.equal(state.players.teamA[1].court, "RIGHT");
  assert.equal(state.matchTiming.startTime > 0, true);
});

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
for (const format of [15, 21]) {
  test(`${format}-point format allows positioning before Game 2 and blocks scoring`, () => {
    const engine = startEngine(format);
    completeGame(engine, "teamA");

    let state = engine.getState();
    assert.equal(state.gameNumber, 2);
    assert.equal(state.matchStatus, "live");
    assert.equal(state.started, false);
    assert.deepEqual(state.score, { teamA: 0, teamB: 0 });
    assert.deepEqual(state.gamesWon, { teamA: 1, teamB: 0 });
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 1 });
    assert.equal(state.lastSetResult.winner, "teamA");

    engine.addPoint("left");
    assert.deepEqual(engine.getState().score, { teamA: 0, teamB: 0 });

    const historyBeforePositioning = state.history.length;
    const transitionRevision = state.revision;
    engine.swapPlayers("teamA");
    engine.swapPlayers("teamB");
    state = engine.getState();
    assert.equal(state.revision > transitionRevision, true);
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 0 });
    assert.equal(state.players.teamA[0].court, "RIGHT");
    assert.equal(state.players.teamB[0].court, "LEFT");
    assert.equal(state.history.length, historyBeforePositioning);

    const beforeStartRevision = engine.getState().revision;
    startNextGame(engine);
    state = engine.getState();
    assert.equal(state.revision > beforeStartRevision, true);
    assert.equal(state.started, true);
    assert.deepEqual(state.server, { team: "teamA", playerIndex: 0 });

    scoreLogical(engine, "teamA");
    assert.equal(engine.getState().score.teamA, 1);
  });

  test(`${format}-point format preserves the previous winner as Game 3 server`, () => {
    const engine = startEngine(format);
    completeGame(engine, "teamA");
    startNextGame(engine);
    completeGame(engine, "teamB");

    const state = engine.getState();
    assert.equal(state.gameNumber, 3);
    assert.equal(state.started, false);
    assert.equal(state.server.team, "teamB");
    assert.equal(state.matchConfig.firstServerTeam, "teamA");
    assert.deepEqual(state.score, { teamA: 0, teamB: 0 });
  });

  test(`${format}-point format supports first-rally undo after Game 2 positioning`, () => {
    const engine = startEngine(format);
    completeGame(engine, "teamA");
    startNextGame(engine);
    engine.swapPlayers("teamA");
    const positionedPlayers = engine.getState().players;

    scoreLogical(engine, "teamA");
    engine.undo();

    const state = engine.getState();
    assert.deepEqual(state.score, { teamA: 0, teamB: 0 });
    assert.equal(state.started, true);
    assert.deepEqual(state.players, positionedPlayers);
    assert.equal(state.gameNumber, 2);
  });
}

test("player swaps are blocked during live, paused and finished games", () => {
  const engine = startEngine(15);
  const initialPlayers = engine.getState().players;

  engine.swapPlayers("teamA");
  assert.deepEqual(engine.getState().players, initialPlayers);

  engine.pauseMatch();
  engine.swapPlayers("teamB");
  assert.deepEqual(engine.getState().players, initialPlayers);

  engine.resumeMatch();
  completeGame(engine, "teamA");
  engine.clearLastSetResult();
  startNextGame(engine);
  completeGame(engine, "teamA");
  engine.swapPlayers("teamA");
  assert.equal(engine.getState().matchStatus, "finished");
  assert.deepEqual(engine.getState().players, initialPlayers);
});

test("waiting game state and configured positions survive full-state restoration", () => {
  const engine = startEngine(21);
  const matchStartTime = engine.getState().matchTiming.startTime;
  completeGame(engine, "teamA");
  engine.swapPlayers("teamA");
  const waitingState = engine.getState();

  const restored = createScoringEngine();
  restored.setFullState(waitingState);
  assert.equal(restored.getState().gameNumber, 2);
  assert.equal(restored.getState().started, false);
  assert.deepEqual(restored.getState().players, waitingState.players);
  assert.deepEqual(restored.getState().server, waitingState.server);
  assert.equal(restored.getState().matchTiming.startTime, matchStartTime);

  restored.addPoint("left");
  assert.deepEqual(restored.getState().score, { teamA: 0, teamB: 0 });
  restored.clearLastSetResult();
  restored.startMatch();
  assert.equal(restored.getState().started, true);
  assert.equal(restored.getState().matchTiming.startTime, matchStartTime);
});

test("New Match resets the completed scoreboard to Prematch Setup state", () => {
  const engine = createScoringEngine();
  engine.loadPrematchData({
    matchId: "qf1",
    tournamentMatchId: "qf1",
    matchLabel: "QF1",
    round: "QF",
    teamAId: "a",
    teamBId: "b",
    teamA: { name: "A", players: ["A1", "A2"] },
    teamB: { name: "B", players: ["B1", "B2"] },
    gameFormat: 15,
  });
  const completedRevision = engine.getState().revision;
  engine.startNewMatch();
  const resetState = engine.getState();
  assert.equal(resetState.matchStatus, "idle");
  assert.equal(resetState.matchFinished, false);
  assert.equal(resetState.prematch.matchId, null);
  assert.equal(resetState.prematch.tournamentMatchId, null);
  assert.ok(resetState.revision > completedRevision);
});
