import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { buildRallyHistoryPayload, decodeCourtState } from "./rallyHistory.js";
import { createTournamentDataCache } from "./tournamentDataCache.js";
import { stateToken } from "./durableRecovery.js";

const score = (engine, team) => engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
function prepare(format) {
  const engine = createScoringEngine();
  engine.loadPrematchData({ matchId: "QF1", tournamentMatchId: "QF1", matchLabel: "QF1", round: "QF", teamAId: "a", teamBId: "b", teamA: { name: "A", players: ["A1", "A2"] }, teamB: { name: "B", players: ["B1", "B2"] }, gameFormat: format });
  return engine;
}

for (const [format, cap, total] of [[15, 21, 123], [21, 30, 177]]) {
  test(`Phase 8: every rally retained at ${format}-point maximum with Undo/recompletion`, () => {
    const engine = prepare(format);
    for (const winner of ["teamA", "teamB", "teamA"]) {
      const loser = winner === "teamA" ? "teamB" : "teamA";
      engine.clearLastSetResult(); engine.startMatch();
      for (let i = 0; i < cap - 1; i++) {
        for (const team of [winner, loser]) {
          score(engine, team);
          if (engine.getState().thirdGameSwapPending) engine.confirmThirdSetSwap();
        }
      }
      score(engine, winner);
    }
    const completed = engine.getState();
    assert.equal(completed.matchFinished, true);
    assert.equal(completed.rallyHistory.length, total);
    engine.undo(); assert.equal(engine.getState().rallyHistory.length, total - 1);
    score(engine, "teamA");
    const hist = buildRallyHistoryPayload(engine.getState());
    assert.equal(hist.rallyCount, total); assert.equal(hist.historyComplete, true); assert.equal(hist.stateHistoryComplete, true);
    assert.equal(hist.gameInitialStates.length, 3);
    assert.equal(new Set(hist.rallyHistory.map(r => r.eventId)).size, total);
    assert.ok(hist.rallyHistory.every(r => decodeCourtState(r.after)));
    assert.deepEqual(engine.getState().setResults, completed.setResults);
  });
}

test("Phase 8: delayed write pressure retains only the latest complete scoring snapshot", async () => {
  const engine = prepare(21); engine.startMatch();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const writes = [];
  const sync = createLatestStateSync({ write: async game => { writes.push(game); if (writes.length === 1) await gate; return { acknowledgedRevision: game.revision }; } });
  const pending = [];
  for (let i = 0; i < 40; i++) {
    score(engine, i % 2 ? "teamB" : "teamA"); pending.push(sync.enqueue(engine.getState()));
    if (i % 5 === 4) { engine.undo(); pending.push(sync.enqueue(engine.getState())); score(engine, i % 2 ? "teamB" : "teamA"); pending.push(sync.enqueue(engine.getState())); }
  }
  assert.equal(writes.length, 1); release(); await Promise.all(pending);
  while (sync.getStatus().state === "syncing") await sync.flush();
  assert.equal(writes.length, 2); assert.equal(stateToken(writes.at(-1)), stateToken(engine.getState()));
  assert.equal(writes.at(-1).rallyHistory.length, 40);
  assert.equal(sync.getStatus().acknowledgedRevision, engine.getState().revision);
});

test("Phase 8: 100 tournament cache lease cycles share listeners and bound inactive entries", () => {
  let starts = 0, stops = 0, active = 0, peak = 0;
  const cache = createTournamentDataCache({ maxInactive: 2, listen: (_id, _kind, next) => { starts++; active++; peak = Math.max(peak, active); next({ records: [], verified: true }); return () => { stops++; active--; }; } });
  for (let i = 0; i < 100; i++) {
    const release1 = cache.acquire(`t${i}`), release2 = cache.acquire(`t${i}`);
    assert.equal(active, 3); release1(); assert.equal(active, 3); release2(); release2();
    assert.equal(active, 0); assert.ok(cache.size() <= 2);
  }
  assert.equal(starts, 300); assert.equal(stops, 300); assert.equal(peak, 3);
});
