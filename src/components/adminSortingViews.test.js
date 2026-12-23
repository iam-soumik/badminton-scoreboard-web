import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as audioPanel from "../utils/audioPanelState.js";
import { audioScope } from "../utils/audioManagement.js";
import * as accounts from "../utils/deviceAccountIdentity.js";
import * as sorting from "../utils/adminSorting.js";
import * as accountPolicy from "../utils/accountPolicy.js";
import * as utility from "../utils/utility.js";

const require = createRequire(import.meta.url);
const empty = () => null;
const from = (relative, dependencies = {}) => {
  const { code } = transformSync(readFileSync(new URL(relative, import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    if (name in dependencies) return dependencies[name];
    // No real Firebase imports are allowed through this presentation harness.
    assert.doesNotMatch(name, /firebase/);
    return require(name);
  }, module, module.exports);
  return module.exports.default;
};
const render = (component, props) => renderToStaticMarkup(react.createElement(component, props));
const NOW = 1_800_000_000_000;
const recent = age => NOW - age;
const isOnline = heartbeat => sorting.timestampMillis(heartbeat) !== null && NOW - sorting.timestampMillis(heartbeat) < 120000;
const identity = from("./DeviceAccountIdentity.jsx");
const icon = from("./UiIcon.jsx");
const card = from("./AdminDeviceCard.jsx", { "./UiIcon": icon, "./DeviceAccountIdentity": identity, "../utils/deviceAccountIdentity": accounts, "../utils/adminSorting.js": sorting });
const cleanup = from("./LegacyAudioCleanup.jsx");
const authority = { deviceId: "primary", epoch: 1, tournamentId: "t" };
const devices = Object.freeze([
  Object.freeze({ id: "offline", mode: "standby", systemName: "Offline phone", userId: "ref", lastHeartbeat: recent(500000) }),
  Object.freeze({ id: "projector-old", mode: "projector", systemName: "Stale projector", lastHeartbeat: recent(900000) }),
  Object.freeze({ id: "active", mode: "active", systemName: "Active phone", userId: "ref", lastHeartbeat: recent(1000) }),
  Object.freeze({ id: "primary", mode: "primary", systemName: "Primary phone", userId: "ref", permissions: ["referee"], authorityTournamentId: "t", authorityEpoch: 1, requiresManualPull: true, lastHeartbeat: recent(400000) }),
  Object.freeze({ id: "projector-new", mode: "projector", systemName: "Recent projector", lastHeartbeat: recent(2000) }),
  Object.freeze({ id: "disabled", mode: "standby", systemName: "Disabled phone", userId: "disabled", lastHeartbeat: recent(2) }),
]);
const directory = Object.freeze([{ uid: "ref", displayName: "Referee name", email: "ref@example.test", roles: ["referee"] }, { uid: "disabled", disabled: true, displayName: "Disabled name", roles: ["viewer"] }]);
const localDevice = { userId: "admin", permissions: ["admin"], _serverVerified: true };
const gameState = { matchStatus: "paused", prematch: { matchId: "QF1" } };
const live = { verified: true, tournamentId: "t", verifiedAt: NOW, data: { authority, gameState, audioAssignment: { tournamentId: "t", deviceId: "projector-old", mode: "projector", scope: audioScope(gameState) } } };

function noIO() {
  const calls = [];
  const forbid = name => (...args) => { calls.push([name, args]); throw new Error(`Unexpected operation during sorting/render: ${name}`); };
  return { calls, forbid, firestore: Object.fromEntries(["collection", "doc", "onSnapshot", "query", "where", "getDocFromServer", "getDocsFromServer", "runTransaction", "updateDoc", "serverTimestamp"].map(name => [name, forbid(name)])) };
}

function seededReact(seeds) {
  let cursor = 0;
  return { ...react, useState(initial) {
    const slot = cursor++;
    return [Object.hasOwn(seeds, slot) ? seeds[slot] : typeof initial === "function" ? initial() : initial, () => { throw new Error("Unexpected render-time state mutation"); }];
  } };
}

test("10N cleanup identifies the stale owner without a second roster or remote controls", () => {
  const state = audioPanel.legacyAudioState({ activeTournament: { id: "t" }, devices, localDevice, uid: "admin", tabGranted: true, syncStatus: "connected", live });
  const html = render(cleanup, { state });
  assert.match(html, /Legacy audio assignment: Stale projector/);
  assert.doesNotMatch(html, /Recent projector|Assign audio|audio-reason|Test Audio/);
  assert.match(html, /Clear legacy audio assignment/);
  assert.equal(render(cleanup, { state: { ...state, verified: false } }), "");
});

test("10E actual Admin Devices route separates Projectors, preserves current Primary card controls, filters and reorders from changed existing device data without render-time Firebase operations", () => {
  const io = noIO();
  function panel(devicesInput, overrides = {}, tab = "Devices", device = localDevice) {
    const Component = from("../pages/AdminPanel.jsx", {
      react: seededReact({ 0: tab, 6: devicesInput, 7: NOW, 10: "connected", 11: live, ...overrides }),
      "./AdminPanel.css": {}, "./UserManagement": empty, "../components/DeleteConfirmation": empty, "../firebase/adminDeletion.js": { deleteDevice: io.forbid("deleteDevice"), deleteUser: io.forbid("deleteUser") }, "../components/AdminDeviceCard": card, "../components/LegacyAudioCleanup": cleanup, "../components/GuideHelp.js": empty,
      "../firebase/firebase": { db: {} }, "firebase/firestore": io.firestore, "../firebase/auth": { auth: { currentUser: { uid: "admin" } } },
      "../firebase/audioAssignment": { assignMatchAudio: io.forbid("assignMatchAudio") }, "../utils/device": { getDeviceId: () => "local" },
      "../utils/useAdminAccounts": { useAdminAccounts: () => ({ accounts: directory, verified: true }) },
      "../utils/tournament": { useActiveTournament: () => ({ id: "t", _serverVerified: true }), useActiveTournamentError: () => null, tournamentLiveDoc: io.forbid("tournamentLiveDoc") },
      "../utils/useUpdateGate": { useNavigationRisk() {}, protectUpdateOperation: io.forbid("protectUpdateOperation") }, "../components/ApplicationVersion": empty, "../components/TournamentReadiness": empty,
    });
    return render(Component, { device, tabGranted: true, permissions: { admin: true, approved: true }, navigate: io.forbid("navigate") });
  }
  const titles = html => [...html.matchAll(/<h3>([^<]+)<\/h3>/g)].map(match => match[1]);
  const html = panel(devices);
  assert.match(html, /Devices<.*Tournament<.*Readiness<.*Users<.*Security</);
  assert.doesNotMatch(html, />Audio<|Device-local|audio-reason/);
  assert.match(panel(devices, { 1: "no such device" }), /Clear legacy audio assignment/);
  for (const snapshot of [null, { ...live, verified: false }, { ...live, data: {} }]) {
    assert.doesNotMatch(panel(devices, { 11: snapshot }), /Clear legacy audio assignment/);
  }
  assert.doesNotMatch(panel(devices, {}, "Devices", { ...localDevice, permissions: ["viewer"] }), /Clear legacy audio assignment/);
  assert.match(panel(devices, {}, "Tournament"), /Manage tournaments/);
  assert.match(panel(devices, {}, "Security"), /Trusted account authorization/);
  assert.deepEqual(titles(html), ["Primary phone", "Active phone", "Offline phone", "Disabled phone", "Recent projector", "Stale projector"]);
  assert.match(html, /aria-label="Projector devices"/);
  assert.match(html, /Current Primary/);
  assert.match(html, /Assigned as Projector/);
  assert.deepEqual(titles(panel(devices, { 1: "REF@EXAMPLE.TEST", 3: "online" })), ["Active phone"]);
  assert.deepEqual(titles(panel(devices, { 2: "projector", 3: "offline" })), ["Stale projector"]);
  const updated = devices.map(d => d.id === "offline" ? { ...d, lastHeartbeat: recent(500) } : d);
  assert.deepEqual(titles(panel(updated)).slice(0, 3), ["Primary phone", "Offline phone", "Active phone"]);
  assert.deepEqual(titles(panel(devices)), titles(html));
  assert.deepEqual(io.calls, []);
});

test("10E actual Users route sorts pending and enabled accounts, orders associated devices, and retains search/status/role filter combinations without render reads", () => {
  const io = noIO();
  const accountsInput = [
    { uid: "other", displayName: "Offline user", roles: ["admin"], updatedAt: recent(1) },
    { uid: "disabled", disabled: true, roles: ["viewer"], updatedAt: recent(2) },
    { uid: "ref", roles: ["referee"], displayName: "Referee name", email: "ref@example.test" },
  ];
  const requests = [{ uid: "pending-old", status: "pending", requestedAt: recent(900000) }, { uid: "pending-new", status: "pending", requestedAt: recent(5000) }, { uid: "rejected", status: "rejected", reviewedAt: recent(9) }];
  function userPanel(seeds = {}) {
    const Component = from("../pages/UserManagement.jsx", { react: seededReact({ 0: requests, 1: true, ...seeds }),
      "./AccountScreens.css": {}, "firebase/firestore": io.firestore, "../firebase/firebase": { db: {} }, "../firebase/auth": { auth: { currentUser: { uid: "admin" } } },
      "../firebase/userManagement": { manageAccount: io.forbid("manageAccount") }, "../utils/accountPolicy": accountPolicy, "../utils/useUpdateGate": { useNavigationRisk() {}, protectUpdateOperation: io.forbid("protectUpdateOperation") } });
    return render(Component, { accountDirectory: { accounts: accountsInput, verified: true }, devices, isOnline, authority, ready: true });
  }
  const uids = html => [...html.matchAll(/<small>UID: ([^<]+)<\/small>/g)].map(match => match[1]);
  const html = userPanel();
  assert.deepEqual(uids(html), ["pending-new", "pending-old", "ref", "other", "disabled", "rejected"]);
  const userArea = html.slice(html.indexOf("UID: ref"), html.indexOf("UID: other"));
  assert.ok(userArea.indexOf("<small>active</small>") < userArea.indexOf("<small>primary</small>"));
  assert.ok(userArea.indexOf("<small>primary</small>") < userArea.indexOf("<small>offline</small>"));
  assert.deepEqual(uids(userPanel({ 2: "enabled", 3: "referee", 4: "REF@EXAMPLE.TEST" })), ["ref"]);
  assert.deepEqual(uids(userPanel({ 2: "pending" })), ["pending-new", "pending-old"]);
  assert.deepEqual(io.calls, []);
});

test("10E actual Tournament Management list reorders when existing active pointer changes, without a sorting-triggered tournament fetch or mutation", () => {
  const io = noIO();
  const tournaments = Object.freeze([{ id: "legacy", name: "Legacy" }, { id: "current", name: "Current", createdAt: recent(500000), teamCount: 8, firstRound: "QF" }, { id: "new", name: "New", updatedAt: recent(1), teamCount: 8, firstRound: "QF" }]);
  function screen(activeId) {
    const Component = from("../pages/TournamentManagementScreen.jsx", { react: seededReact({ 0: tournaments }),
      "../utils/tournament": { listTournaments: io.forbid("listTournaments"), setActiveTournament: io.forbid("setActiveTournament"), createTournament: io.forbid("createTournament"), updateTournament: io.forbid("updateTournament"), useActiveTournament: () => ({ id: activeId }) },
      "../utils/durableRecovery": { listRecoveryRecords: io.forbid("listRecoveryRecords"), unresolved: () => false }, "../utils/utility.js": utility,
      "../utils/adminSorting.js": sorting, "../utils/useUpdateGate": { useNavigationRisk() {}, protectUpdateOperation: io.forbid("protectUpdateOperation") } });
    return render(Component, { device: { role: "admin" }, tabGranted: true });
  }
  const names = html => [...html.matchAll(/<div class="team-name-registration">([^<]+)/g)].map(match => match[1].trim());
  assert.deepEqual(names(screen("current")), ["Current", "New", "Legacy"]);
  assert.deepEqual(names(screen("legacy")), ["Legacy", "New", "Current"]);
  assert.match(screen("new"), /New <strong>\(ACTIVE\)<\/strong>/);
  assert.deepEqual(io.calls, []);
});


test("10E destructive dialog displays one explicit confirmation with red Delete, Cancel, selected identity and activity", () => {
  const Dialog = from("./DeleteConfirmation.jsx");
  const selection = { kind:"device", name:"Hall phone", email:"viewer@test.invalid", details:"Mode: standby", activity:"15 Dec 2026, 4:35 PM" };
  const markup = render(Dialog, { selection, busy:false, onCancel(){}, onDelete(){} });
  assert.equal((markup.match(/<dialog\b/g)||[]).length,1);
  assert.match(markup,/Hall phone/); assert.match(markup,/viewer@test.invalid/); assert.match(markup,/15 Dec 2026, 4:35 PM/);
  assert.match(markup,/class="action-delete">Delete/); assert.match(markup,/>Cancel<\/button>/);
  const busyMarkup=render(Dialog,{selection:{...selection,kind:"user"},busy:true,onCancel(){},onDelete(){}});
  assert.match(busyMarkup,/disabled="">Cancel/); assert.match(busyMarkup,/disabled="">Deleting/); assert.match(busyMarkup,/Firebase Authentication account will remain/);
});

test("10E confirmation Cancel and Escape do not call Delete; explicit Delete is the only mutation callback", () => {
  const Dialog = from("./DeleteConfirmation.jsx", { react: { ...react, useRef: () => ({ current:null }), useEffect: () => {} } });
  let deleted=0, cancelled=0;
  const selection={kind:"user",name:"Viewer",email:"viewer@test.invalid",details:"Viewer",activity:"Last activity unavailable"};
  const props={selection,busy:false,onCancel(){cancelled++;},onDelete(){deleted++;}};
  const element=Dialog(props);
  const actions=element.props.children.at(-1).props.children;
  actions[0].props.onClick(); assert.equal(cancelled,1); assert.equal(deleted,0);
  let prevented=false;
  element.props.onCancel({preventDefault(){prevented=true;}});
  assert.equal(prevented,true); assert.equal(cancelled,2); assert.equal(deleted,0);
  actions[1].props.onClick(); assert.equal(deleted,1);
  const busy=Dialog({...props,busy:true});
  assert.ok(busy.props.children.at(-1).props.children.every(button=>button.props.disabled));
  busy.props.onCancel({preventDefault(){}});
  assert.equal(cancelled,2); assert.equal(deleted,1);
});

test("10E retired registration stays visible for review and deletion but has no assignment controls", () => {
  const retired={...devices[0],retired:true,retiredAt:recent(1000)};
  const html=render(card,{device:retired,ready:true,recentHeartbeat:true,onDelete() {},now:NOW});
  assert.match(html,/Registration closed/);
  assert.match(html,/Registration retired on/);
  assert.match(html,/class="action-delete">Delete Device/);
  assert.doesNotMatch(html,/Set Primary|Set Active|Set Projector|Edit nickname/);
  const opts={devices:[...devices,retired],identities:new Map(),search:"",modeFilter:"all",isOnline};
  assert.equal(sorting.selectDeviceGroups({...opts,onlineFilter:"retired"}).count,1);
});
