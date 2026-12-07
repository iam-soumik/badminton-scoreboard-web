import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { decodeCourtState, encodeCourtState, getHistoryRows, getHistoryRowDisplay, getCourtDiagramCells, getResultHistoryGame, hasConflictingRallyRevision, matchesRallyHistory } from "./rallyHistory.js";
import { buildMatchResultPayload } from "./utility.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { canWriteLiveState } from "./deviceAuthority.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { estimateHistoryBytes } from "./historyDocumentSize.js";
import { writeHistoryResult } from "./historyResultTransaction.js";

function setup(format = 15, id = "qf1") {
  const engine = createScoringEngine();
  engine.loadPrematchData({ matchId: id, tournamentMatchId: id, matchLabel: "QF1", teamAId: "A", teamBId: "B", teamA: { name: "A", players: ["A1", "A2"] }, teamB: { name: "B", players: ["B1", "B2"] }, gameFormat: format });
  return engine;
}
function point(engine, team, count = 1) {
  for (let i = 0; i < count; i++) engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
}
function startNext(engine) { engine.clearLastSetResult(); engine.startMatch(); }
function thirdGame(format = 15) {
  const e = setup(format); e.startMatch(); point(e, "teamA", format); startNext(e); point(e, "teamB", format); startNext(e); return e;
}
function view(engine) {
  const { history, rows } = getHistoryRows(engine.getState());
  const last = rows.at(-1);
  return { rows, last, ...getHistoryRowDisplay(last, history.rallyRoster) };
}
function names(display) { return [display.server?.name, display.receiver?.name]; }
function assertCourtMatchesGame(display, game) {
  assert.deepEqual(display.snapshot.players, game.players);
  assert.deepEqual(display.snapshot.courtSides, game.courtSides);
}
test("6A correction: game 1 starts with exactly one zero-score state and no rally", () => {
  const e = setup();
  assert.equal(getHistoryRows(e.getState()).rows.length, 0);
  e.startMatch(); e.startMatch();
  const g = e.getState(), { rows, rallies, history } = getHistoryRows(g);
  assert.equal(rows.length, 1); assert.equal(rallies.length, 0);
  assert.equal(history.rallyCount, 0); assert.equal(history.stateHistoryComplete, true);
  assert.deepEqual(rows[0].score, { teamA: 0, teamB: 0 });
  assert.equal(rows[0].matchId, "qf1"); assert.equal(rows[0].gameNumber, 1);
  assert.equal(rows[0].revision, g.revision);
});
test("6A correction: game 2 initial state waits for explicit start and final setup", () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 15);
  assert.equal(e.getState().gameInitialStates.length, 1);
  e.clearLastSetResult(); e.swapPlayers("teamA"); e.swapPlayers("teamB");
  e.startMatch(); e.startMatch();
  const d = view(e);
  assert.equal(d.last.gameNumber, 2); assert.equal(d.last.initial, true);
  assert.equal(e.getState().gameInitialStates.length, 2);
  assertCourtMatchesGame(d, e.getState());
  assert.deepEqual(d.snapshot.courtSides, { left: "teamB", right: "teamA" });
});
test("6A correction: game 3 begins with its own state and winner-selected service", () => {
  const e = thirdGame();
  assert.deepEqual(e.getState().gameInitialStates.map(s => s.gameNumber), [1, 2, 3]);
  const d = view(e);
  assert.equal(d.last.initial, true); assert.equal(d.last.gameNumber, 3);
  assert.equal(d.serverTeam, "teamB"); assert.equal(d.receiverTeam, "teamA");
  assertCourtMatchesGame(d, e.getState());
});
test("6A correction: starting court uses final prematch swaps and selected first server", () => {
  const e = setup(); e.setFirstServerTeam("teamB"); e.swapPlayers("teamB"); e.swapPlayers("teamA");
  assert.equal(e.getState().gameInitialStates.length, 0);
  e.startMatch();
  const d = view(e);
  assert.deepEqual(names(d), ["B2", "A2"]);
  assert.equal(d.server.court, "RIGHT"); assert.equal(d.receiver.court, "RIGHT");
  assertCourtMatchesGame(d, e.getState());
  const cells = getCourtDiagramCells(d.snapshot, d.serverTeam, d.receiverTeam, d.server.court);
  assert.deepEqual(cells.map(column => column.map(c => c.name)), [["A1", "A2"], ["B2", "B1"]]);
  assert.equal(cells[0][1].receiver, true); assert.equal(cells[1][0].server, true);
});
test("6A correction: service winner at 1–0 shows next receiver and shifted serving team", () => {
  const e = setup(); e.startMatch(); point(e, "teamA");
  const g = e.getState(), d = view(e);
  assert.deepEqual(names(d), ["A1", "B2"]);
  assert.equal(d.server.court, "LEFT"); assert.equal(d.receiver.court, "LEFT");
  assertCourtMatchesGame(d, g);
  assert.deepEqual(g.rallyHistory[0].positions, { teamA: 0, teamB: 0 });
  assert.deepEqual(decodeCourtState(g.rallyHistory[0].after).positions, { teamA: 1, teamB: 0 });
  assert.equal(d.last.winnerTeam, "teamA");
  point(e, "teamA");
  assert.deepEqual(names(view(e)), ["A1", "B1"]);
  assert.equal(view(e).rows.length, 3);
});
test("6A correction: receiving team wins and service rotates without swapping its players", () => {
  const e = setup(); e.startMatch(); point(e, "teamB");
  const d = view(e);
  assert.deepEqual(names(d), ["B2", "A2"]);
  assert.equal(d.serverTeam, "teamB"); assert.equal(d.server.court, "LEFT");
  assert.deepEqual(decodeCourtState(e.getState().rallyHistory[0].after).positions, { teamA: 0, teamB: 0 });
  assertCourtMatchesGame(d, e.getState());
  point(e, "teamB");
  assert.deepEqual(names(view(e)), ["B2", "A1"]);
  point(e, "teamA");
  assert.deepEqual(names(view(e)), ["A2", "B1"]);
  assertCourtMatchesGame(view(e), e.getState());
});
for (const [format, threshold] of [[15, 8], [21, 11]]) {
  test(`6A correction: ${format}-point deciding-game court change updates only on confirmation`, () => {
    const e = thirdGame(format); point(e, "teamA", threshold);
    const before = e.getState(), d = view(e);
    assert.equal(before.thirdGameSwapPending, true); assertCourtMatchesGame(d, before);
    e.confirmThirdSetSwap();
    const after = e.getState(), changed = view(e);
    assert.equal(after.rallyHistory.length, before.rallyHistory.length);
    assert.equal(changed.last.eventId, d.last.eventId);
    assert.notEqual(changed.snapshot.courtSides.left, d.snapshot.courtSides.left);
    assert.deepEqual(names(changed), names(d));
    assertCourtMatchesGame(changed, after);
    const cells = getCourtDiagramCells(changed.snapshot, changed.serverTeam, changed.receiverTeam, changed.server.court);
    assert.equal(cells.flat().filter(cell => cell.server).length, 1);
    assert.equal(cells.flat().filter(cell => cell.receiver).length, 1);
    point(e, "teamA"); e.undo(); assertCourtMatchesGame(view(e), e.getState());
    e.undo(); assert.equal(e.getState().thirdGameSwapDone, false);
    assertCourtMatchesGame(view(e), e.getState());
  });
}
test("6A correction: first-point Undo returns to original initial state without duplicate on re-score", () => {
  const e = setup(); e.startMatch(); const initial = e.getState().gameInitialStates;
  point(e, "teamA"); const event = e.getState().rallyHistory[0].eventId;
  e.undo();
  assert.deepEqual(e.getState().gameInitialStates, initial);
  assert.equal(view(e).rows.length, 1); assert.deepEqual(names(view(e)), ["A1", "B1"]);
  point(e, "teamB"); assert.deepEqual(e.getState().gameInitialStates, initial);
  assert.notEqual(e.getState().rallyHistory[0].eventId, event);
  assert.equal(view(e).rows.length, 2);
});
test("6A correction: Undo across game boundary removes obsolete later start and preserves earlier start", () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 15); startNext(e); point(e, "teamB");
  const initial = e.getState().gameInitialStates;
  e.undo(); assert.deepEqual(e.getState().gameInitialStates, initial);
  e.undo(); assert.deepEqual(e.getState().gameInitialStates, initial.slice(0, 1));
  assert.equal(e.getState().gameNumber, 1); assert.equal(e.getState().score.teamA, 14);
  point(e, "teamA"); e.clearLastSetResult(); e.swapPlayers("teamB"); e.startMatch();
  assert.equal(e.getState().gameInitialStates.length, 2); assertCourtMatchesGame(view(e), e.getState());
});
test("6A correction: terminal rows preserve game court before reset and hide next service", () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 14);
  const leftBefore = e.getState().courtSides.left;
  point(e, "teamA");
  let d = view(e);
  assert.equal(d.last.terminal, true); assert.equal(d.last.matchTerminal, false);
  assert.equal(d.server, null); assert.equal(d.receiver, null);
  assert.equal(d.snapshot.courtSides.left, leftBefore);
  assert.notEqual(e.getState().courtSides.left, leftBefore);
  assert.deepEqual(d.last.score, { teamA: 15, teamB: 0 });
  startNext(e); point(e, "teamA", 15);
  d = view(e); assert.equal(d.last.matchTerminal, true); assert.equal(d.server, null);
  assertCourtMatchesGame(d, e.getState());
  assert.equal(getCourtDiagramCells(d.snapshot, null, null).flat().some(cell => cell.server || cell.receiver), false);
});
test("6A correction: browser refresh and mandatory Pull preserve exact game starts, court states and revision", () => {
  const e = thirdGame(); point(e, "teamB", 3);
  const state = e.getState(), wire = JSON.parse(JSON.stringify({ tournamentId: "outdoor", revision: state.revision, gameState: state }));
  const restored = setup(); restored.setFullState(wire.gameState);
  assert.deepEqual(restored.getState(), state);
  const handover = setup(); handover.setFullState(validatePullServerData({ serverData: wire, tournamentId: "outdoor" }).serverGame);
  handover.startMatch();
  assert.deepEqual(handover.getState(), state);
  assert.equal(canWriteLiveState({ device: { id: "old", mode: "primary", authorityEpoch: 1 }, authority: { deviceId: "new", epoch: 2 }, tournamentId: "outdoor" }).allowed, false);
  point(handover, "teamA"); assert.deepEqual(handover.getState().gameInitialStates, state.gameInitialStates);
  assert.throws(() => validatePullServerData({ serverData: wire, tournamentId: "indoor" }), /different tournament/);
});
test("6A correction: initial and post-rally records survive permanent transaction and exact acknowledgement", async () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 15); startNext(e); point(e, "teamA", 15);
  const game = e.getState(), payload = buildMatchResultPayload(game, 1);
  assert.equal(payload.historyVersion, 2); assert.equal(payload.stateHistoryComplete, true);
  const records = new Map();
  const tx = { get: async ref => ({ data: () => records.get(ref) }), set: (ref, data) => records.set(ref, JSON.parse(JSON.stringify(data))) };
  const args = { transaction: tx, resultRef: "outdoor/qf1", tournamentId: "outdoor", resultDocumentId: "qf1", deviceId: "new", expectedEpoch: 2, validateAuthority: async () => ({ authority: { epoch: 2 } }) };
  await writeHistoryResult({ ...args, payload });
  const saved = records.get(args.resultRef);
  assert.equal(matchesRallyHistory(saved, payload), true);
  assert.equal(matchesRallyHistory({ ...saved, gameInitialStates: [] }, payload), false);
  assert.deepEqual(getResultHistoryGame(saved).gameInitialStates, game.gameInitialStates);
  assert.equal(getHistoryRows(getResultHistoryGame(saved)).rows.length, 32);
  await assert.rejects(writeHistoryResult({ ...args, payload: { ...payload, stateHistoryComplete: false, gameInitialStates: [] } }), /partial court history/);
  await assert.rejects(writeHistoryResult({ ...args, expectedEpoch: 1, payload }), /authority changed/);
  e.startNewMatch(); assert.deepEqual(e.getState().gameInitialStates, []);
  assert.deepEqual(records.get(args.resultRef).gameInitialStates, game.gameInitialStates);
});
for (const [format, cap, total] of [[15, 21, 123], [21, 30, 177]]) {
  test(`6A correction: maximum ${format}-point history has ${total} rallies plus three initial states within size limit`, () => {
    const e = setup(format); e.startMatch();
    for (const winner of ["teamA", "teamB", "teamA"]) {
      for (let n = 0; n < cap - 1; n++) {
        for (const team of ["teamA", "teamB"]) {
          if (e.getState().thirdGameSwapPending) e.confirmThirdSetSwap();
          point(e, team);
        }
      }
      point(e, winner);
      if (!e.getState().matchFinished) startNext(e);
    }
    const g = e.getState(), payload = buildMatchResultPayload(g, 1), { rows } = getHistoryRows(g);
    assert.equal(g.rallyHistory.length, total); assert.equal(rows.length, total + 3);
    assert.equal(payload.rallyCount, total); assert.equal(payload.stateHistoryComplete, true);
    assert.equal(g.history.length, total);
    assert.ok(g.history.every(s => !Object.hasOwn(s, "gameInitialStates")));
    assert.ok(estimateHistoryBytes(g) < 200 * 1024);
    assert.ok(estimateHistoryBytes(payload) < 100 * 1024);
    const prior = JSON.parse(JSON.stringify(g)); delete prior.gameInitialStates; prior.rallyHistory.forEach(r => delete r.after);
    const priorPayload = buildMatchResultPayload(prior, 1);
    console.info(`SIZE ${format}: live JSON=${Buffer.byteLength(JSON.stringify(g))}, live estimated=${estimateHistoryBytes(g)}, result JSON=${Buffer.byteLength(JSON.stringify(payload))}, result estimated=${estimateHistoryBytes(payload)}, live increase=${estimateHistoryBytes(g)-estimateHistoryBytes(prior)}, result increase=${estimateHistoryBytes(payload)-estimateHistoryBytes(priorPayload)}`);
  });
}
test("6A correction: legacy v1 rows reliably reconstruct first state and next court without mutating storage", () => {
  const e = setup(); e.startMatch(); point(e, "teamA"); point(e, "teamB");
  const old = e.getState(); delete old.gameInitialStates; old.rallyHistory.forEach(r => delete r.after);
  const serialized = JSON.stringify(old), { rows, history } = getHistoryRows(old);
  assert.equal(history.historyVersion, 1); assert.equal(rows.length, 3);
  assert.equal(rows[0].reconstructed, true); assert.equal(rows[0].timestamp, undefined);
  assert.deepEqual(names(getHistoryRowDisplay(rows[1], history.rallyRoster)), ["A1", "B2"]);
  assert.deepEqual(names(getHistoryRowDisplay(rows[2], history.rallyRoster)), ["B2", "A1"]);
  assert.equal(JSON.stringify(old), serialized);
  old.rallyHistory.shift(); old.history = [];
  assert.equal(getHistoryRows(old).rows.some(r => r.initial), false);
  assert.equal(getHistoryRows(getResultHistoryGame({ matchId: "old", setResults: [{ teamA: 15, teamB: 0 }] })).rows.length, 0);
});
test("6A correction: legacy result acknowledgement does not downgrade enriched history", () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 15); startNext(e); point(e, "teamA", 15);
  const g = e.getState(), enriched = buildMatchResultPayload(g, 1);
  delete g.gameInitialStates; g.rallyHistory.forEach(r => delete r.after);
  const old = buildMatchResultPayload(g, 1);
  assert.equal(matchesRallyHistory(old, old), true);
  assert.equal(matchesRallyHistory(enriched, old), true);
  assert.equal(matchesRallyHistory(old, enriched), false);
});
test("6A correction: repeated hydration and rendering never generate new revisions or sync writes", async () => {
  const e = setup(); e.startMatch();
  let writes = 0;
  const sync = createLatestStateSync({ write: async state => { writes++; return { acknowledgedRevision: state.revision }; } });
  const state = e.getState(); await sync.enqueue(state);
  for (let i = 0; i < 5; i++) {
    e.setFullState(JSON.parse(JSON.stringify(state)));
    getHistoryRows(e.getState()); await sync.enqueue(e.getState());
  }
  assert.equal(writes, 1);
  assert.deepEqual(e.getState(), state);
  const changed = JSON.parse(JSON.stringify(state)); changed.gameInitialStates[0].court ^= 16;
  assert.equal(hasConflictingRallyRevision(changed, state, state.revision), true);
  point(e, "teamA"); await sync.enqueue(e.getState()); assert.equal(writes, 2);
  assert.equal(encodeCourtState(e.getState()), e.getState().rallyHistory[0].after);
});

test("6A correction: offline first game start and first rally coalesce into one complete recovered snapshot", async () => {
  const e = setup(); e.startMatch();
  let offline = true;
  const writes = [];
  const sync = createLatestStateSync({ write: async state => {
    if (offline) throw new Error("offline");
    writes.push(state);
    return { acknowledgedRevision: state.revision };
  } });
  await assert.rejects(sync.enqueue(e.getState()), /offline/);
  point(e, "teamA"); await assert.rejects(sync.enqueue(e.getState()), /offline/);
  offline = false; await sync.retry();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].gameInitialStates.length, 1);
  assert.equal(writes[0].rallyHistory.length, 1);
  assert.equal(getHistoryRows(writes[0]).rows.length, 2);
});

test("6A correction: isolated legacy deciding-game threshold does not invent a confirmed court change", () => {
  const e = thirdGame(); point(e, "teamA", 8);
  const old = e.getState();
  const last = old.rallyHistory.at(-1); delete last.after;
  const result = getResultHistoryGame({ matchId: "old", gameFormat: 15, setResults: old.setResults, rallyRoster: { teamA: ["A1", "A2"], teamB: ["B1", "B2"] }, rallyHistory: [last] });
  const { rows } = getHistoryRows(result);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].courtState, null);
  assert.equal(rows[0].reconstructed, true);
});
