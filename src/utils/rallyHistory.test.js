import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { buildMatchResultPayload } from "./utility.js";
import { buildRallyHistoryPayload, getRallyDisplay, getResultHistoryGame, getLegacyRallyRows } from "./rallyHistory.js";
import { isExistingResultAcknowledged } from "./resultAcknowledgement.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { canWriteLiveState, canWritePermanentResult } from "./deviceAuthority.js";
import { getResultKey } from "./resultIdentity.js";
import { assertHistoryDocumentSize, estimateHistoryBytes } from "./historyDocumentSize.js";

function engineFor(format, matchId = "QF1") {
  const engine = createScoringEngine();
  engine.loadPrematchData({ matchId, tournamentMatchId: matchId, matchLabel: matchId, round: "QF", teamAId: "A", teamBId: "B", teamA: { name: "Team A", players: ["Alice", "Anita"] }, teamB: { name: "Team B", players: ["Bob", "Bikash"] }, gameFormat: format });
  engine.startMatch();
  return engine;
}

function point(engine, team) {
  const state = engine.getState();
  if (state.thirdGameSwapPending) engine.confirmThirdSetSwap();
  engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
}
function maximumMatch(format, id) {
  const engine = engineFor(format, id);
  const cap = format === 15 ? 21 : 30;
  for (const winner of ["teamA", "teamB", "teamA"]) {
    for (let i = 0; i < cap - 1; i++) { point(engine, "teamA"); point(engine, "teamB"); }
    point(engine, winner);
    if (!engine.getState().matchFinished) { engine.clearLastSetResult(); engine.startMatch(); }
  }
  return engine;
}
for (const [format, count] of [[15, 123], [21, 177]]) {
  test(`Phase 6A: ${format}-point maximum match preserves ${count} effective rallies and Undo snapshots`, () => {
    const engine = maximumMatch(format);
    const game = engine.getState();
    assert.equal(game.matchFinished, true);
    assert.equal(game.rallyHistory.length, count);
    assert.equal(game.history.length, count);
    assert.equal(new Set(game.rallyHistory.map(r => r.eventId)).size, count);
    const cap = format === 15 ? 21 : 30;
    const perGame = cap * 2 - 1;
    for (let i = 0; i < count; i++) {
      const rally = game.rallyHistory[i];
      assert.equal(rally.rallyNumber, i + 1);
      assert.equal(rally.gameNumber, Math.floor(i / perGame) + 1);
      assert.equal(rally.score.teamA + rally.score.teamB, i % perGame + 1);
      assert.ok(Number.isFinite(rally.timestamp));
      assert.equal(Object.hasOwn(game.history[i], "rallyHistory"), false);
      assert.equal(Object.hasOwn(game.history[i], "players"), false);
    }
    assert.equal(buildRallyHistoryPayload(game).historyComplete, true);
    assert.deepEqual(game.rallyHistory[perGame - 1].score, { teamA: cap, teamB: cap - 1 });
    assert.ok(assertHistoryDocumentSize(game) < 200 * 1024);
    const payload = buildMatchResultPayload(game, 1);
    assert.ok(assertHistoryDocumentSize(payload) < 100 * 1024);
    assert.deepEqual(getResultHistoryGame(payload).rallyHistory, game.rallyHistory);
    // Undo and re-score final point, retaining all earlier event IDs.
    engine.undo();
    assert.equal(engine.getState().matchFinished, false);
    assert.equal(engine.getState().rallyHistory.length, count - 1);
    point(engine, "teamA");
    const corrected = engine.getState();
    assert.deepEqual(corrected.rallyHistory.slice(0, -1), game.rallyHistory.slice(0, -1));
    assert.notEqual(corrected.rallyHistory.at(-1).eventId, game.rallyHistory.at(-1).eventId);
    assert.ok(corrected.revision > game.revision);
    assert.equal(corrected.matchFinished, true);
    // Undo all the way across every game boundary, including early rallies.
    for (let i = 0; i < count; i++) engine.undo();
    assert.equal(engine.getState().rallyHistory.length, 0);
    assert.deepEqual(engine.getState().score, { teamA: 0, teamB: 0 });
    assert.equal(engine.getState().gameNumber, 1);
  });
}

test("Phase 6A: service and receiver are captured before a service change and court rotation", () => {
  const engine = engineFor(15);
  point(engine, "teamA");
  point(engine, "teamB");
  const game = engine.getState();
  const roster = buildRallyHistoryPayload(game).rallyRoster;
  const first = getRallyDisplay(game.rallyHistory[0], roster);
  const second = getRallyDisplay(game.rallyHistory[1], roster);
  assert.equal(first.server.name, "Alice");
  assert.equal(first.receiver.name, "Bob");
  assert.equal(first.server.court, "RIGHT");
  assert.equal(second.server.name, "Alice");
  assert.equal(second.receiver.name, "Bikash");
  assert.equal(second.server.court, "LEFT");
  assert.equal(game.server.team, "teamB");
  assert.equal(game.rallyHistory[1].winnerTeam, "teamB");
});

test("Phase 6A: blocked points never create history; New Match clears previous history", () => {
  const engine = createScoringEngine();
  engine.addPoint("left");
  assert.equal(engine.getState().rallyHistory.length, 0);
  const finished = maximumMatch(15);
  finished.addPoint("left");
  assert.equal(finished.getState().rallyHistory.length, 123);
  finished.startNewMatch();
  assert.deepEqual(finished.getState().rallyHistory, []);
  assert.deepEqual(finished.getState().history, []);
});

test("Phase 6A: JSON round trip and mandatory Pull preserve history, positions and Undo", () => {
  const original = maximumMatch(21).getState();
  const restored = createScoringEngine();
  const wire = JSON.parse(JSON.stringify({ tournamentId: "outdoor", revision: original.revision, gameState: original }));
  const { serverGame } = validatePullServerData({ serverData: wire, tournamentId: "outdoor" });
  restored.setFullState(serverGame);
  assert.deepEqual(restored.getState(), original);
  restored.undo();
  assert.equal(restored.getState().rallyHistory.length, 176);
  point(restored, "teamA");
  assert.equal(restored.getState().rallyHistory.length, 177);
});

test("Phase 6A: offline coalescing retransmits the complete corrected history without duplication", async () => {
  const engine = engineFor(15);
  const writes = [];
  let offline = true;
  const sync = createLatestStateSync({ write: async state => {
    if (offline) throw new Error("offline");
    writes.push(JSON.parse(JSON.stringify(state)));
    return { acknowledgedRevision: state.revision };
  } });
  point(engine, "teamA");
  await assert.rejects(sync.enqueue(engine.getState()));
  point(engine, "teamB");
  await assert.rejects(sync.enqueue(engine.getState()));
  engine.undo();
  point(engine, "teamA");
  offline = false;
  await sync.enqueue(engine.getState());
  await sync.enqueue(engine.getState());
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].rallyHistory, engine.getState().rallyHistory);
});

test("Phase 6A: acknowledged result includes the exact history, including correction event identity", () => {
  const engine = maximumMatch(15);
  const original = buildMatchResultPayload(engine.getState(), 1);
  const check = data => isExistingResultAcknowledged({ exists: true, fromCache: false, data, resultDocumentId: "QF1", documentId: "QF1", expectedHistory: original });
  assert.equal(check(original), true);
  assert.equal(check({ ...original, rallyHistory: [] }), false);
  engine.undo(); point(engine, "teamA");
  assert.equal(check(buildMatchResultPayload(engine.getState(), 2)), false);
  assert.equal(isExistingResultAcknowledged({ exists: true, fromCache: true, data: original, expectedHistory: original, resultDocumentId: "QF1", documentId: "QF1" }), false);
});

test("Phase 6A: immutable result IDs and separate match/tournament histories", () => {
  const first = maximumMatch(15, "QF1").getState();
  const second = maximumMatch(21, "QF2").getState();
  const results = new Map([[getResultKey("outdoor", first), buildMatchResultPayload(first, 1)], [getResultKey("outdoor", second), buildMatchResultPayload(second, 2)], [getResultKey("indoor", first), buildMatchResultPayload(first, 3)]]);
  assert.equal(results.size, 3);
  assert.deepEqual([...results.values()].map(r => r.rallyHistory.length), [123, 177, 123]);
});

test("Phase 6A: legacy live snapshots and legacy result summaries remain usable without fabricating timestamps", () => {
  const engine = engineFor(15);
  point(engine, "teamA");
  const old = engine.getState();
  delete old.rallyHistory;
  const restored = createScoringEngine();
  restored.setFullState(old);
  assert.equal(getLegacyRallyRows(restored.getState()).length, 1);
  point(restored, "teamB");
  const game = restored.getState();
  assert.equal(game.rallyHistory[0].rallyNumber, 2);
  assert.equal(buildRallyHistoryPayload(game).historyComplete, false);
  assert.equal(getLegacyRallyRows(game).length, 1);
  const legacyResult = getResultHistoryGame({ matchLabel: "QF1", setResults: [{ teamA: 15, teamB: 10 }, { teamA: 15, teamB: 12 }] });
  assert.equal(legacyResult.rallyCount, 52);
  assert.equal(legacyResult.historyComplete, false);
  assert.deepEqual(legacyResult.rallyHistory, []);
});

test("Phase 6A: former Primary cannot publish history or permanently overwrite it", () => {
  const authority = { deviceId: "new", epoch: 2 };
  const device = { id: "old", mode: "primary", authorityEpoch: 1 };
  assert.equal(canWriteLiveState({ device, authority, tournamentId: "outdoor" }).allowed, false);
  assert.equal(canWritePermanentResult({ device, authority, tournamentId: "outdoor" }).allowed, false);
});

test("Phase 6A: size guard rejects oversize data without truncation", () => {
  const oversized = { rallyHistory: ["X".repeat(950 * 1024)] };
  assert.throws(() => assertHistoryDocumentSize(oversized), /exceeds/);
  assert.ok(estimateHistoryBytes(oversized) > 900 * 1024);
  assert.equal(oversized.rallyHistory[0].length, 950 * 1024);
});

test("Phase 6A: actual result transaction logic atomically stores, removes and re-completes history", async () => {
  const { writeHistoryResult, removeHistoryResult } = await import("./historyResultTransaction.js");
  const records = new Map();
  const transaction = {
    get: async ref => ({ data: () => records.get(ref) }),
    set: (ref, payload) => records.set(ref, JSON.parse(JSON.stringify(payload))),
    delete: ref => records.delete(ref),
  };
  let epoch = 4;
  const args = { transaction, resultRef: "outdoor/QF1", tournamentId: "outdoor", resultDocumentId: "QF1", deviceId: "primary", expectedEpoch: 4,
    validateAuthority: async () => ({ authority: { epoch } }) };
  const engine = maximumMatch(15);
  const original = buildMatchResultPayload(engine.getState(), 1);
  const ack = await writeHistoryResult({ ...args, payload: original });
  assert.equal(ack.saved, true);
  assert.deepEqual(records.get(args.resultRef).rallyHistory, original.rallyHistory);
  await writeHistoryResult({ ...args, resultRef: "outdoor/QF2", resultDocumentId: "QF2", payload: buildMatchResultPayload(maximumMatch(21, "QF2").getState(), 2) });
  await assert.rejects(writeHistoryResult({ ...args, payload: { ...original, historyComplete: false, rallyHistory: [] } }), /partial history/);
  epoch = 5;
  await assert.rejects(writeHistoryResult({ ...args, payload: original }), /authority changed/);
  await assert.rejects(removeHistoryResult(args), /authority changed/);
  assert.equal(records.size, 2);
  const newPrimary = { ...args, deviceId: "new", expectedEpoch: 5 };
  assert.equal((await removeHistoryResult(newPrimary)).deleted, true);
  engine.undo(); point(engine, "teamA");
  const corrected = buildMatchResultPayload(engine.getState(), 3);
  await writeHistoryResult({ ...newPrimary, payload: corrected });
  assert.deepEqual(records.get(args.resultRef).rallyHistory, corrected.rallyHistory);
  assert.notEqual(records.get(args.resultRef).rallyHistory.at(-1).eventId, original.rallyHistory.at(-1).eventId);
  assert.equal(records.get("outdoor/QF2").rallyHistory.length, 177);
});

test("Phase 6A: a rejected in-flight write cannot resurrect obsolete history after handover", async () => {
  let reject;
  let writes = 0;
  const sync = createLatestStateSync({ write: () => { writes++; return new Promise((_, fail) => { reject = fail; }); } });
  const engine = engineFor(15);
  point(engine, "teamA");
  const pending = sync.enqueue(engine.getState());
  sync.cancelPending();
  reject(new Error("obsolete authority"));
  await assert.rejects(pending);
  await sync.retry();
  assert.equal(writes, 1);
  assert.equal(sync.getStatus().state, "synced");
});

test("Phase 6A: paused scoring does not add records and pause/resume advance synchronization revisions", () => {
  const engine = engineFor(15);
  point(engine, "teamA");
  const before = engine.getState();
  engine.pauseMatch();
  point(engine, "teamB");
  const paused = engine.getState();
  assert.equal(paused.matchStatus, "paused");
  assert.deepEqual(paused.rallyHistory, before.rallyHistory);
  assert.ok(paused.revision > before.revision);
  engine.resumeMatch();
  assert.ok(engine.getState().revision > paused.revision);
  point(engine, "teamB");
  assert.equal(engine.getState().rallyHistory.length, 2);
});

test("Phase 6A: a corrupted score or duplicated event ID is never marked complete", () => {
  const game = maximumMatch(15).getState();
  game.rallyHistory[1].eventId = game.rallyHistory[0].eventId;
  assert.equal(buildRallyHistoryPayload(game).historyComplete, false);
  const corrected = maximumMatch(15).getState();
  corrected.rallyHistory[1].score.teamA += 2;
  assert.equal(buildRallyHistoryPayload(corrected).historyComplete, false);
});

test("Phase 6A: equal revision cannot overwrite a different rally sequence", async () => {
  const { hasConflictingRallyRevision } = await import("./rallyHistory.js");
  const engine = engineFor(15);
  point(engine, "teamA");
  const game = engine.getState();
  const remote = JSON.parse(JSON.stringify(game));
  assert.equal(hasConflictingRallyRevision(remote, game, game.revision), false);
  remote.rallyHistory[0].eventId = "different-event";
  assert.equal(hasConflictingRallyRevision(remote, game, game.revision), true);
  assert.equal(hasConflictingRallyRevision(remote, game, game.revision - 1), false);
});
