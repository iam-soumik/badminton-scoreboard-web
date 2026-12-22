import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { createScoringEngine } from "../logic/scoringEngine.js";
import * as historyUtils from "./rallyHistory.js";
import * as utility from "./utility.js";
import { validatePullServerData } from "./pullStateValidation.js";
import { createRecoveryJournal } from "./durableRecovery.js";
import { writeHistoryResult } from "./historyResultTransaction.js";
import { createLatestStateSync } from "./latestStateSync.js";

const { getHistoryRows, getHistoryRowDisplay, getHistoryScoreDisplay, getResultHistoryGame, decodeCourtState, getCourtDiagramCells, matchesRallyHistory } = historyUtils;
const { buildMatchResultPayload } = utility;
const dash = "\u2013";
const stateScore = (left, right) => `${left}${dash}${right}`;
function setup(format = 15) {
  const e = createScoringEngine();
  e.loadPrematchData({ matchId: "sf1", tournamentMatchId: "sf1", matchLabel: "SF1", teamAId: "a", teamBId: "b", teamA: { name: "A1 / A2", players: ["A1", "A2"] }, teamB: { name: "B1 / B2", players: ["B1", "B2"] }, gameFormat: format });
  return e;
}
function point(e, team, n = 1) {
  for (let i = 0; i < n; i++) e.addPoint(e.getState().courtSides.left === team ? "left" : "right");
}
function nextGame(e) { e.clearLastSetResult(); e.startMatch(); }
function thirdGame(format) {
  const e = setup(format); e.startMatch(); point(e, "teamA", format); nextGame(e); point(e, "teamB", format); nextGame(e); return e;
}
function reportedScenario() {
  const e = setup(); e.startMatch();
  // 41 rallies in a maximum-length first game, followed by 7 in game 2.
  for (let i = 0; i < 20; i++) { point(e, "teamA"); point(e, "teamB"); }
  point(e, "teamA"); nextGame(e); point(e, "teamA", 5); point(e, "teamB", 2); return e;
}
function rowEntries(game) {
  const { history, rows } = getHistoryRows(game);
  return rows.map(row => ({ row, display: getHistoryRowDisplay(row, history.rallyRoster), score: getHistoryScoreDisplay(row, game.teamInfo) }));
}
function assertCourtScore(entry, left, right, leftTeam) {
  assert.equal(entry.score.courtOrdered, true);
  assert.equal(entry.score.text, stateScore(left, right));
  assert.equal(entry.display.snapshot.courtSides.left, leftTeam);
  const cells = getCourtDiagramCells(entry.display.snapshot, entry.display.serverTeam, entry.display.receiverTeam, entry.display.server?.court);
  assert.equal(cells[0][0].team, leftTeam);
  assert.notEqual(cells[1][0].team, leftTeam);
}
function signature(game) { return rowEntries(game).map(({row, score, display}) => [row.eventId, row.gameNumber, row.score, score, display?.snapshot.courtSides]); }

// Execute the real JSX with a local selected-game hook and the real MiniCourt.
// No browser, Firebase, or extra package is needed to test the rendered rows.
const require = createRequire(import.meta.url);
function load(relative, deps) {
  const { code } = transformSync(readFileSync(new URL(relative, import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => Object.hasOwn(deps, name) ? deps[name] : require(name), module, module.exports);
  return module.exports;
}
function elements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, predicate));
  if (!node || typeof node !== "object" || !node.props) return [];
  return [...(predicate(node) ? [node] : []), ...elements(node.props.children, predicate)];
}
function viewFixture(game, isPopup = false) {
  let selection = "all";
  const court = load("../components/MiniCourt.jsx", { "../utils/rallyHistory": historyUtils });
  const view = load("../components/MatchHistoryView.jsx", { "react": { useState: () => [selection, value => { selection = value; }] }, "./MiniCourt": court, "../utils/rallyHistory": historyUtils, "../utils/utility": utility }).default;
  const tree = () => view({ game, isPopup });
  return {
    markup: () => renderToStaticMarkup(tree()),
    rows: () => elements(tree(), n => n.props.className === "history-row").map(row => renderToStaticMarkup(row)),
    filter(label) { const button = elements(tree(), n => n.type === "button" && [n.props.children].flat().join("") === label)[0]; assert.ok(button); button.props.onClick(); },
  };
}

test("10M SF1 rally 48 Game 2 displays 2-5 with B on the left, while Game 1 retains A on the left", () => {
  const e = reportedScenario(), game = e.getState();
  const entries = rowEntries(game), before = JSON.stringify(game);
  assert.equal(game.rallyHistory.length, 48);
  assert.deepEqual(game.score, { teamA: 5, teamB: 2 });
  assertCourtScore(entries[0], 0, 0, "teamA");
  assertCourtScore(entries.find(r => r.row.rallyNumber === 41), 21, 20, "teamA");
  assertCourtScore(entries.find(r => r.row.initial && r.row.gameNumber === 2), 0, 0, "teamB");
  assertCourtScore(entries.at(-1), 2, 5, "teamB");
  assert.match(entries.at(-1).score.description, /Left court: B1 \/ B2 2; Right court: A1 \/ A2 5/);
  assert.equal(entries.at(-1).row.winnerTeam, "teamB");
  assert.equal(JSON.stringify(game), before);
  const view = viewFixture(game, true), last = view.rows().at(-1);
  assert.match(view.markup(), /history-popup-wrapper/);
  assert.ok(view.markup().includes(`Score (Left ${dash} Right)`));
  assert.ok(last.includes(`aria-hidden="true">2${dash}5</span>`));
  assert.ok(last.indexOf('title="B') < last.indexOf('title="A'));
  assert.doesNotMatch(last, /history-score-fallback/);
  assert.match(view.markup(), /Game scores: 21-20/);
});

test("10M prematch Swap Teams preserves logical IDs/roster and physical score order", () => {
  const e = setup(); e.swapTeams(); e.startMatch(); point(e, "teamA", 4); point(e, "teamB", 1);
  const game = e.getState(), entries = rowEntries(game);
  assert.equal(game.prematch.teamAId, "b"); assert.equal(game.prematch.teamBId, "a");
  assertCourtScore(entries[0], 0, 0, "teamA"); assertCourtScore(entries.at(-1), 4, 1, "teamA");
  assert.match(entries.at(-1).score.description, /Left court: B1 \/ B2 4; Right court: A1 \/ A2 1/);
  point(e, "teamA", 11); nextGame(e); point(e, "teamB", 2); point(e, "teamA");
  const later = rowEntries(e.getState()).at(-1); assertCourtScore(later, 2, 1, "teamB");
  assert.match(later.score.description, /Left court: A1 \/ A2 2; Right court: B1 \/ B2 1/);
});

for (const [format, threshold] of [[15, 8], [21, 11]]) {
  test(`10M ${format}-point deciding-game confirmed changeover updates only the matching threshold court; Undo preserves history`, () => {
    const e = thirdGame(format); point(e, "teamB", 2); point(e, "teamA", threshold);
    let entries = rowEntries(e.getState());
    const initial = entries.find(r => r.row.gameNumber === 3 && r.row.initial);
    assertCourtScore(initial, 0, 0, "teamA");
    assertCourtScore(entries.at(-2), threshold - 1, 2, "teamA");
    assertCourtScore(entries.at(-1), threshold, 2, "teamA");
    const before = signature(e.getState());
    assert.equal(e.getState().thirdGameSwapPending, true);
    e.confirmThirdSetSwap(); entries = rowEntries(e.getState());
    assertCourtScore(entries.at(-1), 2, threshold, "teamB");
    assert.deepEqual(signature(e.getState()).slice(0, -1), before.slice(0, -1));
    assert.equal(entries.at(-1).row.eventId, before.at(-1)[0]);
    assert.equal(entries.at(-1).row.leftTeam, "teamA"); // Pre-rally court differs from post-rally court.
    point(e, "teamB"); assertCourtScore(rowEntries(e.getState()).at(-1), 3, threshold, "teamB");
    e.undo(); assertCourtScore(rowEntries(e.getState()).at(-1), 2, threshold, "teamB");
    e.undo(); assert.equal(e.getState().thirdGameSwapDone, false);
    assertCourtScore(rowEntries(e.getState()).at(-1), threshold - 1, 2, "teamA");
  });
}

test("10M Undo across game start removes obsolete later state, restoring earlier physical orientation", () => {
  const e = setup(); e.startMatch(); point(e, "teamA", 15); nextGame(e); point(e, "teamB");
  assertCourtScore(rowEntries(e.getState()).at(-1), 1, 0, "teamB");
  e.undo(); assertCourtScore(rowEntries(e.getState()).at(-1), 0, 0, "teamB");
  e.undo(); assert.equal(e.getState().gameNumber, 1);
  assertCourtScore(rowEntries(e.getState()).at(-1), 14, 0, "teamA");
  assert.equal(rowEntries(e.getState()).some(x => x.row.gameNumber === 2), false);
});

for (const [format, cap] of [[15, 21], [21, 30]]) {
  test(`10M ${format}-point maximum match history/terminal scores and permanent result transaction remain canonical`, async () => {
    const e = setup(format); e.startMatch();
    for (const winner of ["teamA", "teamB", "teamA"]) {
      for (let i = 0; i < cap - 1; i++) for (const team of ["teamA", "teamB"]) {
        if (e.getState().thirdGameSwapPending) e.confirmThirdSetSwap(); point(e, team);
      }
      point(e, winner); if (!e.getState().matchFinished) nextGame(e);
    }
    const game = e.getState(), snapshot = JSON.stringify(game), entries = rowEntries(game);
    assert.equal(game.matchFinished, true);
    assert.equal(entries.length, 3 * (2 * cap - 1) + 3);
    for (const entry of entries) {
      const court = decodeCourtState(entry.row.initial ? entry.row.court : entry.row.after);
      assertCourtScore(entry, entry.row.score[court.leftTeam], entry.row.score[court.leftTeam === "teamA" ? "teamB" : "teamA"], court.leftTeam);
    }
    const terminals = entries.filter(entry => entry.row.terminal);
    assert.equal(terminals.length, 3); assert.equal(terminals[2].row.matchTerminal, true);
    const payload = buildMatchResultPayload(game, 1);
    assert.deepEqual(payload.setResults, [{teamA:cap,teamB:cap-1},{teamA:cap-1,teamB:cap},{teamA:cap,teamB:cap-1}]);
    const records = new Map();
    const transaction = { get: async ref => ({ data: () => records.get(ref) }), set(ref, data) { records.set(ref, structuredClone(data)); } };
    await writeHistoryResult({ transaction, resultRef: "t/sf1", summaryRef: "t/summary/sf1", payload, tournamentId: "t", resultDocumentId: "sf1", deviceId: "d", expectedEpoch: 2, validateAuthority: async () => ({ authority: { epoch: 2 } }) });
    const saved = records.get("t/sf1");
    assert.equal(matchesRallyHistory(saved, payload), true);
    assert.deepEqual(records.get("t/summary/sf1").setResults, payload.setResults);
    assert.deepEqual(signature(getResultHistoryGame(saved)), signature(game));
    assert.equal(JSON.stringify(game), snapshot);
  });
}

test("10M live popup, completed view and all individual game filters use identical court scores", () => {
  const e = reportedScenario(); point(e, "teamA", 10); const game = e.getState();
  const live = viewFixture(game, true), permanent = viewFixture(getResultHistoryGame(buildMatchResultPayload(game, 1)));
  assert.deepEqual(live.rows(), permanent.rows());
  const all = live.rows();
  for (const view of [live, permanent]) {
    view.filter("Game 1"); assert.equal(view.rows().length, 42); assert.ok(view.rows().every(row => row.includes(" / G1")));
    view.filter("Game 2"); assert.equal(view.rows().length, 18); assert.ok(view.rows().every(row => row.includes(" / G2")));
    assert.ok(view.rows().find(row => row.includes("48 / G2")).includes(`aria-hidden="true">2${dash}5</span>`));
    view.filter("All Games"); assert.deepEqual(view.rows(), all);
  }
  const third = viewFixture(thirdGame(15).getState()); third.filter("Game 3"); assert.equal(third.rows().length, 1); assert.ok(third.rows()[0].includes("Start / G3"));
});

test("10M serialized refresh, mandatory Pull and durable offline journal preserve court-oriented history without new sync writes", async () => {
  const e = reportedScenario(), remote = e.getState();
  const data = new Map(), storage = { async put(record) { data.set(record.key, structuredClone(record)); }, async get(key) { return data.get(key); }, async delete(key) { data.delete(key); } };
  const scope = { projectId: "demo-test", userId: "u", deviceId: "d", tournamentId: "t" };
  const journal = createRecoveryJournal(scope, { storage }); journal.initialize(remote, 2);
  point(e, "teamB"); journal.capture(e.getState()); await journal.flush();
  const record = await createRecoveryJournal(scope, { storage }).load();
  const wire = JSON.parse(JSON.stringify({ tournamentId: "t", revision: remote.revision, gameState: remote }));
  const handover = setup(); handover.setFullState(validatePullServerData({ serverData: wire, tournamentId: "t" }).serverGame);
  assert.deepEqual(signature(handover.getState()), signature(remote));
  const recovered = setup(); recovered.setFullState(JSON.parse(JSON.stringify(record.game)));
  assertCourtScore(rowEntries(recovered.getState()).at(-1), 3, 5, "teamB");
  assert.deepEqual(signature(recovered.getState()), signature(e.getState()));
  let writes = 0;
  const sync = createLatestStateSync({ write: async game => { writes++; return { acknowledgedRevision: game.revision }; } });
  await sync.enqueue(recovered.getState()); viewFixture(recovered.getState()).markup(); await sync.enqueue(recovered.getState());
  assert.equal(writes, 1); // Rendering adds no revisions or publications.
});

test("10M legacy reliable orientation is used; ambiguous or malformed courts explicitly fall back to team order", () => {
  const e = thirdGame(15); point(e, "teamB", 2); point(e, "teamA", 8);
  const game = e.getState(), roster = { teamA: ["A1", "A2"], teamB: ["B1", "B2"] };
  const last = {...game.rallyHistory.at(-1)}; delete last.after;
  const legacy = getResultHistoryGame({ matchId: "old", gameFormat: 15, setResults: game.setResults, rallyRoster: roster, rallyHistory: [last] });
  const entry = rowEntries(legacy).at(-1);
  assert.equal(entry.row.courtState, null); assert.equal(entry.display, null); assert.equal(entry.score.courtOrdered, false);
  assert.equal(entry.score.text, stateScore(8, 2)); assert.match(entry.score.description, /Court order unavailable/);
  const html = viewFixture(legacy).markup(); assert.ok(html.includes(`Team A ${dash} Team B`)); assert.match(html, /history-score-fallback/); assert.doesNotMatch(html, /class="mini-court"/);
  const malformed = {...game, courtSides: {left: "unknown", right: "teamA"}, rallyHistory: game.rallyHistory.map(r => r.eventId === last.eventId ? last : r)};
  assert.equal(rowEntries(malformed).at(-1).score.courtOrdered, false);
  const reliable = reportedScenario().getState(); const original = signature(reliable);
  delete reliable.gameInitialStates; reliable.rallyHistory.forEach(r => delete r.after);
  assert.equal(rowEntries(reliable).at(-1).score.text, stateScore(2,5));
  assert.equal(rowEntries(reliable).find(r => r.row.rallyNumber === 41).score.text, stateScore(21,20));
  assert.equal(original.at(-1)[3].text, stateScore(2,5));
  const noRoster = {...getResultHistoryGame(buildMatchResultPayload(game, 1)), rallyRoster: {}};
  assert.equal(rowEntries(noRoster).at(-1).score.courtOrdered, true); // Court bits still prove the orientation.
  assert.equal(rowEntries(noRoster).at(-1).display, null);
  const noInitial = setup(); noInitial.startMatch(); const noInitialState = noInitial.getState();
  delete noInitialState.gameInitialStates; delete noInitialState.courtSides;
  assert.equal(getHistoryRows(noInitialState).rows.length, 0); // Cannot invent the starting court.
});
