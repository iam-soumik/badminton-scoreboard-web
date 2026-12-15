import test from "node:test";
import assert from "node:assert/strict";
import { makeBuild, assertProductionEnvironment } from "../../buildVersion.mjs";
import { availableBuild, validBuild } from "./appVersion.js";
import { createVersionChecker, confirmUpdate, UPDATE_THROTTLE_MS } from "./versionChecker.js";
import { createUpdateGate, deviceUpdatePolicy, scoreboardUpdateReason, displayUpdateReason } from "./updateSafety.js";
import { createRecoveryJournal, inspectRecoveryForUpdate } from "./durableRecovery.js";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const projectId = "badminton-tournament-nasibpur";
const current = makeBuild({ version: "0.9.0", production: true, projectId, commit: "a".repeat(40) });
const newer = makeBuild({ version: "0.9.0", production: true, projectId, commit: current.commit });
const response = build => ({ ok: true, headers: { get: () => "application/json" }, text: async () => JSON.stringify(build) });
const base = "https://example.test/scoreboard/";
const fixture = ({ fetcher = async () => response(newer), ...overrides } = {}) => createVersionChecker({ current, baseUrl: base, fetcher, ...overrides });

test("Phase 9 builds with the same release and commit get distinct immutable identities", () => {
  assert.ok(validBuild(current)); assert.ok(validBuild(newer)); assert.notEqual(current.buildId, newer.buildId);
  const dirtyInput = { version: current.version, production: true, projectId, commit: current.commit, dirty: true, now: () => new Date(current.builtAt) };
  const dirtyA = makeBuild(dirtyInput), dirtyB = makeBuild(dirtyInput);
  assert.ok(validBuild(dirtyA)); assert.equal(dirtyA.dirty, true); assert.notEqual(dirtyA.buildId, dirtyB.buildId);
  assert.equal(availableBuild(current, current), null); assert.equal(availableBuild(current, newer), newer);
  assert.throws(() => availableBuild(current, { ...current, version: "0.8.0" }));
  assert.equal(availableBuild(newer, { ...current, version: "0.8.0" }).buildId, current.buildId);
});
test("development metadata cannot trigger update checks", async () => {
  const dev = makeBuild({ version: "0.9.0", production: false, projectId });
  assert.equal(validBuild(dev), false);
  assert.equal((await fixture({ current: dev, fetcher: () => assert.fail("dev request") }).check()).status, "development");
});
test("production builder rejects either emulator flag, wrong project and nonproduction mode", () => {
  const input = { mode: "production", isProduction: true, projectId, env: {} };
  assert.doesNotThrow(() => assertProductionEnvironment(input));
  for (const other of [{ env: { VITE_USE_FIREBASE_EMULATOR: "true" } }, { env: { VITE_USE_FIREBASE_TEST_EMULATOR: "true" } }, { mode: "development" }, { isProduction: false }, { projectId: "demo-test" }]) assert.throws(() => assertProductionEnvironment({ ...input, ...other }));
});
test("checker requests a same-origin static manifest without cache and reports current", async () => {
  const results = []; const checker = fixture({ publish: value => results.push(value), fetcher: async (url, options) => {
    assert.equal(new URL(url).pathname, "/scoreboard/version.json"); assert.equal(new URL(url).origin, new URL(base).origin);
    assert.equal(options.cache, "no-store"); assert.equal(options.credentials, "same-origin"); return response(current);
  } });
  assert.equal((await checker.check()).status, "current"); assert.deepEqual(results.map(x => x.status), ["checking", "current"]);
});
test("same release/different build and older deployed release are both available", async () => {
  for (const candidate of [newer, { ...newer, version: "0.8.0" }]) assert.deepEqual(await fixture({ fetcher: async () => response(candidate) }).check(), { status: "available", candidate });
});
test("offline skips all HTTP requests", async () => {
  assert.equal((await fixture({ online: () => false, fetcher: () => assert.fail("offline request") }).check()).status, "offline");
});
for (const [name, fetcher] of [
  ["wrong project", async () => response({ ...newer, projectId: "wrong" })],
  ["invalid metadata", async () => response({ version: "0.9.0" })],
  ["SPA HTML rewrite instead of manifest", async () => ({ ...response(newer), headers: { get: () => "text/html" } })],
  ["HTTP error", async () => ({ ok: false })],
  ["network failure", async () => { throw Error("offline"); }],
  ["synchronous failure", () => { throw Error("failure"); }],
  ["malformed JSON", async () => ({ ...response(newer), text: async () => "{" })],
]) test(`manifest ${name} fails safely and allows retry`, async () => {
  const checker = fixture({ fetcher }); assert.equal((await checker.check()).status, "unavailable"); assert.equal((await checker.check({ force: true })).status, "unavailable");
});
test("startup/focus/online check dedup and throttle; manual and confirmed checks are bounded", async () => {
  let time = 10, calls = 0, complete;
  const checker = fixture({ now: () => time, fetcher: () => { calls++; return new Promise(resolve => { complete = resolve; }); } });
  const first = checker.check(); assert.equal(checker.check(), first); await Promise.resolve(); complete(response(newer)); await first;
  assert.equal(calls, 1); assert.equal((await checker.check()).status, "throttled");
  time += 5000; const second = checker.check({ manual: true }); await Promise.resolve(); complete(response(newer)); await second;
  time += UPDATE_THROTTLE_MS; const third = checker.check(); await Promise.resolve(); complete(response(newer)); await third;
  const fourth = checker.check({ force: true }); await Promise.resolve(); complete(response(current)); assert.equal((await fourth).status, "current"); assert.equal(calls, 4);
});
test("check timeout is recoverable and never navigates", async () => {
  const checker = fixture({ timeout: 5, fetcher: (_, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error("timeout")))) });
  assert.equal((await checker.check()).status, "unavailable");
});
test("a confirmation waits for an existing check then makes a fresh verification request", async () => {
  let finish, count = 0;
  const checker = fixture({ fetcher: () => { count++; return count === 1 ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(response(current)); } });
  const first = checker.check(); const force = checker.check({ force: true });
  await Promise.resolve(); finish(response(newer)); await first;
  assert.equal((await force).status, "current"); assert.equal(count, 2);
});
test("actual notice renders both versions and Later, disables dangerous update and respects dismissal", () => {
  const code = transformSync(readFileSync(new URL("../components/VersionManager.jsx", import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs", define: { "import.meta.env.BASE_URL": '"/"' } }).code;
  const require = createRequire(new URL("../components/VersionManager.jsx", import.meta.url)); const module = { exports: {} };
  new Function("require", "module", "exports", code)(require, module, module.exports);
  const Notice = module.exports.VersionNotice;
  const props = { candidate: newer, current, busy: false, reason: "Live match" };
  const html = renderToStaticMarkup(createElement(Notice, props));
  assert.match(html, new RegExp(current.buildId.slice(0, 8))); assert.match(html, new RegExp(newer.buildId.slice(0, 8))); assert.match(html, /disabled=""[^>]*>Update now/); assert.match(html, /Live match/); assert.match(html, />Later</);
  assert.equal(renderToStaticMarkup(createElement(Notice, { ...props, dismissed: newer.buildId })), "");
  assert.doesNotMatch(renderToStaticMarkup(createElement(Notice, { ...props, reason: "" })), /disabled=""/);
});
const confirmed = (overrides = {}) => confirmUpdate({ expected: newer, gate: () => "", inspectRecovery: async () => "", check: async () => ({ status: "available", candidate: newer }), confirmed: true, navigate: () => {}, ...overrides });
test("no automatic navigation and cancelled explicit confirmation stays put", async () => {
  await fixture().check(); assert.equal((await confirmed({ confirmed: false, navigate: () => assert.fail("reload"), check: () => assert.fail("check") })).updated, false);
});
test("explicit confirmation rechecks manifest and durable storage before navigation", async () => {
  const order = []; const result = await confirmed({ gate: () => { order.push("gate"); return ""; }, check: async options => { assert.equal(options.force, true); order.push("manifest"); return { status: "available", candidate: newer }; }, inspectRecovery: async () => { order.push("storage"); return ""; }, navigate: () => order.push("navigate") });
  assert.equal(result.updated, true); assert.deepEqual(order, ["gate", "manifest", "storage", "gate", "navigate"]);
});
test("safety can change during verification; immediate final gate blocks reload", async () => {
  let reason = ""; const result = await confirmed({ gate: () => reason, inspectRecovery: async () => { reason = "Match just started"; return ""; }, navigate: () => assert.fail("reload") });
  assert.equal(result.reason, "Match just started");
});
for (const [label, overrides] of [
  ["initial unsafe state", { gate: () => "blocked" }], ["manifest changed", { check: async () => ({ status: "available", candidate: current }) }],
  ["unavailable redeploy", { check: async () => ({ status: "unavailable" }) }], ["unresolved recovery", { inspectRecovery: async () => "unresolved" }],
  ["storage exception", { inspectRecovery: async () => { throw Error("denied"); } }],
]) test(`explicit update blocked by ${label}`, async () => assert.equal((await confirmed({ ...overrides, navigate: () => assert.fail("reload") })).updated, false));
test("asset retry of same build is allowed only with verification and explicit confirmation", async () => {
  let nav = 0; const options = { expected: null, check: async () => ({ status: "current" }), navigate: () => nav++ };
  assert.equal((await confirmed(options)).updated, false); assert.equal((await confirmed({ ...options, allowSame: true })).updated, true); assert.equal(nav, 1);
});
const primary = { mode: "primary", _serverVerified: true, authorityTournamentId: "a", primaryAssignmentEpoch: 2, lastPulledAuthorityEpoch: 2, manualPullConfirmedEpoch: 2 };
const ready = { device: primary, activeTournament: { id: "a", _serverVerified: true }, recoveryLoaded: true, localSaveStatus: "saved", liveVerified: true, hydrated: true, primaryReady: true, pullStatus: "confirmed", game: { matchStatus: "idle" }, syncStatus: "synced", queueStatus: "synced", resultSyncStatus: "none" };
test("server-verified idle Primary and acknowledged finished match may update", () => {
  assert.equal(scoreboardUpdateReason(ready), ""); assert.equal(scoreboardUpdateReason({ ...ready, game: { matchStatus: "finished", matchFinished: true }, resultSyncStatus: "saved" }), "");
});
for (const [label, changes] of [
  ["live game", { game: { matchStatus: "live" } }], ["paused game", { game: { matchStatus: "paused" } }], ["unknown match", { game: {} }],
  ["pending sync", { queueStatus: "syncing" }], ["failed sync", { syncStatus: "failed" }], ["pending result", { resultSyncStatus: "pending" }],
  ["failed result", { resultSyncStatus: "failed" }], ["unacknowledged finished game", { game: { matchStatus: "finished", matchFinished: true } }],
  ["pending deletion", { resultDeletePending: true }], ["failed deletion", { resultSyncStatus: "delete-failed" }], ["recompletion", { resultSyncStatus: "deleted" }],
  ["in-flight result", { resultInFlight: true }], ["mandatory Pull", { pullStatus: "required" }], ["confirmation", { primaryPullStage: "confirm" }],
  ["authority conflict", { authorityConflict: true }], ["durable recovery conflict", { blockedRecovery: true }], ["pending durable recovery", { recoveryPending: true }],
  ["unsaved journal", { localSaveStatus: "saving" }], ["storage failed", { localSaveStatus: "failed" }], ["cached live state", { liveVerified: false }],
  ["unknown tournament", { activeTournament: undefined }], ["cached tournament", { activeTournament: { id: "a", _serverVerified: false } }],
]) test(`Primary update blocked: ${label}`, () => assert.ok(scoreboardUpdateReason({ ...ready, ...changes })));
test("passive Standby can update without live state or Phase 7 subscription; recovery remains protected", () => {
  const state = { device: { mode: "standby" }, passiveStandby: true, recoveryLoaded: true, activeTournament: ready.activeTournament, game: { matchStatus: "live" }, localSaveStatus: "saved" };
  assert.equal(scoreboardUpdateReason(state), ""); assert.ok(scoreboardUpdateReason({ ...state, recoveryPending: true })); assert.ok(scoreboardUpdateReason({ ...state, recoveryLoaded: false }));
});
test("Active and Projector must have verified display state; audio and paused play block", () => {
  const state = { activeTournament: ready.activeTournament, syncStatus: "connected", game: { matchStatus: "idle" }, audioBusy: false };
  assert.equal(displayUpdateReason(state), ""); for (const change of [{ audioBusy: true }, { game: { matchStatus: "paused" } }, { game: { matchStatus: "live" } }, { syncStatus: "cached" }, { tournamentError: "permission-denied" }]) assert.ok(displayUpdateReason({ ...state, ...change }));
  assert.equal(scoreboardUpdateReason({ ...ready, device: { mode: "active" } }), "");
});
test("device policy blocks unverified assignment, incomplete Pull, management screens and unknown mode", () => {
  const input = { device: primary, deviceReady: true, tabGranted: true, screen: "scoreboard", online: true };
  assert.deepEqual(deviceUpdatePolicy(input), { requireMatch: true });
  for (const changes of [{ device: { ...primary, requiresManualPull: true } }, { device: { ...primary, _serverVerified: false } }, { device: { ...primary, mode: "new" } }, { tabGranted: false }, { screen: "admin" }, { online: false }]) assert.ok(deviceUpdatePolicy({ ...input, ...changes }).reason);
  assert.deepEqual(deviceUpdatePolicy({ ...input, device: { mode: "standby", _serverVerified: true }, screen: "menu" }), {});
  assert.ok(deviceUpdatePolicy({ ...input, device: { mode: "standby", _serverVerified: true }, screen: "admin" }).reason);
});
test("global gate fails closed until auth/device/match state verified; mutation lease survives route changes", () => {
  const gate = createUpdateGate(); assert.ok(gate.reason()); gate.set("auth", 1, () => "authorized"); assert.ok(gate.reason());
  gate.set("device", 2, () => ({ requireMatch: true })); assert.ok(gate.reason()); gate.set("match", 3, () => ""); assert.ok(gate.reason()); gate.set("tournament", 5, () => ""); assert.equal(gate.reason(), "");
  const stop = gate.begin("authority transfer"); gate.remove("match", 3); gate.set("device", 4, () => ({})); assert.match(gate.reason(), /authority transfer/); stop(); assert.equal(gate.reason(), "");
  gate.remove("device", 2); assert.equal(gate.reason(), ""); gate.remove("device", 4); assert.ok(gate.reason());
});
test("login safe only with verified auth, network, audio and local storage", () => {
  let online = true, audio = false, local = ""; const gate = createUpdateGate({ online: () => online, audioBusy: () => audio, localReason: () => local });
  gate.set("auth", 1, () => "login"); assert.equal(gate.reason(), ""); audio = true; assert.ok(gate.reason()); audio = false; local = "pending"; assert.equal(gate.reason(), "pending"); online = false; assert.match(gate.reason(), /Reconnect/);
});
test("global durable scan is read-only across records and blocks malformed or pending data", async () => {
  const clean = { schema: 1, game: ready.game }; let records = [clean], reads = 0;
  const storage = { all: async () => { reads++; return records; }, delete: () => assert.fail(), put: () => assert.fail() };
  assert.equal(await inspectRecoveryForUpdate(storage, () => ""), "");
  for (const pending of [{ ...clean, pendingLive: true }, { ...clean, inFlight: "token" }, { ...clean, resultOperation: {} }, { schema: 42 }]) { records = [clean, pending]; assert.ok(await inspectRecoveryForUpdate(storage, () => "")); }
  assert.equal(reads, 5); assert.equal(await inspectRecoveryForUpdate(storage, () => "dirty"), "dirty"); assert.equal(reads, 5);
});
test("journal interlock uses actual dirty/inflight/failed durability, without mutation", async () => {
  let finish; const journal = createRecoveryJournal({ projectId, userId: "u", deviceId: "d", tournamentId: "a" }, { storage: { put: () => new Promise(resolve => { finish = resolve; }) } });
  journal.initialize(ready.game, 2, ready.game, true); assert.equal(journal.updateBlocked(), true); finish(); await journal.flush(); assert.equal(journal.updateBlocked(), false);
  journal.capture({ ...ready.game, revision: 1 }); assert.equal(journal.updateBlocked(), true); finish(); await journal.flush(); assert.equal(journal.updateBlocked(), true);
});
