import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as rolePolicy from "../utils/rolePolicy.js";
import * as tournamentDisplay from "../utils/tournamentDisplay.js";
import * as utility from "../utils/utility.js";
import * as tournamentDataCache from "../utils/tournamentDataCache.js";
import * as userProfile from "../utils/userProfile.js";
import * as audioPanel from "../utils/audioPanelState.js";
import * as deviceAccounts from "../utils/deviceAccountIdentity.js";
import * as registration from "../utils/teamRegistration.js";

// Render the real presentation components in Node; Firebase and data hooks
// are isolated fixtures, and no browser or network is involved.
const require = createRequire(import.meta.url);
function load(relative, dependencies = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), "utf8");
  const { code } = transformSync(source, { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name in dependencies) return dependencies[name];
    return require(name);
  }, module, module.exports);
  return module.exports;
}
const icon = load("./UiIcon.jsx");
const back = load("./BackButton.jsx", { "./UiIcon": icon });
const top = load("./TopBar.jsx", { "./BackButton": back });
const round = load("./RoundDisclosure.jsx", { "./UiIcon": icon });
const identityCard = load("./DeviceAccountIdentity.jsx");
const card = load("./AdminDeviceCard.jsx", { "./UiIcon": icon, "./DeviceAccountIdentity": identityCard, "../utils/deviceAccountIdentity": deviceAccounts });
const render = (module, props) => renderToStaticMarkup(createElement(module.default, props));
const button = (markup, label) => markup.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
const isDisabled = (markup, label) => {
  const result = button(markup, label);
  assert.ok(result, `Missing ${label} button`);
  return result.includes("disabled");
};

const tournament = { id: "t1", name: "Outdoor tournament", edition: "2", teamCount: 8, firstRound: "QF", gameFormat: 15, _serverVerified: true };
const banner = load("./ActiveTournamentBanner.jsx", { "../utils/tournament": { useActiveTournament: () => tournament }, "../utils/tournamentDisplay": tournamentDisplay });
const menuDependencies = {
  "firebase/auth": { signOut: () => { throw new Error("Unexpected sign out"); } },
  "../firebase/auth": { auth: {} },
  "../components/ActiveTournamentBanner": banner,
  "../utils/rolePolicy": rolePolicy,
  "../utils/userProfile": userProfile,
  "../components/UiIcon": icon,
};
const menu = load("../pages/MainMenu.jsx", menuDependencies);
const directHooks = { useState: value => [value, () => {}], useRef: value => ({current:value}) };

test("header renders a reusable accessible arrow and readable date/time, with no back control on home", () => {
  const page = render(top, { showBack: true, onBack() {} });
  assert.match(page, /aria-label="Back to main menu"/);
  assert.match(page, /<svg[^>]+aria-hidden="true"/);
  assert.match(page, /<time[^>]+dateTime=/);
  assert.equal((page.match(/NASIBPUR BRAHMINPARA BADMINTON TOURNAMENT/g) || []).length, 1);
  assert.doesNotMatch(render(top, {}), /<button/);
});

test("home preserves every role's allowed menu but does not repeat tournament branding", () => {
  for (const roles of [["admin"], ["referee"], ["viewer"], ["admin", "referee"]]) {
    const markup = render(menu, { device: { mode: "standby" }, permissions: rolePolicy.permissionsFor(roles) });
    assert.doesNotMatch(markup, /NASIBPUR BRAHMINPARA/);
    assert.match(markup, /Outdoor tournament/);
    assert.match(markup, /Edition 2/);
    assert.match(markup, /8 teams/);
    assert.match(markup, /15-point games/);
    assert.match(markup, /Scoreboard<\/button>/);
    assert.match(markup, /How to Use<\/button>/);
    assert.match(markup, /Sign out<\/button>/);
    assert.equal(markup.includes("Admin Panel</button>"), roles.includes("admin"));
    assert.equal(markup.includes("Create Match</button>"), roles.includes("admin") || roles.includes("referee"));
    assert.equal(markup.includes("Player &amp; Team Registration</button>"), roles.includes("admin") || roles.includes("referee"));
    assert.equal(markup.includes("Local Recovery</button>"), roles.includes("referee"));
  }
});

test("home profile uses approved account name, separates role from device mode, and supports legacy accounts", () => {
  const props = { user: { displayName: "Auth Name", email: "old@example.test" }, roles: ["admin", "referee"], permissions: rolePolicy.permissionsFor(["admin", "referee"]), device: { mode: "primary" } };
  const markup = render(menu, { ...props, accountDisplayName: "Court Referee" });
  assert.match(markup, /profile-avatar[^>]*>CR</);
  assert.match(markup, /profile-name[^>]*>Court Referee</);
  assert.match(markup, /Account role.*role-badge[^>]*>admin<.*role-badge[^>]*>referee<.*Device mode.*mode-badge primary[^>]*>primary</);
  assert.match(render(menu, props), /profile-name[^>]*>Auth Name</);
  assert.match(render(menu, { ...props, user: { email: "old@example.test" }, accountDisplayName: "  " }), /profile-name[^>]*>old@example.test</);
  assert.match(render(menu, { ...props, user: {}, device: {} }), /Device mode.*>Unknown</);
});

test("home menu has distinct styles and icons while retaining each permitted navigation target", () => {
  const destinations = [];
  const props = { navigate: screen => destinations.push(screen), permissions: rolePolicy.permissionsFor(["admin", "referee"]) };
  const root = load("../pages/MainMenu.jsx", {...menuDependencies, react:directHooks}).default(props);
  const grid = root.props.children.props.children.find(child => child.props?.className === "menu-buttons");
  const buttons = grid.props.children;
  assert.equal(buttons.length, 10);
  assert.equal(new Set(buttons.map(b => b.props.className)).size, 10);
  for (const b of buttons) { assert.equal(b.props.children[0].type, icon.default); b.props.onClick(); }
  assert.deepEqual(destinations, ["tournaments", "teams", "create-match", "scoreboard", "admin", "projector", "results", "match-history", "local-recovery", "guide"]);
});

test("home pastel palette and sign out retain strong dark-text contrast", () => {
  const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
  const luminance = hex => {
    const rgb = hex.match(/../g).map(pair => parseInt(pair, 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const foreground = css.match(/\.menu-buttons \.menu-btn\s*\{[^}]*color:\s*#([a-f0-9]{6})/i)[1];
  const colors = ["tournament", "teams", "match", "primary", "admin", "projector", "results", "history", "recovery", "guide"].map(style => css.match(new RegExp(`\\.menu-buttons \\.${style}\\s*\\{[^}]*background:\\s*#([a-f0-9]{6})`, "i"))[1]);
  assert.equal(new Set(colors.map(color => color.toLowerCase())).size, 10);
  for (const color of colors) assert.ok((luminance(color) + .05) / (luminance(foreground) + .05) >= 4.5, `${color} contrast`);
  const signOut = css.match(/\.profile-signout\s*\{[^}]*background:\s*#([a-f0-9]{6});\s*color:\s*#([a-f0-9]{6})/i);
  assert.ok((luminance(signOut[1]) + .05) / (luminance(signOut[2]) + .05) >= 4.5);
});

test("profile Sign out keeps confirmation and delegates only to existing Firebase signOut", async () => {
  const auth = {}, calls = [];
  const signoutMenu = load("../pages/MainMenu.jsx", {
    "firebase/auth": { signOut: value => calls.push(value) }, "../firebase/auth": { auth },
    "../components/ActiveTournamentBanner": banner, "../utils/rolePolicy": rolePolicy,
    "../utils/userProfile": userProfile, "../components/UiIcon": icon,
    react:directHooks, "../utils/useUpdateGate": {updateGate:{navigationReasons:()=>[]},protectUpdateOperation:(_label,fn)=>fn()},
  });
  const profile = signoutMenu.default({ permissions: rolePolicy.permissionsFor(["viewer"]) }).props.children.props.children[1];
  const signOut = profile.props.children[2].props.onClick;
  const previous = globalThis.window;
  try {
    globalThis.window = { confirm(message) { assert.equal(message, "Sign out? Local recovery records remain on this device."); return false; } };
    await signOut(); assert.deepEqual(calls, []);
    globalThis.window.confirm = () => true;
    await signOut(); assert.deepEqual(calls, [auth]);
  } finally { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; }
});

test("audio section renders actual disabled reasons, owner, heartbeat advisory and eligible choices", () => {
  const component = load("./AdminAudioSection.jsx", { "../utils/audioPanelState": audioPanel, "../utils/deviceAccountIdentity": deviceAccounts, "./DeviceAccountIdentity": identityCard });
  const devices = [{ id: "p", systemName: "Court phone", mode: "primary", authorityEpoch: 2 }, { id: "j", systemName: "Hall display", mode: "projector" }, { id: "s", systemName: "Standby phone", mode: "standby" }];
  const input = { activeTournament: { id: "t1" }, devices, localDevice: { permissions: ["admin"], userId: "a", _serverVerified: true }, uid: "a", tabGranted: true, syncStatus: "connected", live: { tournamentId: "t1", verified: true, data: { authority: { deviceId: "p", epoch: 2, tournamentId: "t1" } } } };
  const markup = state => render(component, { state, isOnline: () => false, onChange() {} });
  const unprepared = markup(audioPanel.audioPanelState(input));
  assert.match(unprepared, /Select a match in Primary Prematch/);
  assert.match(unprepared, /Only the current Primary or an assigned Projector/);
  assert.equal((unprepared.match(/<button[^>]*disabled[^>]*>Assign audio<\/button>/g) || []).length, 3);
  assert.match(unprepared, /Heartbeat stale or unavailable/);
  const gameState = { prematch: { tournamentMatchId: "QF1" } };
  const prepared = audioPanel.audioPanelState({ ...input, live: { ...input.live, data: { ...input.live.data, gameState, audioAssignment: { tournamentId: "t1", scope: '[1,"QF1",null]', deviceId: "j", mode: "projector" } } } });
  const html = markup(prepared);
  assert.match(html, /Output assigned to Hall display/);
  assert.match(html, /Initialize Audio/);
  assert.equal((html.match(/<button[^>]*disabled[^>]*>Assign audio<\/button>/g) || []).length, 1);
  assert.equal((html.match(/<button[^>]*>Assign audio<\/button>/g) || []).length, 3);
});

test("round disclosure has a native keyboard button, matching ARIA target and hidden collapsed content", () => {
  const props = { id: "qf", title: "QF", count: 12, onToggle() {}, children: Array.from({ length: 12 }, (_, i) => createElement("p", { key: i }, `Match ${i + 1}`)) };
  const expanded = render(round, { ...props, expanded: true });
  assert.match(expanded, /<button type="button"[^>]+aria-expanded="true"[^>]+aria-controls="qf"/);
  assert.match(expanded, /id="qf"[^>]+aria-labelledby="qf-toggle"/);
  assert.match(expanded, /Match 12/);
  assert.doesNotMatch(expanded, /\shidden=""/);
  const collapsed = render(round, { ...props, expanded: false });
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /id="qf"[^>]+hidden=""/);
  assert.match(render(round, { ...props, count: 0, expanded: true }), /No matches created for this round/);
});

const baseDevice = { id: "device-1", userId: "account-1", systemName: "Windows · Chrome · Desktop", mode: "standby", permissions: ["referee"] };
const deviceMarkup = (device = baseDevice, props = {}) => render(card, { device, ready: true, recentHeartbeat: true, tournamentId: "t1", accountIdentity: deviceAccounts.resolveDeviceAccount(device, new Map([[device.userId, { roles: device.permissions }]])), ...props });

test("eligible Referee receives Primary action, Admin-only and Viewer remain denied", () => {
  assert.equal(isDisabled(deviceMarkup(), "Set Primary"), false);
  for (const roles of [["admin"], ["viewer"], []]) {
    const markup = deviceMarkup({ ...baseDevice, permissions: roles });
    assert.equal(isDisabled(markup, "Set Primary"), true);
    assert.match(markup, /Primary requires an approved Referee account/);
  }
  assert.equal(isDisabled(deviceMarkup(baseDevice, { ready: false }), "Set Primary"), true);
  assert.equal(isDisabled(deviceMarkup(baseDevice, { tournamentId: undefined }), "Set Primary"), true);
});

test("10G existing device with stale Admin-only metadata uses current approved combined roles", () => {
  const device = {...baseDevice, permissions:["admin"]};
  const identity = deviceAccounts.resolveDeviceAccount(device, new Map([[device.userId, {roles:["admin","referee"]}]]));
  assert.equal(isDisabled(deviceMarkup(device, {accountIdentity:identity}), "Set Primary"), false);
  assert.equal(isDisabled(deviceMarkup(device, {accountIdentity:deviceAccounts.resolveDeviceAccount(device)}), "Set Primary"), true);
});
test("current Primary indicator moves reassignment into details and keeps other mode actions disabled", () => {
  const primary = { ...baseDevice, mode: "primary", authorityEpoch: 4, authorityTournamentId: "t1", requiresManualPull: true };
  const authority = { deviceId: primary.id, epoch: 4, tournamentId: "t1" };
  const markup = deviceMarkup(primary, { authority });
  assert.match(markup, /Current Primary/);
  assert.match(markup, /Mandatory Pull required/);
  assert.doesNotMatch(markup, /Set Primary<\/button>/);
  assert.equal(isDisabled(markup, "Revalidate assignment"), false);
  for (const label of ["Set Active", "Standby", "Assign as Projector"]) assert.equal(isDisabled(markup, label), true);
  assert.equal(isDisabled(deviceMarkup(primary, { authority: { ...authority, epoch: 5 } }), "Reassign Primary"), false);
  assert.equal(isDisabled(deviceMarkup(primary, { authority, ready: false }), "Revalidate assignment"), true);
});

test("Projector status is distinct and device identity is not repeated", () => {
  const markup = deviceMarkup({ ...baseDevice, mode: "projector", permissions: ["viewer"] }, { recentHeartbeat: false });
  assert.match(markup, /Display assignment/);
  assert.match(markup, /Assigned as Projector/);
  assert.match(markup, /Offline \/ unverified/);
  assert.equal((markup.match(/Windows · Chrome · Desktop/g) || []).length, 1);
  assert.match(markup, /<details>.*Device ID.*device-1/);
  assert.match(deviceMarkup({ ...baseDevice, nickName: "Court A" }), /Court A.*Windows · Chrome · Desktop/);
  assert.equal(isDisabled(markup, "Set Primary"), true);
});

test("device identity is directly visible with nickname or system-name title and current account roles", () => {
  const accounts = new Map([[baseDevice.userId, { displayName: "Court Referee", email: "court@example.test", roles: ["referee"] }]]);
  const identity = deviceAccounts.resolveDeviceAccount(baseDevice, accounts);
  const named = deviceMarkup({ ...baseDevice, nickName: "Court A" }, { accountIdentity: identity });
  const main = named.split("<details>")[0];
  assert.match(main, /<h3>Court A<\/h3>.*Windows/);
  assert.match(main, /Registered user.*Court Referee.*court@example.test.*Account roles.*referee/);
  assert.equal(isDisabled(named, "Set Primary"), false);
  assert.match(named, /Assign as Projector/);
  for (const nickName of [undefined, "", "   "]) {
    const markup = deviceMarkup({ ...baseDevice, nickName }, { accountIdentity: identity });
    assert.match(markup, /<h3>Windows.*Desktop<\/h3>/);
    assert.match(markup.split("<details>")[0], /Court Referee.*court@example.test/);
  }
});

test("device cards distinguish accounts with the same system name and keep account records separate from device controls", () => {
  const devices = [baseDevice, { ...baseDevice, id: "device-2" }, { ...baseDevice, id: "device-3", userId: "different" }];
  const accounts = new Map([[baseDevice.userId, { displayName: "Court Referee", email: "first@example.test", roles: ["referee"] }], ["different", { displayName: "Hall Viewer", email: "second@example.test", roles: ["viewer"], disabled: true }]]);
  const markup = devices.map(device => deviceMarkup(device, { accountIdentity: deviceAccounts.resolveDeviceAccount(device, accounts) }));
  assert.ok(markup.slice(0, 2).every(html => html.includes("first@example.test") && !html.includes("second@example.test")));
  assert.match(markup[2], /Hall Viewer.*second@example.test.*Account disabled.*Account roles.*viewer.*Device roles: referee/);
  assert.doesNotMatch(markup[2], /first@example.test/);
  // Verified account status overrides stale device metadata.
  assert.equal(isDisabled(markup[2], "Set Primary"), true);
});

test("device cards use email once when no display name and expose only shortened UID for missing profile", () => {
  const device = { ...baseDevice, userId: "abcdefghijklmnop123456789" };
  const emailOnly = deviceMarkup(device, { accountIdentity: deviceAccounts.resolveDeviceAccount(device, new Map([[device.userId, { email: "legacy@example.test" }]])) });
  assert.equal((emailOnly.match(/legacy@example.test/g) || []).length, 1);
  const legacy = deviceMarkup(device, { accountIdentity: deviceAccounts.resolveDeviceAccount(device, new Map([[device.userId, { roles: ["referee"] }]])) });
  assert.match(legacy.split("<details>")[0], /Legacy account \(abcdef\.\.\.6789\).*Email not recorded/);
  assert.doesNotMatch(legacy.split("<details>")[0], /abcdefghijklmnop123456789/);
  assert.match(legacy, /Account ID.*abcdefghijklmnop123456789/);
  const waiting = deviceMarkup(device, {accountIdentity:deviceAccounts.resolveDeviceAccount(device)});
  assert.match(waiting, /Account unverified/);
  assert.doesNotMatch(waiting, /Legacy account/);
});

test("audio target rows identify the owning account without changing button eligibility", () => {
  const component = load("./AdminAudioSection.jsx", { "../utils/audioPanelState": audioPanel, "../utils/deviceAccountIdentity": deviceAccounts, "./DeviceAccountIdentity": identityCard });
  const devices = [{ ...baseDevice, id: "j", mode: "projector" }, { ...baseDevice, id: "s", userId: "another", mode: "standby" }];
  const accountsByUid = new Map([[baseDevice.userId, { displayName: "Speaker", email: "speaker@example.test" }], ["another", { displayName: "Standby", email: "standby@example.test" }]]);
  const state = audioPanel.audioPanelState({ activeTournament: { id: "t1" }, devices, localDevice: { permissions: ["admin"], userId: "a", _serverVerified: true }, uid: "a", tabGranted: true, syncStatus: "connected", live: { tournamentId: "t1", verified: true, data: { gameState: { prematch: { tournamentMatchId: "QF1" } } } } });
  const markup = render(component, { state, accountsByUid, isOnline: () => true, onChange() {} });
  assert.match(markup, /Speaker.*speaker@example.test.*Standby.*standby@example.test/);
  assert.equal((markup.match(/<button[^>]*disabled[^>]*>Assign audio<\/button>/g) || []).length, 1);
});

function matchCreator(status = "ready") {
  const teams = [{ id: "a", teamName: "Team A", players: ["A1", "A2"] }, { id: "b", teamName: "Team B", players: ["B1", "B2"] }];
  const matches = [{ id: "QF1", label: "QF1", round: "QF", teamAId: "a", teamBId: "b" }];
  const data = { teams: { records: teams, status }, matches: { records: matches, status }, results: { records: [], status } };
  return load("../pages/MatchCreatorScreen.jsx", {
    "../utils/tournament": { useActiveTournament: () => tournament },
    "../utils/useTournamentData": { useTournamentData: () => ({ data, cache: { refresh() { throw new Error("Unexpected refresh during render"); } } }) },
    "../utils/tournamentDataCache": tournamentDataCache,
    "../utils/utility": utility,
    "../firebase/tournamentMatchManagement": { saveTournamentMatch() { throw new Error("Unexpected write during render"); } },
    "../components/ActiveTournamentBanner": banner,
    "../components/UiIcon": icon,
    "../components/RoundDisclosure": round,
  });
}

test("Match Creator renders labeled controls, team players and accessible rounds without granting deletion to Referees", () => {
  const markup = render(matchCreator(), { canDelete: false });
  assert.match(markup, /<label[^>]*>Round<select/);
  assert.match(markup, /<label[^>]*>Match number<select/);
  assert.match(markup, /<label[^>]*>Select Team A<select/);
  assert.match(markup, /A1 \/ A2/);
  assert.match(markup, /aria-controls="created-round-QF"/);
  assert.doesNotMatch(markup, /Delete<\/button>/);
  assert.match(render(matchCreator(), { canDelete: true }), /Delete<\/button>/);
});

test("Match Creator disables refresh while loading and keeps stale mutation guards", () => {
  const markup = render(matchCreator("refreshing"), { canDelete: true });
  assert.match(markup, /<button[^>]+class="match-refresh"[^>]+disabled/);
  assert.equal(isDisabled(markup, "Add Match"), true);
  assert.equal(isDisabled(markup, "Edit"), true);
  assert.equal(isDisabled(markup, "Delete"), true);
  assert.doesNotMatch(render(matchCreator("failed"), {}), /<button[^>]+class="match-refresh"[^>]+disabled/);
});


test("10G registration screen exposes both player inputs and team save to staff, management only to Admin, and remains responsive", () => {
  const data = { teams: { records: [{id:"registered",teamName:"Test",players:["Alice","Bob"]}], status:"ready" } };
  const screen = load("../pages/TeamRegistrationScreen.jsx", {
    "../utils/useUpdateGate": { useNavigationRisk() {}, protectUpdateOperation: (_label, fn) => fn() },
    "../firebase/firebase": { db: {} },
    "../utils/tournament": { useActiveTournament: () => tournament, useActiveTournamentError: () => null },
    "../utils/useTournamentData": {useTournamentData:()=>({data,cache:{}})},
    "../utils/tournamentDataCache": tournamentDataCache, "../utils/rolePolicy.js": rolePolicy,
    "../utils/teamRegistration.js": registration, "../firebase/teamRegistration.js": {},
    "../components/ActiveTournamentBanner": banner, "../components/GuideHelp.js": () => null
  });
  for (const roles of [["admin"],["referee"],["admin","referee"],["viewer"],[]]) {
    const page = render(screen,{permissions:rolePolicy.permissionsFor(roles)});
    const allowed = roles.includes("admin") || roles.includes("referee");
    assert.equal(page.includes('aria-label="Player 1"'),allowed);
    assert.equal(page.includes('aria-label="Player 2"'),allowed);
    assert.equal(page.includes('Save Team</button>'),allowed);
    assert.equal(page.includes('Edit</button>'),roles.includes("admin"));
    assert.equal(page.includes('Delete</button>'),roles.includes("admin"));
    if (!allowed) assert.match(page,/requires an approved Admin or Referee/);
  }
  const css = readFileSync(new URL("../index.css",import.meta.url),"utf8");
  assert.match(css,/\.team-layout\s*\{[^}]*grid-template-columns:\s*minmax\(260px, 400px\) minmax\(0, 1fr\)/);
  assert.match(css,/\.match-screen, \.team-layout\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test("device model card retains nickname, system, raw model and existing eligibility", () => {
  const model={...baseDevice,nickName:"Referee Mobile",systemName:"Android · Chrome · Mobile",deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"};
  const markup=deviceMarkup(model);
  assert.match(markup,/<h3>Referee Mobile<\/h3>.*Samsung Galaxy S23.*Android.*Chrome.*Mobile.*Model: SM-S911B/);
  assert.equal((markup.match(/Samsung Galaxy S23/g)||[]).length,1);
  assert.equal(isDisabled(markup,"Set Primary"),false);
  assert.match(deviceMarkup({...model,nickName:""}),/<h3>Samsung Galaxy S23<\/h3>/);
  const css=readFileSync("src/pages/AdminPanel.css","utf8");
  assert.match(css,/\.device-model, \.device-model-code, \.device-system \{ overflow-wrap: anywhere/);
});
