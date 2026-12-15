import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as audioManagement from "./audioManagement.js";
import { createVoicePreference } from "./voicePreference.js";

// Execute the actual hook source with isolated browser/Firebase dependencies.
// Never query the application's live Firestore project during a test.
function loadHook(hooks = react, options = {}) {
  const source = readFileSync(new URL("./useMatchAudio.js", import.meta.url), "utf8");
  const { code } = transformSync(source, { format: "cjs", loader: "js" });
  const module = { exports: {} };
  const require = createRequire(import.meta.url);
  let reads = 0;
  new Function("require", "module", "exports", "navigator", "window", code)(name => {
    if (name === "react") return hooks;
    if (name === "firebase/firestore") return { getDocFromServer: async ref => { reads++; if (options.read) return options.read(ref); throw new Error("Unexpected server read"); } };
    if (name === "./tournament") return { tournamentLiveDoc: id => id };
    if (name === "./audioManagement") return audioManagement;
    if (name === "./speak") return { createSpeechOutput: callbacks => { options.onOutputCreated?.(callbacks); return options.output || { play() {}, cancel() {} }; } };
    if (name === "./device") return { getDeviceId: () => "device-1" };
    return require(name);
  }, module, module.exports, { onLine: true }, options.window);
  return { useMatchAudio: module.exports.useMatchAudio, get reads() { return reads; } };
}

const device = { mode: "projector", _serverVerified: true };
const gameState = { tournamentMatchNumber: 1, prematch: { matchId: "final-1" }, preparationSessionId: "prep-1" };
const assignment = tournamentId => ({ tournamentId, scope: audioManagement.audioScope(gameState), deviceId: "device-1", mode: "projector", revision: 1 });
const snapshot = (id, metadata = {}) => ({ metadata: { fromCache: false, hasPendingWrites: false, ...metadata }, data: () => ({ gameState, audioAssignment: assignment(id) }) });

for (const tournamentId of [undefined, null, "tournament-a"]) {
  test(`audio hook mounts safely before the first snapshot (tournament: ${tournamentId})`, () => {
    const hook = loadHook();
    function Screen() {
      const primary = hook.useMatchAudio({ tournamentId, device: { mode: "primary", _serverVerified: true }, blocked: true, expectedScope: null });
      const projector = hook.useMatchAudio({ tournamentId, device });
      assert.equal(primary.selected, false);
      assert.equal(projector.selected, false);
      return react.createElement("p", null, "Audio muted");
    }
    assert.match(renderToStaticMarkup(react.createElement(Screen)), /Audio muted/);
    assert.equal(hook.reads, 0);
  });
}

// Preserve hook state across renders while directly simulating listener input.
function setup() {
  const state = []; let cursor = 0;
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial; return [state[i], value => { state[i] = typeof value === "function" ? value(state[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i]; },
    useCallback(fn) { return fn; },
    useEffect() {},
  };
  const hook = loadHook(hooks);
  return { render(tournamentId, currentDevice = device) { cursor = 0; return hook.useMatchAudio({ tournamentId, device: currentDevice }); }, get reads() { return hook.reads; } };
}

test("audio stays muted through tournament loading, activates only on a verified matching snapshot, and resets on invalidation", async () => {
  const f = setup();
  let audio = f.render(undefined);
  await audio.initialize();
  assert.equal(f.reads, 0);
  audio.receive(snapshot(undefined), undefined);
  assert.equal(f.render(undefined).selected, false);
  audio = f.render("tournament-a");
  assert.equal(audio.selected, false);
  audio.receive(snapshot("tournament-a"), "tournament-a");
  audio = f.render("tournament-a");
  assert.equal(audio.selected, true);
  audio.invalidate();
  assert.equal(f.render(undefined).selected, false);
  assert.equal(f.render("tournament-a").selected, false);
});

test("audio remains muted on tournament switches, stale snapshots, pending writes, cached data and unverified devices", () => {
  const f = setup();
  let audio = f.render("tournament-a");
  audio.receive(snapshot("tournament-a"), "tournament-a");
  assert.equal(f.render("tournament-a").selected, true);
  assert.equal(f.render("tournament-b").selected, false);
  audio = f.render("tournament-b");
  audio.receive(snapshot("tournament-a"), "tournament-a");
  assert.equal(f.render("tournament-b").selected, false);
  audio.receive(snapshot("tournament-b", { hasPendingWrites: true }), "tournament-b");
  assert.equal(f.render("tournament-b").selected, false);
  audio.receive(snapshot("tournament-b", { fromCache: true }), "tournament-b");
  assert.equal(f.render("tournament-b").selected, false);
  audio.receive(snapshot("tournament-b"), "tournament-b");
  assert.equal(f.render("tournament-b", { ...device, _serverVerified: false }).selected, false);
  assert.equal(f.render("tournament-b").selected, true);
  assert.equal(f.reads, 0);
});

// Run the actual hook's committed effects as well as its controller and manual
// authorization flow, with only browser playback and server I/O substituted.
function previewFixture() {
  const slots = [], effects = [], spoken = [], spokenVoices = [];
  let cursor = 0, nextEffects = [], busy = false, readOverride, server, outputCallbacks;
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useCallback(fn) { cursor++; return fn; },
    useEffect(fn, dependencies) {
      const i = cursor++, old = effects[i];
      if (!old || dependencies.some((d, j) => !Object.is(d, old.dependencies[j]))) nextEffects.push(() => {
        old?.cleanup?.(); effects[i] = { dependencies, cleanup: fn() };
      });
    },
  };
  const preference = createVoicePreference({ getStorage: () => undefined, getSynthesis: () => ({ getVoices: () => [{ voiceURI: "test-local", name: "Test voice", lang: "en-IN", localService: true }] }) });
  const output = { play: text => { spoken.push(text); spokenVoices.push(preference.resolve()?.voiceURI); busy = true; }, cancel: () => { busy = false; }, isBusy: () => busy, voicePreference: preference };
  const hook = loadHook(hooks, { output, onOutputCreated: callbacks => { outputCallbacks = callbacks; }, read: () => readOverride ? readOverride() : server,
    window: { addEventListener() {}, removeEventListener() {}, speechSynthesis: { resume() {} } } });
  const id = "tournament-a";
  const f = {
    spoken, spokenVoices, output, get reads() { return hook.reads; }, finish: () => { busy = false; }, get busy() { return busy; },
    playbackBlocked() { busy = false; outputCallbacks.onPlaybackBlocked(); outputCallbacks.onError("Browser blocked audio playback. Please initialize audio again."); return f.render(); },
    render(currentDevice = device) { cursor = 0; nextEffects = []; const result = hook.useMatchAudio({ tournamentId: id, device: currentDevice, publicView: true }); for (const commit of nextEffects) commit(); return result; },
    snapshot(revision, assignmentOverride = assignment(id)) {
      return { metadata: { fromCache: false, hasPendingWrites: false }, data: () => ({ revision, gameState: { ...gameState, revision, latestAnnouncement: { revision, key: `rally-${revision}`, timestamp: Date.now(), text: `Rally ${revision}` } }, audioAssignment: assignmentOverride }) };
    },
    server(snap) { server = snap; },
    deliver(snap) { server = snap; f.render().receive(snap, id); return f.render(); },
    deferRead() { let resolve; const deferred = new Promise(done => { resolve = done; }); readOverride = () => deferred; return snap => { readOverride = undefined; resolve(snap); }; },
    cleanup() { for (const effect of effects) effect?.cleanup?.(); },
    async initialize(snap = f.snapshot(1)) {
      const old = globalThis.SpeechSynthesisUtterance;
      globalThis.SpeechSynthesisUtterance = class {};
      try { await f.deliver(snap).initialize(); return f.render(); }
      finally { if (old === undefined) delete globalThis.SpeechSynthesisUtterance; else globalThis.SpeechSynthesisUtterance = old; }
    },
  };
  return f;
}

test("10D Test Audio uses the existing one-time server read, sample text and confirmed assignment, never on a muted device", async () => {
  const f = previewFixture();
  try {
    await f.render().test();
    assert.equal(f.reads, 0);
    const selected = f.deliver(f.snapshot(1));
    assert.equal(selected.selected, true);
    await selected.test();
    assert.equal(f.reads, 0);
    assert.equal(selected.voicePreference.select("test-local"), true);
    assert.equal(f.reads, 0);
    assert.equal(f.spoken.length, 0);
    let audio = await f.initialize();
    assert.equal(audio.initialized, true);
    assert.deepEqual(f.spoken, ["Audio initialized."]);
    assert.equal(f.reads, 1);
    f.finish();
    audio = f.render();
    assert.equal(audio.voicePreference, f.output.voicePreference);
    await audio.test();
    assert.deepEqual(f.spoken, ["Audio initialized.", "This is an audio test."]);
    assert.deepEqual(f.spokenVoices, ["test-local", "test-local"]);
    assert.equal(f.reads, 2);
    f.finish();
    audio = f.deliver(f.snapshot(1)); // no duplicate event after preview
    assert.equal(f.spoken.length, 2);
    await f.render({ ...device, mode: "standby" }).test();
    assert.equal(f.reads, 2);
  } finally { f.cleanup(); }
});

test("10D busy speech skips preview without a read; a rally arriving during preview verification is not interrupted", async () => {
  const f = previewFixture();
  try {
    let audio = await f.initialize();
    await audio.test(); // initialization speech still busy
    assert.equal(f.reads, 1);
    assert.equal(f.busy, true);
    assert.match(f.render().error, /Wait until/);
    f.finish();
    const release = f.deferRead();
    const preview = f.render().test();
    const next = f.snapshot(2);
    f.deliver(next); // real controller speaks fresh rally while verification is pending
    assert.equal(f.spoken.at(-1), "Rally 2");
    assert.equal(f.busy, true);
    release(next);
    await preview;
    assert.equal(f.reads, 2);
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 2"]);
    assert.equal(f.busy, true);
  } finally { f.cleanup(); }
});

test("10D preview seeing a newer server revision does not baseline away a rally before the listener delivers it", async () => {
  const f = previewFixture();
  try {
    await f.initialize(); f.finish();
    const next = f.snapshot(2);
    f.server(next);
    await f.render().test();
    assert.equal(f.spoken.length, 1);
    assert.equal(f.reads, 2);
    f.deliver(next);
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 2"]);
  } finally { f.cleanup(); }
});

test("10D preview rechecks fresh server assignment, never speaks after revocation, and does not rearm from stale state", async () => {
  const f = previewFixture();
  try {
    await f.initialize(); f.finish();
    const revoked = f.snapshot(1, { ...assignment("tournament-a"), deviceId: "other", revision: 2 });
    f.server(revoked);
    await f.render().test();
    assert.match(f.render().error, /no longer authorized/);
    assert.deepEqual(f.spoken, ["Audio initialized."]);
    assert.equal(f.reads, 2);
    await f.deliver(revoked).test();
    assert.equal(f.reads, 2);
  } finally { f.cleanup(); }
});

test("10D reassigned uninitialized device recognizes assignment without speaking or reading; initialization announces no score and only future rallies play", async () => {
  const f = previewFixture();
  try {
    const self = assignment("tournament-a");
    const other = { ...self, deviceId: "other" };
    const reassigned = { ...self, revision: 2 };
    assert.equal(f.deliver(f.snapshot(5, other)).selected, false);
    const audio = f.deliver(f.snapshot(6, reassigned));
    assert.equal(audio.selected, true);
    assert.equal(audio.initialized, false);
    assert.equal(f.reads, 0);
    assert.deepEqual(f.spoken, []);
    await audio.test();
    assert.equal(f.reads, 0);
    const latest = f.snapshot(7, reassigned);
    f.deliver(latest);
    assert.deepEqual(f.spoken, []);
    assert.equal((await f.initialize(latest)).initialized, true);
    assert.deepEqual(f.spoken, ["Audio initialized."]);
    assert.equal(f.reads, 1);
    f.deliver(latest);
    assert.equal(f.spoken.length, 1);
    f.finish();
    f.deliver(f.snapshot(8, reassigned));
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 8"]);
    assert.equal(f.reads, 1);
  } finally { f.cleanup(); }
});

test("10D transfer away cancels and returning to an initialized device silently baselines, without reinitialization or extra reads", async () => {
  const f = previewFixture();
  try {
    const self = assignment("tournament-a");
    await f.initialize(); f.finish();
    f.deliver(f.snapshot(2));
    assert.equal(f.busy, true);
    const muted = f.deliver(f.snapshot(2, { ...self, deviceId: "other", revision: 2 }));
    assert.equal(muted.selected, false);
    assert.equal(muted.initialized, true);
    assert.equal(f.busy, false);
    f.deliver(f.snapshot(3, { ...self, deviceId: "other", revision: 2 }));
    const returned = { ...self, revision: 3 };
    const audio = f.deliver(f.snapshot(4, returned));
    assert.equal(audio.selected, true);
    assert.equal(audio.initialized, true);
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 2"]);
    await audio.initialize(); // defensive guard against unnecessary reinitialization
    assert.equal(f.reads, 1);
    f.deliver(f.snapshot(4, returned));
    f.deliver(f.snapshot(5, returned));
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 2", "Rally 5"]);
    assert.equal(f.reads, 1);
  } finally { f.cleanup(); }
});

test("10D autoplay refusal requires another user initialization without losing assignment, replaying or automatic verification", async () => {
  const f = previewFixture();
  try {
    await f.initialize();
    const blocked = f.playbackBlocked();
    assert.equal(blocked.selected, true);
    assert.equal(blocked.initialized, false);
    assert.match(blocked.error, /Please initialize audio again/);
    const next = f.snapshot(2);
    f.deliver(next);
    assert.equal(f.reads, 1);
    assert.deepEqual(f.spoken, ["Audio initialized."]); // attempted, not necessarily audible
    assert.equal((await f.initialize(next)).initialized, true);
    assert.deepEqual(f.spoken, ["Audio initialized.", "Audio initialized."]);
    f.deliver(next);
    f.finish();
    f.deliver(f.snapshot(3));
    assert.deepEqual(f.spoken, ["Audio initialized.", "Audio initialized.", "Rally 3"]);
    assert.equal(f.reads, 2);
  } finally { f.cleanup(); }
});

test("10D initialization cannot speak after assignment is revoked while the existing verification read is pending", async () => {
  const f = previewFixture();
  try {
    const release = f.deferRead();
    const initialization = f.initialize(f.snapshot(5));
    const revoked = f.snapshot(5, { ...assignment("tournament-a"), deviceId: "other", revision: 2 });
    f.deliver(revoked);
    release(revoked);
    const audio = await initialization;
    assert.equal(audio.selected, false);
    assert.equal(audio.initialized, false);
    assert.deepEqual(f.spoken, []);
    assert.equal(f.reads, 1);
  } finally { f.cleanup(); }
});
