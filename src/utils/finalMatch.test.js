import test from "node:test";
import assert from "node:assert/strict";
import { getMatchLabels, getMatchDisplayLabel, getFinalConflict, getSelectableMatches, getFinalParticipants, getProgressionAssignments, getActiveTournamentRound, buildMatchResultPayload, resultMatchesTournamentMatch } from "./utility.js";
import { participantReferences } from "./registrationIntegrity.js";
import { mutateTournamentMatch } from "./matchManagementTransaction.js";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { getResultHistoryGame, getHistoryRows } from "./rallyHistory.js";
import { writeHistoryResult } from "./historyResultTransaction.js";
import { getResultDocumentId } from "./resultIdentity.js";
import { audioScope, nextAudioAssignment, assignmentMatches, shouldRevokeAudio, createAudioController } from "./audioManagement.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as utilities from "./utility.js";
import * as cacheUtilities from "./tournamentDataCache.js";
const mockData = Object.fromEntries(cacheUtilities.ALL_TOURNAMENT_DATA.map(kind => [kind, { records: [], status: "not-loaded" }]));
const mockTournamentData = { useTournamentData: () => ({ cache: {}, data: mockData }) };

// Load the new pure presentation components without starting Vite/Firebase.
// The existing Final selection assertions still execute the actual Match Creator.
function presentationModule(name) {
  const source = readFileSync(new URL(`../components/${name}.jsx`, import.meta.url), "utf8");
  const code = transformSync(source, { loader: "jsx", jsx: "automatic", format: "cjs" }).code;
  const module = { exports: {} }, require = createRequire(import.meta.url);
  new Function("require", "module", "exports", code)(dependency =>
    dependency === "./UiIcon" ? presentationModule("UiIcon") : require(dependency), module, module.exports);
  return module.exports;
}

const sf1 = { id: "sf1", round: "SF", label: "SF1", teamAId: "a", teamBId: "b" };
const sf2 = { id: "sf2", round: "SF", label: "SF2", teamAId: "c", teamBId: "d" };
const final = { id: "immutable-final", round: "F", label: "F1", teamAId: "a", teamBId: "c" };
const winners = [{ matchId: "sf2", winnerTeamId: "d", round: "SF" }, { matchId: "sf1", winnerTeamId: "b", round: "SF" }];
const teams = ["a", "b", "c", "d"].map(id => ({ id, teamName: id }));
const bracket = [sf2, final, sf1];

// Mimic Firestore optimistic transactions: every read version must still match
// at commit, otherwise the entire callback runs again. Queries read committed
// server data, just as the Web SDK adapter does outside its point-read API.
function fixture() {
  const docs = new Map([["active", { tournamentId: "A" }], ["A/tournament", { firstRound: "SF", registrationIntegrityVersion:1 }], ["B/tournament", { firstRound: "SF", registrationIntegrityVersion:1 }]]);
  const versions = new Map(); let retries = 0;
  function seed(scope, matchList = [sf1, sf2], results = winners) {
    for (const m of matchList) docs.set(`${scope}/matches/${m.id}`, { ...m });
    docs.set(`${scope}/guard`,{revision:1,references:participantReferences(list(scope,"matches"))});
    for (const r of results) docs.set(`${scope}/results/${r.matchId || r.id}`, { ...r });
  }
  seed("A"); seed("B"); docs.set("A/proof",{version:1}); docs.set("B/proof",{version:1});
  function list(scope, kind) { return [...docs].filter(([path]) => path.startsWith(`${scope}/${kind}/`)).map(([path, value]) => ({ ...value, id: path.split("/").at(-1) })); }
  async function run(scope, id, operation = "create", input = { round: "F", label: "F2", gameFormat: 15 }) {
    const refs = { active: "active", tournament: `${scope}/tournament`, guard: `${scope}/guard`, integrity:`${scope}/proof`, live: `${scope}/live`, match: `${scope}/matches/${id}`, result: `${scope}/results/${id}` };
    for (let attempt = 0; attempt < 5; attempt++) {
      const reads = new Map(), writes = new Map();
      const transaction = {
        get: async ref => { const value = docs.get(ref); reads.set(ref, versions.get(ref) || 0); return { exists: () => value !== undefined, data: () => value }; },
        set: (ref, value) => writes.set(ref, value), update: (ref, value) => writes.set(ref, { ...docs.get(ref), ...value }), delete: ref => writes.set(ref, undefined),
      };
      await mutateTournamentMatch({ transaction, refs, activeTournamentId: scope, matchId: id, input, operation, timestamp: 1, readMatches: async () => list(scope, "matches"), readResults: async () => list(scope, "results"), readTeams: async () => teams });
      if ([...reads].some(([ref, version]) => version !== (versions.get(ref) || 0))) { retries++; continue; }
      for (const [ref, value] of writes) { if (value === undefined) docs.delete(ref); else docs.set(ref, value); versions.set(ref, (versions.get(ref) || 0) + 1); }
      return;
    }
    throw new Error("Retries exhausted");
  }
  return { docs, seed, list, run, get retries() { return retries; } };
}

test("6C labels are Final only, with PQF/QF/SF subdivisions retained", () => {
  assert.deepEqual(getMatchLabels("F"), ["Final"]); assert.deepEqual(getMatchLabels("Final"), ["Final"]);
  assert.deepEqual(getMatchLabels("SF"), ["SF1", "SF2"]); assert.equal(getMatchLabels("QF").length, 4); assert.equal(getMatchLabels("PREQF").at(-1), "PQF8");
});

test("6C actual Match Creator render hides match-number input for Final and renders it for numbered rounds", () => {
  const code = transformSync(readFileSync(new URL("../pages/MatchCreatorScreen.jsx", import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" }).code;
  const require = createRequire(import.meta.url);
  const render = firstRound => {
    const module = { exports: {} };
    const mockRequire = name => {
      if (name === "../utils/tournament") return { useActiveTournament: () => ({ id: "A", firstRound }), tournamentCollection: () => {} };
      if (name === "../utils/useUpdateGate") return { useNavigationRisk() {}, protectUpdateOperation: (_label, fn) => fn() };
      if (name === "../utils/utility") return utilities;
      if (name === "../utils/useTournamentData") return mockTournamentData;
      if (name === "../utils/tournamentDataCache") return cacheUtilities;
      if (name === "../firebase/tournamentMatchManagement" || name === "firebase/firestore") return {};
      if (name === "../components/ActiveTournamentBanner") return { default: () => null, __esModule: true };
      if (name === "../components/UiIcon" || name === "../components/RoundDisclosure") return presentationModule(name.split("/").at(-1));
      return require(name);
    };
    new Function("require", "module", "exports", code)(mockRequire, module, module.exports);
    return renderToStaticMarkup(createElement(module.exports.default));
  };
  const finalMarkup = render("F"), qfMarkup = render("QF");
  assert.match(finalMarkup, /Match: Final/); assert.doesNotMatch(finalMarkup, /aria-label="Match number"/); assert.match(qfMarkup, /aria-label="Match number"/); assert.match(qfMarkup, /QF4/);
});

test("6C create uses auto-assigned Final display and correct SF slots", async () => {
  const f = fixture(); await f.run("A", "random-id"); const saved = f.docs.get("A/matches/random-id");
  assert.equal(saved.label, "Final"); assert.equal(saved.round, "F"); assert.deepEqual([saved.teamAId, saved.teamBId], ["b", "d"]);
});
test("6C second Final creation rejected even with a different requested label", async () => { const f = fixture(); await f.run("A", "first"); await assert.rejects(f.run("A", "second"), /Final already exists/); });
test("6C concurrent transactions retry on the shared guard and only one succeeds", async () => {
  const f = fixture(); const outcomes = await Promise.allSettled([f.run("A", "first"), f.run("A", "second")]);
  assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1); assert.equal(outcomes.filter(x => x.status === "rejected").length, 1); assert.ok(f.retries >= 1); assert.equal(f.list("A", "matches").filter(m => m.round === "F").length, 1);
});
test("6C separate tournaments have independent Finals and delayed switched operations fail", async () => { const f = fixture(); await f.run("A", "same"); f.docs.set("active", { tournamentId: "B" }); await assert.rejects(f.run("A", "late"), /active tournament changed/); await f.run("B", "same"); assert.equal(f.docs.get("A/matches/same").label, "Final"); assert.equal(f.docs.get("B/matches/same").label, "Final"); });
test("6C SF2 finishing first cannot fill SF1 slot", () => { const result = getFinalParticipants(bracket, [winners[0]], teams); assert.equal(result.teamA, null); assert.equal(result.teamB.id, "d"); assert.equal(result.ready, false); });
test("6C both acknowledged SF winners fill their designated Final slots", () => { const [a] = getProgressionAssignments("SF", "F", winners, bracket, teams); assert.equal(a.teamA.id, "b"); assert.equal(a.teamB.id, "d"); });
test("6C prematch uses resolved teams while preserving the immutable legacy id and raw label", () => { const [m] = getSelectableMatches(bracket, winners, teams, "SF"); assert.equal(m.id, final.id); assert.equal(m.label, "F1"); assert.equal(getMatchDisplayLabel(m), "Final"); assert.deepEqual([m.teamAId, m.teamBId], ["b", "d"]); });
test("6C Final unavailable until both SF records and server acknowledgement exist", () => { assert.equal(getSelectableMatches(bracket, winners.slice(0, 1), teams, "SF").some(m => m.id === final.id), false); assert.deepEqual(getSelectableMatches(bracket, winners, teams, "SF", false), []); assert.deepEqual(getSelectableMatches([final, sf1], [winners[1]], teams, "SF"), []); });
test("6C result reversal and correction changes only effective Final participants", () => { assert.equal(getSelectableMatches(bracket, [], teams, "SF").some(m => m.id === final.id), false); const corrected = [winners[0], { ...winners[1], winnerTeamId: "a" }]; assert.equal(getSelectableMatches(bracket, corrected, teams, "SF")[0].teamAId, "a"); assert.equal(final.teamAId, "a"); });
test("6C bye winner retains the correct advancement slot", () => { const matches = [{ ...sf1, bye: true, teamBId: "" }, sf2, final]; assert.equal(getSelectableMatches(matches, [winners[0]], teams, "SF")[0].teamAId, "a"); });
test("6C legacy Final labels are display-only aliases, not identity aliases for F2", () => { for (const label of ["F1", "F2", "Final 1", "Final 2", "FINAL"]) assert.equal(getMatchDisplayLabel({ matchLabel: label }), "Final"); assert.equal(resultMatchesTournamentMatch({ matchLabel: "F2" }, final), false); assert.equal(resultMatchesTournamentMatch({ matchId: final.id, matchLabel: "F2" }, final), true); });
test("6C existing numbered legacy record blocks new Final", async () => { const f = fixture(); f.seed("A", [final], []); await assert.rejects(f.run("A", "new"), /Final already exists/); });
test("6C conflict blocks Final creation and selection without deleting anything", async () => { const f = fixture(); const other = { ...final, label: "F2", id: "other" }; f.seed("A", [final, other], []); assert.match(getFinalConflict(f.list("A", "matches")), /F1.*F2/); assert.deepEqual(getSelectableMatches([...bracket, other], winners, teams, "SF"), []); await assert.rejects(f.run("A", "new"), /Conflicting Final/); assert.equal(f.list("A", "matches").length, 4); });
test("6C editing keeps original Final identity and legacy label; eligible deletion permits recreation", async () => { const f = fixture(); f.seed("A", [final], []); await f.run("A", final.id, "update", { round: "F", gameFormat: 21 }); const saved = f.docs.get(`A/matches/${final.id}`); assert.equal(saved.label, "F1"); assert.equal(saved.gameFormat, 21); assert.equal(f.list("A", "matches").filter(m => m.round === "F").length, 1); await f.run("A", final.id, "delete"); await f.run("A", "new"); });
test("6C recorded result blocks edit, deletion and orphan Final recreation", async () => { const f = fixture(); f.seed("A", [final], [{ matchId: final.id, round: "F", matchLabel: "F1" }]); await assert.rejects(f.run("A", final.id, "delete"), /recorded result/); await assert.rejects(f.run("A", final.id, "update"), /recorded result/); f.docs.delete(`A/matches/${final.id}`); f.docs.set("A/guard",{revision:2,references:participantReferences(f.list("A","matches"))}); await assert.rejects(f.run("A", "new"), /permanent Final result/); });
test("6C cannot edit or delete Final currently loaded on live scoreboard", async () => { const f = fixture(); f.seed("A", [final], []); f.docs.set("A/live", { gameState: { prematch: { matchId: final.id } } }); await assert.rejects(f.run("A", final.id, "delete"), /currently loaded/); });
test("6C direct Final tournament remains supported; numbered rounds still validate duplicate labels", async () => { const f = fixture(); f.docs.set("A/tournament", { firstRound: "F", registrationIntegrityVersion:1 }); await f.run("A", "direct", "create", { round: "F", teamAId: "a", teamBId: "b" }); assert.equal(f.docs.get("A/matches/direct").teamAId, "a"); assert.deepEqual(getSelectableMatches([final], [], teams, "F"), [final]); await assert.rejects(f.run("A", "other-sf", "create", { round: "SF", label: "SF1", teamAId: "a", teamBId: "d" }), /label already exists/); });

function finalEngine() { const e = createScoringEngine(); e.loadPrematchData({ matchId: final.id, tournamentMatchId: final.id, matchLabel: final.label, round: "F", teamAId: "b", teamBId: "d", teamA: { name: "B", players: ["B1", "B2"] }, teamB: { name: "D", players: ["D1", "D2"] }, gameFormat: 15 }); return e; }
function point(e) { e.addPoint(e.getState().courtSides.left === "teamA" ? "left" : "right"); }
function finish(e) { e.startMatch(); for (let i = 0; i < 15; i++) point(e); e.clearLastSetResult(); e.startMatch(); for (let i = 0; i < 15; i++) point(e); }
test("6C scoring, initial states, permanent result and history preserve existing identity and earlier results", async () => {
  const e = finalEngine(); finish(e); const g = e.getState(); const payload = buildMatchResultPayload(g, 1); const id = getResultDocumentId(g); const db = new Map(winners.map(r => [r.matchId, r]));
  await writeHistoryResult({ transaction: { set: (key, value) => db.set(key, value) }, resultRef: id, payload, tournamentId: "A", resultDocumentId: id, deviceId: "p", expectedEpoch: 1, validateAuthority: async () => ({ authority: { epoch: 1 } }) });
  assert.equal(db.size, 3); assert.equal(id, final.id); const result = db.get(id); assert.equal(result.rallyCount, 30); assert.equal(result.gameInitialStates.length, 2); assert.equal(getHistoryRows(getResultHistoryGame(result)).rows.length, 32); assert.equal(getMatchDisplayLabel(result), "Final"); assert.equal(getActiveTournamentRound(bracket, [...db.values()]), null);
});
test("6C completed Final Undo and re-completion retain history and New Match clears selection", () => { const e = finalEngine(); finish(e); e.undo(); assert.equal(e.getState().matchFinished, false); point(e); assert.equal(e.getState().matchFinished, true); assert.equal(e.getState().rallyHistory.length, 30); assert.equal(e.getState().gameInitialStates.length, 2); e.startNewMatch(); assert.equal(e.getState().matchStatus, "idle"); assert.equal(audioScope(e.getState()), null); });
test("10L Final explicit ON without assignment and no repeated announcement on duplicate snapshot", () => {
  const e = finalEngine(), projector = { id: "j", mode: "projector" }, other = { id: "k", mode: "projector" }; const spoken = []; const controller = createAudioController({ play: text => spoken.push(text), cancel: () => {} });
  const observe = assignment => { const gameState = e.getState(); controller.observe({ data: { gameState, revision: gameState.revision, audioAssignment: assignment }, device: projector, tournamentId: "A", verified: true, online: true, initialized: true, enabled: true }); };
  e.startMatch(); observe(null); point(e); observe(null); assert.equal(spoken.length, 1); const a = nextAudioAssignment(null, { game: e.getState(), device: projector, tournamentId: "A" }); assert.equal(assignmentMatches({ assignment: a, device: other, tournamentId: "A", game: e.getState() }), false); observe(a); point(e); observe(a); observe(a); assert.equal(spoken.length, 2); const before = e.getState(); e.startNewMatch(); assert.equal(shouldRevokeAudio(a, before, e.getState()), true);
});
test("6C unchanged Final state cannot initiate repeated latest-state writes", async () => { const e = finalEngine(); finish(e); let writes = 0; const sync = createLatestStateSync({ write: async state => { writes++; return { acknowledgedRevision: state.revision }; } }); await sync.enqueue(e.getState()); await sync.enqueue(structuredClone(e.getState())); assert.equal(writes, 1); });


test("6C legacy semifinal winner names resolve consistently in the real transaction path", async () => {
  const f = fixture(); f.seed("A", [], [{ matchId: "sf1", round: "SF", winner: "b" }, { matchId: "sf2", round: "SF", winner: "d" }]);
  await f.run("A", "legacy-winners"); assert.equal(f.docs.get("A/matches/legacy-winners").teamAId, "b");
});
test("6C contradictory semifinal results and mismatched historical Final prevent selection", () => {
  assert.equal(getFinalParticipants(bracket, [...winners, { ...winners[1], winnerTeamId: "a" }], teams).ready, false);
  const contradictory = [...winners, { matchLabel: "F2", matchId: "another-final", round: "F" }];
  assert.match(getFinalConflict(bracket, contradictory), /Conflicting historical Final/);
  assert.deepEqual(getSelectableMatches(bracket, contradictory, teams, "SF"), []);
});
test("6C Match Creator actual round-change handler restores numbered options", () => {
  const code = transformSync(readFileSync(new URL("../pages/MatchCreatorScreen.jsx", import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" }).code;
  const require = createRequire(import.meta.url), module = { exports: {} };
  const state = []; let cursor = 0;
  const mockHooks = { useState(initial) { const i = cursor++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }]; }, useEffect() {}, useRef: value => ({ current: value }) };
  new Function("require", "module", "exports", code)(name => {
    if (name === "react") return mockHooks;
    if (name === "../utils/tournament") return { useActiveTournament: () => ({ id: "A", firstRound: "QF" }) };
    if (name === "../utils/useUpdateGate") return { useNavigationRisk() {}, protectUpdateOperation: (_label, fn) => fn() };
      if (name === "../utils/utility") return utilities;
    if (name === "../utils/useTournamentData") return mockTournamentData;
    if (name === "../utils/tournamentDataCache") return cacheUtilities;
    if (name === "../firebase/tournamentMatchManagement" || name === "firebase/firestore") return {};
    if (name === "../components/ActiveTournamentBanner") return { default: () => null, __esModule: true };
    if (name === "../components/UiIcon" || name === "../components/RoundDisclosure") return presentationModule(name.split("/").at(-1));
    return require(name);
  }, module, module.exports);
  const wrapper = module.exports.default();
  const render = () => { cursor = 0; return wrapper.type(wrapper.props); };
  const find = (tree, label) => {
    if (Array.isArray(tree)) return tree.map(child => find(child, label)).find(Boolean);
    if (!tree || typeof tree !== "object") return null;
    if (tree.props?.["aria-label"] === label) return tree;
    return find(tree.props?.children, label);
  };
  let tree = render(); assert.ok(find(tree, "Match number"));
  find(tree, "Round").props.onChange({ target: { value: "F" } }); tree = render(); assert.ok(!find(tree, "Match number"));
  find(tree, "Round").props.onChange({ target: { value: "SF" } }); tree = render(); assert.ok(find(tree, "Match number")); assert.equal(find(tree, "Match number").props.children[1].length, 2);
});

test("10I stale dropdown clients cannot schedule the same team into two different matches of a round", async () => {
  const f = fixture();
  f.docs.set("A/tournament", { firstRound: "QF", teamCount: 8, registrationIntegrityVersion: 1 });
  const first = { round: "QF", label: "QF1", teamAId: "a", teamBId: "b", gameFormat: 15 };
  const second = { round: "QF", label: "QF2", teamAId: "a", teamBId: "c", gameFormat: 15 };
  const outcomes = await Promise.allSettled([f.run("A", "QF1", "create", first), f.run("A", "QF2", "create", second)]);
  assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1);
  const rejected = outcomes.find(x => x.status === "rejected");
  assert.match(rejected.reason.message, /Team already used in this round/);
  assert.ok(f.retries >= 1);
  assert.equal(f.list("A", "matches").filter(m => m.round === "QF").length, 1);
  assert.equal(f.list("B", "matches").filter(m => m.round === "QF").length, 0);
});
