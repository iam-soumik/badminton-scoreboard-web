import test from "node:test";
import process from "node:process";
import { setImmediate } from "node:timers";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Message, * as messageHelpers from "./Message.js";
const { feedback, fieldAttributes } = messageHelpers;
import * as registration from "../utils/teamRegistration.js";
import * as accounts from "../utils/accountPolicy.js";
import * as utility from "../utils/utility.js";
import * as rolePolicy from "../utils/rolePolicy.js";
import * as cachePolicy from "../utils/tournamentDataCache.js";
import { createScoringEngine } from "../logic/scoringEngine.js";

const require = createRequire(import.meta.url);
const empty = () => null;
const noop = () => {};
const fail = () => { throw new Error("Unexpected I/O"); };
const bypass = { useNavigationRisk: noop, protectUpdateOperation: (_, run) => run() };
const tournament = { id: "t", name: "Outdoor tournament", teamCount: 8, firstRound: "QF", gameFormat: 15, _serverVerified: true };
const data = Object.fromEntries(["teams", "matches", "results"].map(key => [key, { records: [], status: "ready" }]));
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
const fixtures = {};
function load(relative, deps) {
  const source = readFileSync(new URL(relative, import.meta.url), "utf8");
  const { code } = transformSync(source, { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name in deps) return deps[name];
    if (name.endsWith(".css")) return {};
    if (name.endsWith("Message.js")) return { ...messageHelpers, default: Message, focusField: (form, field) => form?.elements?.namedItem(field)?.focus() , __esModule: true };
    assert.doesNotMatch(name, /firebase|useUpdateGate|useTournamentData/);
    return require(name);
  }, module, module.exports);
  return module.exports.default;
}
// Render actual JSX with controlled local state; invoke real event handlers.
// No Firebase requests, real timers, listeners or network access.
function harness(seeds = []) {
  const slots = [...seeds], refs = [];
  let cursor = 0, refCursor = 0;
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!Object.hasOwn(slots, i)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], next => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
    },
    useRef(initial) { const i = refCursor++; return refs[i] ||= { current: initial }; },
    useEffect: noop,
    useMemo: compute => compute(),
    useCallback: callback => callback,
  };
  return { slots, react, render(component, props = {}, inner = false) {
    cursor = refCursor = 0;
    const root = component(props);
    return inner ? root.type(root.props) : root;
  } };
}
function nodes(root, predicate) {
  if (Array.isArray(root)) return root.flatMap(item => nodes(item, predicate));
  if (!isValidElement(root)) return [];
  return [...(predicate(root) ? [root] : []), ...nodes(root.props.children, predicate)];
}
const node = (root, predicate) => { const found = nodes(root, predicate)[0]; assert.ok(found); return found; };
const html = root => renderToStaticMarkup(root);
const event = (name, value, valid = true) => ({ target: { name, value, validity: { valid } } });
const field = (root, name) => node(root, item => item.type === "input" && item.props.name === name);
function submit(root, focus = noop) {
  return node(root, item => item.type === "form").props.onSubmit({ preventDefault: noop, currentTarget: { elements: { namedItem: name => ({ focus: () => focus(name) }) } } });
}
const messageFor = (markup, id) => {
  assert.match(markup, new RegExp('aria-invalid="true" aria-describedby="' + id + '"[^>]*>.*?id="' + id + '" role="alert" class="ui-message ui-message--error'));
  assert.equal((markup.match(new RegExp('id="' + id + '"', "g")) || []).length, 1);
};

test("one shared message component exposes explicit semantic severity, announcement and accessible field association", () => {
  for (const severity of ["error", "warning", "success", "info"]) {
    const markup = html(createElement(Message, { severity }, "A useful message"));
    assert.match(markup, new RegExp('role="' + (severity === "error" ? "alert" : "status") + '"'));
    assert.match(markup, new RegExp("ui-message--" + severity));
    assert.match(markup, /aria-hidden="true"/);
    assert.match(markup, /ui-message-sr/);
  }
  assert.deepEqual(fieldAttributes("err", false), {});
  assert.deepEqual(fieldAttributes("err", true), { "aria-invalid": true, "aria-describedby": "err" });
  assert.equal(html(createElement(Message, null)), "");
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /input\[aria-invalid="true"\].*border-color: var\(--message-error\)/);
});

test("login native invalid input is reported beneath its field, focused, retained until valid; Firebase errors and reset success differ", async () => {
  const h = harness();
  const login = load("../pages/LoginScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../firebase/auth": { auth: {} },
    "firebase/auth": { signInWithEmailAndPassword: async () => { throw { code: "auth/invalid-credential" }; }, sendPasswordResetEmail: async () => {} },
    "../firebase/accountRegistration": { registerAccount: fail },
  });
  let root = h.render(login), focused = false;
  const bad = { name: "email", validationMessage: "Enter a valid email address.", focus: () => { focused = true; } };
  node(root, item => item.type === "form").props.onInvalid({ preventDefault: noop, target: bad, currentTarget: { querySelector: () => bad } });
  assert.ok(focused);
  root = h.render(login);
  messageFor(html(root), "login-error-email");
  fixtures.login = html(root);
  field(root, "email").props.onChange(event("email", "bad", false));
  root = h.render(login);
  messageFor(html(root), "login-error-email");
  field(root, "email").props.onChange(event("email", "court@example.test"));
  root = h.render(login);
  assert.doesNotMatch(html(root), /login-error-email/);
  field(root, "password").props.onChange(event("password", "wrong-password"));
  await submit(h.render(login));
  root = h.render(login);
  assert.match(html(root), /Sign In<\/button>.*role="alert".*Sign-in failed/);
  assert.equal(field(root, "email").props.value, "court@example.test");
  node(root, item => item.type === "button" && item.props.children === "Forgot Password").props.onClick();
  await submit(h.render(login));
  assert.match(html(h.render(login)), /Send reset instructions<\/button>.*ui-message--success.*Firebase will send password reset instructions/);
});

test("registration password mismatch links the confirmation field and clears after correction without changing existing validator", async () => {
  const h = harness(["register", "court@example.test", "Court Referee", "secret123", "mismatch"]);
  const login = load("../pages/LoginScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../firebase/auth": { auth: {} },
    "firebase/auth": { signInWithEmailAndPassword: fail, sendPasswordResetEmail: fail },
    "../firebase/accountRegistration": { registerAccount: async (_, values) => { const error = accounts.validateRegistration(values); if (error) throw new Error(error); } },
  });
  let focused;
  await submit(h.render(login), field => { focused = field; });
  let root = h.render(login);
  assert.equal(focused, "confirmation");
  messageFor(html(root), "login-error-confirmation");
  field(root, "confirmation").props.onChange(event("confirmation", "secret123"));
  root = h.render(login);
  assert.doesNotMatch(html(root), /Passwords do not match/);
  assert.equal(field(root, "name").props.value, "Court Referee");
});

test("tournament validation and switch failure are scoped to the field or clicked tournament card, not the creation heading", async () => {
  const h = harness([[tournament, { ...tournament, id: "other", name: "Indoor tournament" }]]);
  const component = load("../pages/TournamentManagementScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass,
    "../utils/tournament": { useActiveTournament: () => tournament, listTournaments: fail, createTournament: fail, updateTournament: fail,
      setActiveTournament: async () => { throw new Error("Resolve pending recovery before switching."); } },
    "../utils/durableRecovery": { inspectRecoveryForUpdate: fail, listRecoveryRecords: fail, unresolved: fail },
  });
  const props = { permissions: { admin: true }, recoveryScope: {}, tabGranted: true };
  let root = h.render(component, props), focused;
  await submit(root, name => { focused = name; });
  root = h.render(component, props);
  assert.equal(focused, "name");
  messageFor(html(root), "tournament-name-error");
  field(root, "name").props.onChange(event("name", "New tournament"));
  root = h.render(component, props);
  assert.doesNotMatch(html(root), /Tournament name is required/);
  await node(root, item => item.type === "button" && item.props.children === "Make Active").props.onClick();
  root = h.render(component, props);
  const markup = html(root);
  assert.match(markup, /Indoor tournament.*Make Active<\/button>.*role="alert".*Resolve pending recovery before switching/);
  assert.doesNotMatch(markup.split("Created Tournaments")[0], /Resolve pending recovery/);
  fixtures.tournament = markup;
});

test("team form links existing validation to player fields, focuses first invalid and preserves the other input", async t => {
  Object.defineProperty(globalThis.navigator, "onLine", { value: true, configurable: true });
  t.after(() => { delete globalThis.navigator.onLine; });
  const h = harness([{ teamName: "Pair", player1: "", player2: "Rival", ageGroup: "Open", address: "Club" }]);
  const component = load("../pages/TeamRegistrationScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../firebase/firebase": { db: {} }, "../firebase/teamRegistration.js": { saveRegisteredTeam: fail },
    "../utils/tournament": { useActiveTournament: () => tournament, useActiveTournamentError: () => null },
    "../utils/useTournamentData": { useTournamentData: () => ({ data, cache: { read: () => data, refresh: fail } }) },
    "../utils/tournamentDataCache": cachePolicy, "../utils/rolePolicy": rolePolicy, "../utils/teamRegistration.js": registration,
    "../components/ActiveTournamentBanner": empty, "../components/GuideHelp.js": empty,
  });
  const props = { permissions: rolePolicy.permissionsFor(["admin", "referee"]) };
  let root = h.render(component, props, true), focused;
  await submit(root, name => { focused = name; });
  root = h.render(component, props, true);
  assert.equal(focused, "player1");
  messageFor(html(root), "team-error-player1");
  fixtures.team = html(root);
  field(root, "player1").props.onChange(event("player1", "   "));
  root = h.render(component, props, true);
  messageFor(html(root), "team-error-player1");
  field(root, "player1").props.onChange(event("player1", "Player One"));
  root = h.render(component, props, true);
  assert.doesNotMatch(html(root), /Enter both player names/);
  assert.equal(field(root, "player2").props.value, "Rival");
  assert.equal(field(root, "address").props.value, "Club");
});

test("match setup is pristine initially, shows only touched errors and keeps save disabled", () => {
  const h = harness();
  const matchData = { ...data, teams: { records: [{ id: "a", teamName: "Team A" }, { id: "b", teamName: "Team B" }], status: "ready" } };
  const component = load("../pages/MatchCreatorScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../utils/tournament": { useActiveTournament: () => tournament },
    "../utils/useTournamentData": { useTournamentData: () => ({ data: matchData, cache: { refresh: fail } }) },
    "../utils/tournamentDataCache": cachePolicy, "../utils/utility": utility,
    "../firebase/tournamentMatchManagement": { saveTournamentMatch: fail },
    "../components/ActiveTournamentBanner": empty, "../components/UiIcon": empty, "../components/RoundDisclosure": empty,
  });
  let root = h.render(component, { canDelete: false }, true);
  const initial = html(root);
  assert.doesNotMatch(initial, /aria-invalid|Select a match number\.|Select Team A\./);
  assert.match(initial, /<button[^>]*disabled[^>]*>Add Match<\/button>/);
  select(root, "Match number").props.onBlur();
  root = h.render(component, { canDelete: false }, true);
  messageFor(html(root), "match-label-error");
  assert.doesNotMatch(html(root), /match-error-teamAId/);
  select(root, "Select Team A").props.onBlur();
  root = h.render(component, { canDelete: false }, true);
  const markup = html(root);
  messageFor(markup, "match-error-teamAId");
  fixtures.match = markup;
});

test("device and legacy cleanup feedback stays next to the relevant controls", () => {
  const device = { id: "d1", mode: "standby", systemName: "Android · Chrome · Mobile" };
  const card = load("./AdminDeviceCard.jsx", { "./UiIcon": empty, "./DeviceAccountIdentity": empty });
  const mark = html(createElement(card, { device, ready: true, recentHeartbeat: false, tournamentId: "t", onDelete: noop, deleteBlock: "Recovery safety is unverified.", message: feedback("Server rejected this device operation.") }));
  assert.match(mark, /<article.*Delete Device<\/button>.*ui-message--error.*Recovery safety is unverified.*Server rejected this device operation.*<\/article>/);
  assert.match(mark, /class="action-delete" disabled/);
  fixtures.device = '<main class="admin-dashboard"><div class="admin-device-grid">' + mark + '</div></main>';
  const audio = load("./LegacyAudioCleanup.jsx", {});
  const state = { verified: true, assignment:{deviceId:device.id}, canDisable: false, controlsReasons: [] };
  const audioMark = html(createElement(audio, { state, onClear: noop, message: feedback("Audio assignment failed.", "error", device.id) }));
  assert.match(audioMark, /disabled[^>]*>Clear legacy audio assignment<\/button>.*ui-message--error.*Audio assignment failed/);
  fixtures.audio = '<main class="admin-dashboard">' + audioMark + '</main>';
});

// Opt-in local geometry fixture: the real JSX outputs above plus a stress
// message, rendered using the application's actual CSS at exact iframe widths.
test("responsive feedback markup uses actual shared styles and can export a local geometry fixture", () => {
  const output = process.env.PHASE10I_LAYOUT_OUTPUT;
  if (!output) return;
  const styles = css + readFileSync(new URL("../pages/AccountScreens.css", import.meta.url), "utf8") + readFileSync(new URL("../pages/AdminPanel.css", import.meta.url), "utf8");
  const stress = html(createElement(Message, null, "Server confirmation unavailable. " + "long-unbroken-error-value".repeat(12)));
  const source = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + styles + '</style>';
  const input = JSON.stringify({ ...fixtures, stress: '<main class="tournament-screen"><div class="tournament-card">' + stress + '</div></main>' }).replaceAll("<", "\\u003c");
  writeFileSync(output, '<!doctype html><meta charset="utf-8"><pre id="result">WAIT</pre><script>const cases=' + input + '; const source=' + JSON.stringify(source).replaceAll("<", "\\u003c") + '; const runs=[]; for(const width of [320,360,390,412,1280]) for(const [name,markup] of Object.entries(cases)){const frame=document.createElement("iframe");frame.style.cssText="width:"+width+"px;height:850px;border:0;display:block"; document.body.append(frame); runs.push(new Promise(resolve=>{frame.onload=()=>{const d=frame.contentDocument; const msgs=[...d.querySelectorAll(".ui-message")]; const root=d.documentElement; const viewport=root.clientWidth;const clipping=msgs.filter(el=>{const r=el.getBoundingClientRect();const body=el.querySelector(".ui-message-body");return r.left < -1 || r.right > width+1 || body.scrollWidth > body.clientWidth+1;}).length;resolve({name,width,viewport,scrollWidth:root.scrollWidth,messages:msgs.length,clipping,red:msgs.filter(el=>el.classList.contains("ui-message--error")).every(el=>frame.contentWindow.getComputedStyle(el).color==="rgb(255, 157, 167)")});};frame.srcdoc=source+"<div id=root>"+markup+"</div>";}));} Promise.all(runs).then(results=>document.querySelector("#result").textContent=JSON.stringify(results));</script>');
});



function dropdownHarness({ tournament: config = tournament, roster, matches = [], results = [], form, cache, save = fail }) {
  const h = harness(form ? [form] : []);
  const snapshot = { teams: { records: roster, status: "ready" }, matches: { records: matches, status: "ready" }, results: { records: results, status: "ready" } };
  const localCache = cache || { read: () => snapshot, refresh: fail, expect: fail };
  let currentTournament = config;
  const component = load("../pages/MatchCreatorScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../utils/tournament": { useActiveTournament: () => currentTournament },
    "../utils/useTournamentData": { useTournamentData: id => ({ data: localCache.read(id), cache: localCache }) },
    "../utils/tournamentDataCache": cachePolicy, "../utils/utility": utility,
    "../firebase/tournamentMatchManagement": { saveTournamentMatch: save },
    "../components/ActiveTournamentBanner": empty, "../components/UiIcon": empty, "../components/RoundDisclosure": empty,
  });
  return { h, render: () => h.render(component, { canDelete: true }, true), changeTournament: t => { currentTournament = t; }, snapshot };
}
const rosterFor = count => Array.from({ length: count }, (_, i) => ({ id: "t" + (i + 1), teamName: i < 2 ? "Same team name" : "Team " + (i + 1) }));
const matchFor = (id, round, a, b, extra = {}) => ({ id, label: id, round, teamAId: a, teamBId: b, gameFormat: 15, ...extra });
const select = (root, label) => node(root, n => n.type === "select" && n.props["aria-label"] === label);
const optionIds = (root, label) => nodes(select(root, label), n => n.type === "option").map(n => n.props.value).filter(Boolean);
const hasDisabledSave = root => node(root, n => n.type === "button" && n.props.className === "save-btn").props.disabled;

for (const size of [2, 4, 8, 16, 32]) {
  test("Match Creator excludes occupied IDs for " + size + "-team configuration and explains exhaustion", () => {
    const round = utility.getStartingRound(size);
    const config = { ...tournament, teamCount: size, firstRound: round };
    const roster = rosterFor(size);
    const used = matchFor(utility.getMatchLabels(round)[0], round, "t1", "t2");
    const h = dropdownHarness({ tournament: config, roster, matches: [used] });
    const root = h.render();
    const expected = new Set(roster.slice(2).map(t => t.id));
    for (const label of ["Select Team A", "Select Team B"]) assert.deepEqual(new Set(optionIds(root, label)), expected);
    assert.equal(hasDisabledSave(root), true);
    if (size === 2) assert.match(html(root), /No eligible teams remain/);
  });
}

test("same display name remains selectable by distinct ID, A/B are mutually exclusive, and editing keeps own teams", () => {
  const roster = rosterFor(8), matches = [matchFor("QF1", "QF", "t3", "t4"), matchFor("QF2", "QF", "t5", "t6"), matchFor("SF1", "SF", "t1", "t8")];
  const h = dropdownHarness({ roster, matches });
  let root = h.render();
  assert.ok(optionIds(root, "Select Team A").includes("t1"));
  assert.ok(optionIds(root, "Select Team A").includes("t2"));
  select(root, "Select Team A").props.onChange(event("", "t1"));
  root = h.render();
  assert.ok(!optionIds(root, "Select Team B").includes("t1"));
  assert.ok(optionIds(root, "Select Team B").includes("t2"));
  select(root, "Select Team B").props.onChange(event("", "t2"));
  root = h.render();
  assert.ok(!optionIds(root, "Select Team A").includes("t2"));
  assert.ok(optionIds(root, "Select Team A").includes("t1"));
  const firstCard = node(root, n => n.props.className === "match-card" && html(n).includes("QF1"));
  node(firstCard, n => n.type === "button" && n.props.children === "Edit").props.onClick();
  root = h.render();
  assert.equal(select(root, "Select Team A").props.value, "t3");
  assert.equal(select(root, "Select Team B").props.value, "t4");
  assert.ok(optionIds(root, "Select Team A").includes("t3"));
  assert.ok(!optionIds(root, "Select Team A").includes("t4"));
  assert.ok(!optionIds(root, "Select Team B").includes("t5"));
  assert.ok(!optionIds(root, "Select Team B").includes("t6"));
  assert.equal(hasDisabledSave(root), false);
});

test("winner progression, recorded bye and automatic Final retain their existing eligible candidates", () => {
  const roster = rosterFor(8);
  const matches = [
    matchFor("QF1", "QF", "t1", "t2"), matchFor("QF2", "QF", "t3", "t4"),
    matchFor("QF3", "QF", "t5", "t6"), matchFor("QF4", "QF", "t7", null, { bye: true, winnerTeamId: "t7" }),
    matchFor("SF1", "SF", "t1", "t3"),
  ];
  const results = [{ matchId: "QF1", round: "QF", winnerTeamId: "t1" }, { matchId: "QF2", round: "QF", winnerTeamId: "t3" }, { matchId: "QF3", round: "QF", winnerTeamId: "t5" }];
  const h = dropdownHarness({ roster, matches, results, form: { round: "SF", label: "SF2", teamAId: "", teamBId: "", editingId: null } });
  let root = h.render();
  assert.deepEqual(new Set(optionIds(root, "Select Team A")), new Set(["t5", "t7"]));
  // Round-one participants and completed records cannot be re-used in round one.
  select(root, "Round").props.onChange(event("", "QF"));
  root = h.render();
  assert.deepEqual(optionIds(root, "Select Team A"), ["t8"]);
  const completed = nodes(root, n => n.props.className === "match-card").find(n => html(n).includes("QF1"));
  assert.equal(node(completed, n => n.type === "button" && n.props.children === "Edit").props.disabled, true);
  assert.equal(node(completed, n => n.type === "button" && n.props.children === "Delete").props.disabled, true);
  matches.push(matchFor("SF2", "SF", "t5", "t7"));
  results.push({ matchId: "SF1", round: "SF", winnerTeamId: "t3" }, { matchId: "SF2", round: "SF", winnerTeamId: "t7" });
  select(root, "Round").props.onChange(event("", "F"));
  root = h.render();
  assert.deepEqual(optionIds(root, "SF1 winner"), ["t3"]);
  assert.deepEqual(optionIds(root, "SF2 winner"), ["t7"]);
  assert.equal(select(root, "SF1 winner").props.disabled, true);
  assert.equal(hasDisabledSave(root), false);
});

test("confirmed cache delete/edit restores options, stale snapshots cannot enable a save, and tournament scopes stay isolated", async () => {
  const callbacks = new Map();
  let listenerStarts = 0;
  const cache = cachePolicy.createTournamentDataCache({ listen(id, kind, publish) { listenerStarts++; callbacks.set(id + "/" + kind, publish); return noop; } });
  const publish = (id, kind, records) => callbacks.get(id + "/" + kind)({ records, verified: true });
  const closeA = cache.acquire("t"), closeB = cache.acquire("other");
  const roster = rosterFor(8);
  const m = matchFor("QF1", "QF", "t1", "t2");
  for (const id of ["t", "other"]) {
    publish(id, "teams", roster); publish(id, "matches", id === "t" ? [m] : []); publish(id, "results", []);
  }
  const h = dropdownHarness({ roster, cache });
  let root = h.render();
  assert.ok(!optionIds(root, "Select Team A").includes("t1"));
  cache.expect("t", "matches", m.id, null);
  root = h.render();
  assert.ok(!optionIds(root, "Select Team A").includes("t1"));
  assert.equal(hasDisabledSave(root), true);
  publish("t", "matches", []);
  root = h.render();
  assert.ok(optionIds(root, "Select Team A").includes("t1"));
  publish("t", "matches", [m]);
  const changed = { ...m, teamAId: "t3", teamBId: "t4" };
  cache.expect("t", "matches", m.id, changed);
  assert.equal(hasDisabledSave(h.render()), true);
  publish("t", "matches", [changed]);
  root = h.render();
  assert.ok(optionIds(root, "Select Team A").includes("t1"));
  assert.ok(!optionIds(root, "Select Team A").includes("t3"));
  select(root, "Match number").props.onChange(event("", "QF2"));
  root = h.render();
  select(root, "Select Team A").props.onChange(event("", "t1"));
  root = h.render();
  select(root, "Select Team B").props.onChange(event("", "t2"));
  root = h.render();
  assert.equal(hasDisabledSave(root), false);
  // Competing match arrives while this draft is open.
  publish("t", "matches", [changed, matchFor("QF3", "QF", "t1", "t5")]);
  root = h.render();
  assert.equal(select(root, "Select Team A").props.value, "");
  assert.ok(!optionIds(root, "Select Team A").includes("t1"));
  assert.match(html(root), /Team already used in this round. Select another team./);
  assert.equal(hasDisabledSave(root), true);
  const other = dropdownHarness({ tournament: { ...tournament, id: "other" }, roster, cache });
  assert.ok(optionIds(other.render(), "Select Team A").includes("t1"));
  assert.equal(listenerStarts, 6);
  closeA(); closeB();
});

test("Match Creator delete and participant edit acknowledge through the existing cache expectation path", async t => {
  const callbacks = new Map();
  let listenerStarts = 0;
  const cache = cachePolicy.createTournamentDataCache({ listen(id, kind, publish) { listenerStarts++; callbacks.set(id + "/" + kind, publish); return noop; } });
  const publish = (kind, records) => callbacks.get("t/" + kind)({ records, verified: true });
  const close = cache.acquire("t");
  t.after(close);
  const oldWindow = globalThis.window;
  globalThis.window = { confirm: () => true };
  t.after(() => { if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow; });
  const original = matchFor("QF1", "QF", "t1", "t2");
  publish("teams", rosterFor(8)); publish("matches", [original]); publish("results", []);
  const operations = [];
  const h = dropdownHarness({ roster: rosterFor(8), cache, save: async (id, request) => {
    operations.push({ id, ...request });
    return { id: request.matchId, expected: request.operation === "delete" ? null : { ...request.input } };
  } });
  let root = h.render();
  node(root, n => n.type === "button" && n.props.children === "Edit").props.onClick();
  root = h.render();
  select(root, "Select Team A").props.onChange(event("", "t3"));
  root = h.render();
  await node(root, n => n.type === "button" && n.props.className === "save-btn").props.onClick();
  assert.equal(operations[0].operation, "update");
  assert.equal(operations[0].input.teamAId, "t3");
  assert.equal(cache.read("t").matches.status, "stale");
  publish("matches", [{ ...original, teamAId: "t3" }]);
  root = h.render();
  assert.ok(optionIds(root, "Select Team A").includes("t1"));
  assert.ok(!optionIds(root, "Select Team A").includes("t3"));
  node(root, n => n.type === "button" && n.props.children === "Delete").props.onClick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(operations[1].operation, "delete");
  assert.equal(cache.read("t").matches.status, "stale");
  publish("matches", []);
  root = h.render();
  assert.ok(optionIds(root, "Select Team A").includes("t2"));
  assert.ok(optionIds(root, "Select Team A").includes("t3"));
  assert.equal(listenerStarts, 3);
});

// Phase 10I lifecycle correction: keep existing policy tests and exercise the real handlers.
test("validation lifecycle separates dirty from touched, submitted and reset", () => {
  const { pristineValidation, validationEvent, visibleFieldError, waitingDataSeverity } = messageHelpers;
  let state = pristineValidation();
  assert.equal(visibleFieldError(state, "a", "Required"), "");
  state = validationEvent(state, "change", "a");
  assert.equal(state.dirty.a, true);
  assert.equal(visibleFieldError(state, "a", "Required"), "");
  state = validationEvent(state, "blur", "a");
  assert.equal(visibleFieldError(state, "a", "Required"), "Required");
  assert.equal(visibleFieldError(state, "a", ""), "");
  assert.equal(visibleFieldError(state, "b", "Required"), "");
  state = validationEvent(state, "submit");
  assert.equal(visibleFieldError(state, "b", "Required"), "Required");
  assert.deepEqual(validationEvent(state, "reset"), pristineValidation());
  assert.equal(waitingDataSeverity([{status:"stale",error:"Waiting for acknowledged changes to appear."}]), "info");
  assert.equal(waitingDataSeverity([{status:"stale",error:"Waiting for server-confirmed data."}]), "error");
  assert.equal(waitingDataSeverity([{status:"loading"}], false), "error");
});

test("Match Creator invalid attempted submission never writes; correction and success reset field feedback, full round is information", async () => {
  const callbacks = new Map();
  const cache = cachePolicy.createTournamentDataCache({ listen(id, kind, publish) { callbacks.set(kind, publish); return noop; } });
  const close = cache.acquire("t");
  try {
    const publish = (kind, records) => callbacks.get(kind)({ records, verified: true });
    const config = { ...tournament, teamCount: 4, firstRound: "SF" };
    const roster = rosterFor(4), first = matchFor("SF1", "SF", "t1", "t2");
    publish("teams", roster); publish("matches", [first]); publish("results", []);
    let calls = 0;
    const h = dropdownHarness({ tournament: config, roster, cache, save: async (_, request) => { calls++; return { id: "SF2", expected: request.input }; } });
    let root = h.render();
    assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
    assert.equal(hasDisabledSave(root), true);
    await node(root, n => n.props.className === "save-btn").props.onClick(); // even synthetic invalid activation cannot write
    root = h.render();
    messageFor(html(root), "match-label-error"); messageFor(html(root), "match-error-teamAId"); messageFor(html(root), "match-error-teamBId");
    assert.equal(calls, 0);
    for (const [label, value] of [["Match number", "SF2"], ["Select Team A", "t3"], ["Select Team B", "t4"]]) { select(root, label).props.onChange(event("", value)); root = h.render(); }
    assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
    assert.equal(hasDisabledSave(root), false);
    await node(root, n => n.props.className === "save-btn").props.onClick();
    root = h.render();
    assert.match(html(root), /ui-message--success.*Match saved successfully/);
    assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
    assert.equal(hasDisabledSave(root), true); // acknowledgement must reach the cache
    publish("matches", [first, matchFor("SF2", "SF", "t3", "t4")]);
    root = h.render();
    assert.match(html(root), /ui-message--info.*All match slots in this round have already been created/);
    assert.match(html(root), /ui-message--info.*No eligible teams remain/);
    assert.match(html(root), /ui-message--success.*Match saved successfully/);
    assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
    assert.equal(calls, 1);
    node(root, n => n.props.children === "Edit").props.onClick();
    root = h.render();
    assert.doesNotMatch(html(root), /aria-invalid/);
    select(root, "Select Team B").props.onChange(event("", "")); root = h.render();
    select(root, "Select Team B").props.onBlur(); root = h.render();
    messageFor(html(root), "match-error-teamBId");
    node(root, n => n.props.children === "Cancel").props.onClick();
    root = h.render(); assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
    select(root, "Round").props.onChange(event("", "F")); root = h.render();
    assert.match(html(root), /ui-message--info.*Confirm both Semi Final winners/);
    assert.doesNotMatch(html(root), /aria-invalid|role="alert"/);
  } finally { close(); }
});

test("automatic Final already configured is information, not an invalid untouched winner field", () => {
  const roster = rosterFor(4), config = {...tournament,teamCount:4,firstRound:"SF"};
  const matches = [matchFor("SF1", "SF", "t1", "t2"), matchFor("SF2", "SF", "t3", "t4"), matchFor("Final", "F", "t1", "t3")];
  const results = [{matchId:"SF1",round:"SF",winnerTeamId:"t1"},{matchId:"SF2",round:"SF",winnerTeamId:"t3"}];
  const h = dropdownHarness({roster,matches,results,tournament:config,form:{round:"F",label:"",teamAId:"",teamBId:"",editingId:null}});
  const markup = html(h.render());
  assert.match(markup,/ui-message--info.*A Final already exists/);
  assert.doesNotMatch(markup,/aria-invalid|Team already used in this round/);
  assert.equal(hasDisabledSave(h.render()),true);
});

test("login, register and forgot-password fields start pristine, blur reveals only the invalid field, mode changes reset", async () => {
  const h = harness(), authCalls = [];
  const login = load("../pages/LoginScreen.jsx", { react:h.react, "../utils/useUpdateGate":bypass, "../firebase/auth":{auth:{}}, "firebase/auth":{signInWithEmailAndPassword:fail,sendPasswordResetEmail:async (_,email)=>authCalls.push(email)}, "../firebase/accountRegistration":{registerAccount:fail} });
  let root = h.render(login);
  assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"email").props.onBlur({target:{validity:{valid:false},validationMessage:"Enter an email address."}});
  root=h.render(login); messageFor(html(root),"login-error-email");
  assert.doesNotMatch(html(root),/login-error-password/);
  node(root,n=>n.props.children==="Register").props.onClick(); root=h.render(login);
  assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"password").props.onChange(event("password","short")); root=h.render(login);
  assert.doesNotMatch(html(root),/aria-invalid/);
  field(root,"password").props.onBlur(event("password","short")); root=h.render(login);
  messageFor(html(root),"login-error-password"); assert.doesNotMatch(html(root),/login-error-name/);
  field(root,"password").props.onChange(event("password","long-enough")); root=h.render(login); assert.doesNotMatch(html(root),/login-error-password/);
  node(root,n=>n.props.children==="Back to Login").props.onClick(); root=h.render(login);
  node(root,n=>n.props.children==="Forgot Password").props.onClick(); root=h.render(login); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"email").props.onChange(event("email","court@example.test")); await submit(h.render(login)); root=h.render(login);
  assert.match(html(root),/ui-message--success.*Firebase will send password reset instructions/); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  assert.deepEqual(authCalls,["court@example.test"]);
});

test("tournament creation and edit validation resets after success and cancellation; authorization stays visible", async () => {
  const h=harness([[tournament]]); let saves=0;
  const component=load("../pages/TournamentManagementScreen.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"../utils/tournament":{useActiveTournament:()=>tournament,listTournaments:async()=>[tournament],createTournament:async()=>{saves++;},updateTournament:fail,setActiveTournament:fail},"../utils/durableRecovery":{inspectRecoveryForUpdate:fail,listRecoveryRecords:fail,unresolved:fail}});
  const props={permissions:{admin:true},tabGranted:true,recoveryScope:{}};
  let root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"name").props.onBlur(); root=h.render(component,props); messageFor(html(root),"tournament-name-error");
  field(root,"name").props.onChange(event("name","New event")); await submit(h.render(component,props)); root=h.render(component,props);
  assert.equal(saves,1); assert.match(html(root),/ui-message--success.*Tournament saved/); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  node(root,n=>n.props.children==="Edit").props.onClick(); root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid/);
  field(root,"name").props.onChange(event("name","")); root=h.render(component,props); field(root,"name").props.onBlur(); root=h.render(component,props); messageFor(html(root),"tournament-name-error");
  node(root,n=>n.props.children==="Cancel").props.onClick(); root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  assert.match(html(h.render(component,{...props,permissions:{admin:false}})),/ui-message--error.*Approved Admin authorization required/);
});

test("Tournament Setup name validation follows blur, valid correction and acknowledged save", async()=>{
  const h=harness(); let calls=0;
  const component=load("../pages/TournamentSetupScreen.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"../utils/tournament":{useActiveTournament:()=>tournament,updateTournament:async()=>{calls++;}},"../utils/durableRecovery":{listRecoveryRecords:fail,unresolved:fail}});
  let root=h.render(component,{},true); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"name").props.onChange(event("name","")); root=h.render(component,{},true); assert.doesNotMatch(html(root),/aria-invalid/);
  field(root,"name").props.onBlur(); root=h.render(component,{},true); messageFor(html(root),"setup-name-error");
  await submit(root); assert.equal(calls,0);
  field(root,"name").props.onChange(event("name","Revised")); await submit(h.render(component,{},true)); root=h.render(component,{},true);
  assert.equal(calls,1); assert.match(html(root),/ui-message--success.*Tournament configuration saved/); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
});

test("player and team registration validates independently on blur and resets after acknowledgement or edit cancel", async t=>{
  Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true}); t.after(()=>{delete globalThis.navigator.onLine;});
  const h=harness(), team={id:"old",teamName:"Old",players:["One","Two"],ageGroup:"Open",address:""};
  const snapshot={...data,teams:{records:[team],status:"ready"}}; let calls=0;
  const component=load("../pages/TeamRegistrationScreen.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"../firebase/firebase":{db:{}},"../firebase/teamRegistration.js":{saveRegisteredTeam:async()=>{calls++;return {id:"new",expected:{}};}},"../utils/tournament":{useActiveTournament:()=>tournament,useActiveTournamentError:()=>null},"../utils/useTournamentData":{useTournamentData:()=>({data:snapshot,cache:{read:()=>snapshot,expect:noop,refresh:fail}})},"../utils/tournamentDataCache":cachePolicy,"../utils/rolePolicy":rolePolicy,"../utils/teamRegistration.js":registration,"../components/ActiveTournamentBanner":empty,"../components/GuideHelp.js":empty});
  const props={permissions:rolePolicy.permissionsFor(["admin"])}; let root=h.render(component,props,true);
  assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  field(root,"player2").props.onBlur(); root=h.render(component,props,true); messageFor(html(root),"team-error-player2"); assert.doesNotMatch(html(root),/team-error-player1/);
  field(root,"player2").props.onChange(event("player2","Four")); root=h.render(component,props,true); assert.doesNotMatch(html(root),/aria-invalid/);
  await submit(root); root=h.render(component,props,true); messageFor(html(root),"team-error-player1"); assert.equal(calls,0);
  field(root,"player1").props.onChange(event("player1","Three")); await submit(h.render(component,props,true)); root=h.render(component,props,true);
  assert.equal(calls,1); assert.match(html(root),/ui-message--success.*Players registered successfully/); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  node(root,n=>n.props.children==="Edit").props.onClick(); root=h.render(component,props,true); assert.doesNotMatch(html(root),/aria-invalid/);
  field(root,"player1").props.onChange(event("player1","")); root=h.render(component,props,true); field(root,"player1").props.onBlur(); root=h.render(component,props,true); messageFor(html(root),"team-error-player1");
  node(root,n=>n.props.children==="Cancel").props.onClick(); root=h.render(component,props,true); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  snapshot.teams.records=rosterFor(8); root=h.render(component,props,true); assert.match(html(root),/ui-message--info.*Tournament capacity reached/);
});

test("pending account request name is pristine, invalid blur is inline, correction and submit reset validation", async()=>{
  const user={uid:"u",email:"x@example.test",displayName:"",emailVerified:true,getIdToken:async()=>{}}, h=harness([null]); let submissions=0;
  const component=load("../pages/PendingApprovalScreen.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"firebase/firestore":{doc:fail,onSnapshot:fail},"firebase/auth":{reload:async()=>{},sendEmailVerification:fail,signOut:fail},"../firebase/firebase":{db:{}},"../firebase/auth":{auth:{}},"../firebase/userManagement":{submitRegistration:async()=>{submissions++;return "pending";}}});
  const props={user,approval:{status:"unapproved"},retry:fail}; const name=root=>node(root,n=>n.type==="input"&&n.props["aria-label"]==="Full name");
  let root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/); assert.equal(node(root,n=>n.props.children==="Submit registration request").props.disabled,true);
  name(root).props.onBlur(); root=h.render(component,props); messageFor(html(root),"approval-name-error");
  name(root).props.onChange(event("name","New Referee")); root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid/);
  await node(root,n=>n.props.children==="Submit registration request").props.onClick(); root=h.render(component,props);
  assert.equal(submissions,1); assert.match(html(root),/ui-message--success.*Registration request received/); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  assert.match(html(h.render(component,{...props,approval:{status:"disabled"}})),/role="alert"[^>]*>Account disabled/);
});

test("optional tournament date uses native validation only after interaction, and a corrected date clears the inline error", () => {
  const h=harness([[tournament]]);
  const component=load("../pages/TournamentManagementScreen.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"../utils/tournament":{useActiveTournament:()=>tournament,listTournaments:fail,createTournament:fail,updateTournament:fail,setActiveTournament:fail},"../utils/durableRecovery":{inspectRecoveryForUpdate:fail,listRecoveryRecords:fail,unresolved:fail}});
  const props={permissions:{admin:true},tabGranted:true}; let root=h.render(component,props);
  assert.doesNotMatch(html(root),/aria-invalid|role="alert"/);
  const invalid={target:{value:"",validity:{valid:false},validationMessage:"Enter a valid date."}};
  field(root,"date").props.onChange(invalid); root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid/);
  field(root,"date").props.onBlur(invalid); root=h.render(component,props); messageFor(html(root),"tournament-date-error");
  field(root,"date").props.onChange(event("date","2027-01-01")); root=h.render(component,props); assert.doesNotMatch(html(root),/aria-invalid/);
});

test("prematch empty choices are informational, stale selection is an inline error, refresh clears it without enabling unsafe Start", t=>{
  const h=harness(), engine=createScoringEngine(), config={...tournament,teamCount:4,firstRound:"SF"};
  const roster=rosterFor(4).map((team,i)=>({...team,players:[`P${i}a`,`P${i}b`]}));
  const snapshot={teams:{records:roster,status:"ready"},matches:{records:[],status:"ready"},results:{records:[],status:"ready"}};
  let refreshed=0, serverCache=snapshot;
  const cache={read:()=>serverCache,refresh:()=>{refreshed++;}};
  const component=load("./PrematchPanel.jsx",{react:h.react,"react-redux":{useDispatch:()=>fail,useStore:()=>({getState:()=>({game:engine.getState()})})},"./GuideHelp.js":empty,"../utils/tournament":{useActiveTournament:()=>config},"../redux/gameSlice":{loadPrematch:fail,setFirstServerTeam:fail,startMatch:fail,swapTeams:fail}});
  const render=()=>h.render(component,{game:engine.getState(),tournamentData:{data:snapshot,cache}},true);
  let root=render(); assert.doesNotMatch(html(root),/aria-invalid|role="alert"/); assert.match(html(root),/No tournament matches generated/);
  snapshot.matches.records=[matchFor("SF1","SF","t1","t2")]; root=render();
  serverCache={...snapshot,matches:{records:[],status:"stale"}};
  Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true}); t.after(()=>{delete globalThis.navigator.onLine;});
  select(root,"Select Match").props.onChange(event("","SF1")); root=render(); messageFor(html(root),"prematch-selection-error");
  node(root,n=>n.props.children==="Refresh Tournament Data").props.onClick(); root=render(); assert.doesNotMatch(html(root),/prematch-selection-error/); assert.equal(refreshed,1); assert.doesNotMatch(html(root),/>Start Match<\/button>/);
});

test("10N legacy cleanup keeps authorization errors inline and success visible after removal", () => {
  const component = load("./LegacyAudioCleanup.jsx", {});
  const state = { verified: true, assignment: { deviceId: "d" }, canDisable: false, controlsReasons: ["An authorized Admin account and device are required."] };
  const mark = html(createElement(component, { state, onClear: fail }));
  assert.match(mark, /ui-message--error.*An authorized Admin account/);
  assert.match(mark, /disabled[^>]*>Clear legacy audio assignment/);
  const cleared = html(createElement(component, { state: {}, message: feedback("Legacy assignment cleared.", "success") }));
  assert.match(cleared, /Legacy assignment cleared/);
  assert.doesNotMatch(cleared, /button/);
});

test("user role selector starts without field errors; changing a role clears operation feedback but preserves immediate authority restriction",()=>{
  const h=harness([[],true]);
  const component=load("../pages/UserManagement.jsx",{react:h.react,"../utils/useUpdateGate":bypass,"firebase/firestore":{collection:fail,onSnapshot:fail,query:fail,where:fail,getDocsFromServer:fail},"../firebase/firebase":{db:{}},"../firebase/auth":{auth:{currentUser:{uid:"admin"}}},"../firebase/userManagement":{manageAccount:fail}});
  const account={uid:"ref",displayName:"Referee",roles:["referee"]}, dev={id:"p",userId:"ref",mode:"primary"};
  const outer=h.render(component,{accountDirectory:{accounts:[account],verified:true},devices:[dev],isOnline:()=>true,authority:{deviceId:"p"},ready:true});
  const card=node(outer,n=>typeof n.type==="function"&&n.type.name==="UserCard");
  h.slots.length=0; let cleared=0;
  const props={...card.props,clearMessage:()=>{cleared++;}};
  let root=h.render(card.type,props); assert.doesNotMatch(html(root),/aria-invalid|Select a supported role combination/);
  node(root,n=>n.type==="select").props.onChange(event("role","viewer")); root=h.render(card.type,props);
  assert.equal(cleared,1); assert.match(html(root),/ui-message--error.*Transfer Primary authority safely before revoking this account/);
  assert.equal(node(root,n=>n.props.children==="Save roles").props.disabled,true);
});

test("readiness checklist initial unchecked boxes are not validation errors; storage failure appears only after action and reset clears it", t=>{
  const h=harness(); let blocked=true;
  const oldWindow=globalThis.window; globalThis.window={localStorage:{getItem:()=>null,setItem:()=>{if(blocked)throw new Error("Storage blocked");}}}; t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;});
  const dashboard=load("./TournamentReadiness.jsx",{react:h.react,"firebase/firestore":{doc:fail,getDocFromServer:fail,getDocsFromServer:fail},"../firebase/firebase":{db:{},app:{options:{projectId:"demo-local"}}},"../utils/tournament":{ACTIVE_TOURNAMENT_DOC:["appConfig","activeTournament"],tournamentCollection:fail},"./GuideHelp.js":empty});
  const root=h.render(dashboard,{uid:"admin",tournament,permissions:rolePolicy.permissionsFor(["admin"]),canVerify:true,devices:[],devicesVerified:true,accountsByUid:new Map(),refreshLive:fail,navigate:fail,selectTab:fail},true);
  const checklist=node(root,n=>typeof n.type==="function"&&n.type.name==="ManualChecklist"); h.slots.length=0;
  let form=h.render(checklist.type,checklist.props); assert.doesNotMatch(html(form),/aria-invalid|role="alert"|checked=""/);
  node(form,n=>n.type==="input").props.onChange({target:{checked:true}}); form=h.render(checklist.type,checklist.props); assert.match(html(form),/role="alert".*Could not save locally/);
  blocked=false; node(form,n=>n.props.children==="Reset local confirmations").props.onClick(); form=h.render(checklist.type,checklist.props); assert.doesNotMatch(html(form),/role="alert"|checked=""/);
});

test("optional device nickname has no pristine field error; failed rename retains draft, correction and cancellation clear feedback", async()=>{
  const device={id:"d",userId:"ref",mode:"standby",nickName:"Original",systemName:"Phone"}, local={userId:"admin",permissions:["admin"],_serverVerified:true};
  const other={...device,id:"other",nickName:"Second phone"};
  const h=harness(); h.slots[6]=[device,other]; h.slots[10]="connected"; h.slots[11]={verified:true,tournamentId:"t",data:{}};
  const card=()=>null; let writes=0, reject=true;
  const panel=load("../pages/AdminPanel.jsx",{react:h.react,"./UserManagement":empty,"../components/DeleteConfirmation":empty,"../firebase/adminDeletion.js":{deleteDevice:fail,deleteUser:fail},"../components/AdminDeviceCard":card,"../components/LegacyAudioCleanup":empty,"../components/GuideHelp.js":empty,"../firebase/firebase":{db:{}},"firebase/firestore":{collection:fail,doc:()=>({}),onSnapshot:fail,updateDoc:async()=>{writes++;if(reject)throw new Error("Rename rejected.");},runTransaction:fail,serverTimestamp:fail,getDocFromServer:fail},"../firebase/auth":{auth:{currentUser:{uid:"admin"}}},"../firebase/audioAssignment":{assignMatchAudio:fail},"../utils/device":{getDeviceId:()=>"local"},"../utils/useAdminAccounts":{useAdminAccounts:()=>({accounts:[{uid:"ref",roles:["referee"]}],verified:true})},"../utils/tournament":{useActiveTournament:()=>tournament,useActiveTournamentError:()=>null,tournamentLiveDoc:fail},"../utils/useUpdateGate":bypass,"../components/ApplicationVersion":empty,"../components/TournamentReadiness":empty});
  const props={device:local,tabGranted:true,permissions:{admin:true}}; const current=(id="d")=>node(h.render(panel,props),n=>n.type===card&&n.props.device.id===id).props;
  let c=current(); assert.equal(c.message,null); c.onEdit(); c=current(); assert.equal(c.editing,true); assert.equal(c.nickname,"Original"); assert.equal(c.message,null);
  c.onNicknameChange("Changed"); c=current(); await c.onSave(); c=current(); assert.equal(c.message.severity,"error"); assert.equal(c.nickname,"Changed");
  c.onNicknameChange("Corrected"); c=current(); assert.equal(c.message,null); await c.onSave(); c=current(); assert.equal(c.message.severity,"error");
  current("other").onEdit(); assert.equal(current().message,null); assert.equal(current("other").editing,true);
  c=current(); c.onEdit(); c=current(); c.onNicknameChange(""); c=current(); assert.equal(c.message,null); c.onCancel(); c=current(); assert.equal(c.editing,false); assert.equal(c.message,null); assert.equal(writes,2);
  c.onEdit(); c=current(); c.onNicknameChange(""); reject=false; c=current(); await c.onSave(); c=current(); assert.equal(c.editing,false); assert.equal(c.message.severity,"success"); assert.equal(writes,3);
});

test("10N-B1 public reset validates, locks submissions and conceals account status and raw errors", async () => {
  const h = harness(["reset", "invalid"]);
  let calls = 0, reject;
  const login = load("../pages/LoginScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../firebase/auth": { auth: {} },
    "firebase/auth": { signInWithEmailAndPassword: fail, sendPasswordResetEmail: () => {
      calls++;
      return new Promise((_, no) => { reject = no; });
    } }, "../firebase/accountRegistration": { registerAccount: fail },
  });
  await submit(h.render(login));
  assert.equal(calls, 0);
  messageFor(html(h.render(login)), "login-error-email");
  field(h.render(login), "email").props.onChange(event("email", "court@example.test"));
  for (const [code, expected] of [
    ["user-disabled", /Firebase will send/], ["user-not-found", /Firebase will send/],
    ["invalid-credential", /Firebase will send/], ["too-many-requests", /Please try later/],
    ["network-request-failed", /Connection failed/], ["unknown", /Unable to request/],
  ]) {
    const before = calls;
    const pending = submit(h.render(login));
    await submit(h.render(login));
    assert.equal(calls, before + 1);
    assert.match(html(h.render(login)), /Please wait/);
    reject({ code: "auth/" + code, message: "secret details" });
    await pending;
    const markup = html(h.render(login));
    assert.match(markup, expected);
    assert.doesNotMatch(markup, /secret details|sign-in is disabled|Please wait/);
  }
});

test("10N-B1 profile reset confirms only the verified session and prevents duplicate requests", async () => {
  const h = harness(), calls = [];
  const user = Object.freeze({ uid: "me", emailVerified: true, email: "court@example.test" });
  const auth = { currentUser: user };
  let finish;
  const menu = load("../pages/MainMenu.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../firebase/auth": { auth },
    "../utils/rolePolicy": rolePolicy, "../components/ActiveTournamentBanner": empty, "../components/UiIcon": empty,
    "firebase/auth": { signOut: fail, sendPasswordResetEmail: (session, email) => {
      assert.equal(session, auth);
      calls.push(email);
      return new Promise(resolve => { finish = resolve; });
    } },
  });
  const render = (permissions = rolePolicy.permissionsFor(["viewer"])) => h.render(menu, { user, permissions });
  const reset = () => node(render(), n => n.props.children === "Reset Password");
  for (const record of [null, {roles:["admin"],disabled:true}, {roles:["viewer"],deleted:true}]) {
    assert.doesNotMatch(html(render(rolePolicy.permissionsFor(rolePolicy.resolveRoles(record)))), /Reset Password/);
  }
  for (const current of [null, {...user, uid:"other"}, {...user, emailVerified:false}, {...user, email:"other@example.test"}]) {
    auth.currentUser = current;
    assert.ok(reset().props.disabled);
    await reset().props.onClick();
  }
  auth.currentUser = user;
  const previous = globalThis.window;
  try {
    globalThis.window = { confirm: message => { assert.ok(message.includes(user.email)); return false; } };
    await reset().props.onClick();
    globalThis.window.confirm = () => { auth.currentUser = null; return true; };
    await reset().props.onClick();
    assert.match(html(render()), /Account changed/);
    assert.deepEqual(calls, []);
    auth.currentUser = user;
    globalThis.window.confirm = () => true;
    const button = reset();
    const pending = button.props.onClick();
    await button.props.onClick();
    assert.deepEqual(calls, [user.email]);
    assert.match(html(render()), /Requesting email/);
    finish();
    await pending;
    assert.match(html(render()), /Firebase will send/);
    assert.equal(reset().props.disabled, false);
  } finally {
    if (previous === undefined) delete globalThis.window; else globalThis.window = previous;
  }
});

test("start review requires verification, Back and dismissal leave setup untouched, submit once",()=>{
  const h=harness(), component=load("./MatchReview.jsx",{react:h.react});
  const engine=createScoringEngine();
  const before=engine.getState();
  let back=0, confirmed=0;
  const props={details:{court:[],points:15,number:1},onBack:()=>back++,onConfirm:()=>{confirmed++;engine.startMatch();}};
  const render=()=>h.render(component,props);
  const submitButton=root=>node(root,n=>n.props.children==="Confirm & Start");
  const root=render();
  assert.ok(submitButton(root).props.disabled);
  submitButton(root).props.onClick();
  node(root,n=>n.props.children==="Back to Edit").props.onClick();
  root.props.onCancel();
  assert.equal(back,2);
  assert.deepEqual(engine.getState(),before);
  node(root,n=>n.type==="input").props.onChange({target:{checked:true}});
  const button=submitButton(render());
  assert.equal(button.props.disabled,false);
  button.props.onClick(); button.props.onClick();
  assert.equal(confirmed,1);
  assert.equal(engine.getState().gameInitialStates.length,1);
});

test("cancellation modal offers Keep Match and only submits explicitly",()=>{
  const h=harness(), component=load("./MatchReview.jsx",{react:h.react});
  let back=0, cancelled=0;
  const root=h.render(component,{onBack:()=>back++,onConfirm:()=>cancelled++});
  assert.match(html(root),/Cancel current match/);
  node(root,n=>n.props.children==="Keep Match").props.onClick();
  assert.equal(back,1); assert.equal(cancelled,0);
  const cancel=node(root,n=>n.props.children==="Cancel Match");
  cancel.props.onClick(); cancel.props.onClick();
  assert.equal(cancelled,1);
});

test("Start Match requests review from verified cache only, including a locked restart", t=>{
  const h=harness(), e=createScoringEngine();
  const teams=rosterFor(8).map(team=>({...team,players:[team.id+"A",team.id+"B"]}));
  const snapshot={teams:{records:teams,status:"ready"},matches:{records:[matchFor("QF1","QF","t1","t2")],status:"ready"},results:{records:[],status:"ready"}};
  e.loadPrematchData({matchId:"QF1",matchLabel:"QF1",round:"QF",teamAId:"t1",teamBId:"t2",
    teamA:{name:teams[0].teamName,players:teams[0].players},teamB:{name:teams[1].teamName,players:teams[1].players}});
  const component=load("./PrematchPanel.jsx",{react:h.react,"react-redux":{useDispatch:()=>fail,useStore:()=>({getState:()=>({game:e.getState()})})},
    "./GuideHelp.js":empty,"../utils/tournament":{useActiveTournament:()=>tournament},"../redux/gameSlice":{}});
  Object.defineProperty(globalThis.navigator,"onLine",{value:true,configurable:true});
  t.after(()=>{delete globalThis.navigator.onLine;});
  let opened=0;
  for(const restartLocked of [false,true]) {
    if (restartLocked) e.setFullState({...e.getState(),lastCancellationRevision:e.getState().revision});
    const game=e.getState();
    const root=h.render(component,{game,tournamentData:{data:snapshot,cache:{read:()=>snapshot,refresh:fail},restartLocked},
      onStartGame:()=>opened++},true);
    assert.equal(select(root,"Select Match").props.disabled,restartLocked);
    node(root,n=>n.props.children==="Start Match").props.onClick();
    assert.deepEqual(e.getState(),game);
  }
  assert.equal(opened,2);
});
