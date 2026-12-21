import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Message, { feedback, fieldAttributes } from "./Message.js";
import * as registration from "../utils/teamRegistration.js";
import * as accounts from "../utils/accountPolicy.js";
import * as utility from "../utils/utility.js";
import * as rolePolicy from "../utils/rolePolicy.js";
import * as cachePolicy from "../utils/tournamentDataCache.js";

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
    if (name.endsWith("Message.js")) return { default: Message, feedback, fieldAttributes, focusField: (form, field) => form?.elements?.namedItem(field)?.focus() , __esModule: true };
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

test("match setup renders inline missing fields; save remains disabled and screen blockers stay near action", () => {
  const h = harness();
  const component = load("../pages/MatchCreatorScreen.jsx", {
    react: h.react, "../utils/useUpdateGate": bypass, "../utils/tournament": { useActiveTournament: () => tournament },
    "../utils/useTournamentData": { useTournamentData: () => ({ data, cache: { refresh: fail } }) },
    "../utils/tournamentDataCache": cachePolicy, "../utils/utility": utility,
    "../firebase/tournamentMatchManagement": { saveTournamentMatch: fail },
    "../components/ActiveTournamentBanner": empty, "../components/UiIcon": empty, "../components/RoundDisclosure": empty,
  });
  const markup = html(h.render(component, { canDelete: false }, true));
  messageFor(markup, "match-label-error");
  messageFor(markup, "match-error-teamAId");
  assert.match(markup, /<button[^>]*disabled[^>]*>Add Match<\/button>/);
  fixtures.match = markup;
});

test("device and audio feedback remains in the selected card and nonblocking heartbeat warnings stay distinct", () => {
  const device = { id: "d1", mode: "standby", systemName: "Android · Chrome · Mobile" };
  const card = load("./AdminDeviceCard.jsx", { "./UiIcon": empty, "./DeviceAccountIdentity": empty });
  const mark = html(createElement(card, { device, ready: true, recentHeartbeat: false, tournamentId: "t", onDelete: noop, deleteBlock: "Recovery safety is unverified.", message: feedback("Server rejected this device operation.") }));
  assert.match(mark, /<article.*Delete Device<\/button>.*ui-message--error.*Recovery safety is unverified.*Server rejected this device operation.*<\/article>/);
  assert.match(mark, /class="action-delete" disabled/);
  fixtures.device = '<main class="admin-dashboard"><div class="admin-device-grid">' + mark + '</div></main>';
  const audio = load("./AdminAudioSection.jsx", { "./GuideHelp.js": empty, "./DeviceAccountIdentity": empty });
  const state = { verified: true, assigned: false, rows: [{ device, eligible: false, reasons: ["Only an eligible device can receive audio."], canAssign: false }], canDisable: false, controlsReasons: [], assignmentReasons: [] };
  const audioMark = html(createElement(audio, { state, isOnline: () => false, onChange: noop, message: feedback("Audio assignment failed.", "error", device.id) }));
  assert.match(audioMark, /audio-warning.*Heartbeat stale or unavailable/);
  assert.match(audioMark, /disabled[^>]*>Assign audio<\/button>.*ui-message--error.*Audio assignment failed/);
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


