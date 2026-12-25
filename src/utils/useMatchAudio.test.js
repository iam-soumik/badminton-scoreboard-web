import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as audioManagement from "./audioManagement.js";
import { createAudioPreference } from "./audioPreference.js";
import { createVoicePreference } from "./voicePreference.js";

// Execute the actual hook source with isolated browser/Firebase dependencies.
// Never query the application's live Firestore project during a test.
const preferenceKey = 'badminton.audioEnabled:["demo-test","viewer","device-1"]';

function loadHook(hooks = react, options = {}) {
  const source = readFileSync(new URL("./useMatchAudio.js", import.meta.url), "utf8");
  const { code } = transformSync(source, { format: "cjs", loader: "js" });
  const module = { exports: {} };
  const require = createRequire(import.meta.url);
  let reads = 0; const local = options.local || new Map();
  const identity = { projectId: "demo-test", userId: "viewer", deviceId: "device-1" };
  new Function("require", "module", "exports", "navigator", "window", code)(name => {
    if (name === "react") return hooks;
    if (name === "firebase/firestore") return { getDocFromServer: async ref => { reads++; if (options.read) return options.read(ref); throw new Error("Unexpected server read"); } };
    if (name === "./tournament") return { tournamentLiveDoc: id => id };
    if (name === "./audioManagement") return audioManagement;
    if (name === "./audioPreference.js") return { createAudioPreference: () => createAudioPreference(identity, { storage: () => ({ getItem: k => local.get(k), setItem: (k,v) => local.set(k,v) }), eventTarget: options.window }) };
    if (name === "./speak") return { createSpeechOutput: callbacks => { options.onOutputCreated?.(callbacks); return options.output || { play() {}, cancel() {} }; } };
    if (name === "./device") return { getDeviceId: () => "device-1" };
    return require(name);
  }, module, module.exports, { onLine: true }, options.window);
  return { useMatchAudio: props => module.exports.useMatchAudio({ tabGranted: true, ...props }), get reads() { return reads; } };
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
  const hook = loadHook(hooks, { local: new Map([[preferenceKey, "on"]]) });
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
function previewFixture(initialPreference = "on") {
  const slots = [], effects = [], spoken = [], spokenVoices = [];
  let cursor = 0, nextEffects = [], busy = false, readOverride, server, outputCallbacks, onStarted;
  const oldUtterance = globalThis.SpeechSynthesisUtterance; globalThis.SpeechSynthesisUtterance = class {};
  const hooks = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }]; },
    useRef(initial) { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useCallback(fn, dependencies) { const i = cursor++; const old = slots[i]; if (!old || !dependencies || dependencies.some((d,j)=>!Object.is(d,old.dependencies[j]))) slots[i]={fn,dependencies}; return slots[i].fn; },
    useEffect(fn, dependencies) {
      const i = cursor++, old = effects[i];
      if (!old || !dependencies || dependencies.some((d, j) => !Object.is(d, old.dependencies[j]))) nextEffects.push(() => {
        old?.cleanup?.(); effects[i] = { dependencies, cleanup: fn() };
      });
    },
  };
  const preference = createVoicePreference({ getStorage: () => undefined, getSynthesis: () => ({ getVoices: () => [{ voiceURI: "test-local", name: "Test voice", lang: "en-IN", localService: true }] }) });
  const output = { play: (text, callbacks = {}) => { spoken.push(text); spokenVoices.push(preference.resolve()?.voiceURI); busy = true; onStarted = callbacks.onStarted; }, cancel: () => { busy = false; onStarted = undefined; }, cancelOwn: () => { busy = false; onStarted = undefined; }, isBusy: () => busy, voicePreference: preference };
  const local = new Map(initialPreference === null ? [] : [[preferenceKey, initialPreference]]), listeners = new Map();
  const browserWindow = {addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},speechSynthesis:{resume(){}}};
  const hook = loadHook(hooks, { local, output, onOutputCreated: callbacks => { outputCallbacks = callbacks; }, read: () => readOverride ? readOverride() : server,
    window: browserWindow });
  const id = "tournament-a";
  const f = {
    spoken, spokenVoices, output, get reads() { return hook.reads; }, finish: () => { busy = false; }, get busy() { return busy; },
    playbackBlocked() { busy = false; outputCallbacks.onPlaybackBlocked(); outputCallbacks.onError("Browser blocked audio playback. Tap to activate audio again."); return f.render(); },
    render(currentDevice = device, extra = {}) { cursor = 0; nextEffects = []; const result = hook.useMatchAudio({ tournamentId: id, device: currentDevice, publicView: true, ...extra }); for (const commit of nextEffects) commit(); return result; },
    snapshot(revision, assignmentOverride = assignment(id)) {
      return { metadata: { fromCache: false, hasPendingWrites: false }, data: () => ({ revision, gameState: { ...gameState, revision, latestAnnouncement: { revision, key: `rally-${revision}`, timestamp: Date.now(), text: `Rally ${revision}` } }, audioAssignment: assignmentOverride }) };
    },
    server(snap) { server = snap; },
    deliver(snap) { server = snap; f.render().receive(snap, id); return f.render(); },
    deferRead() { let resolve; const deferred = new Promise(done => { resolve = done; }); readOverride = () => deferred; return snap => { readOverride = undefined; resolve(snap); }; },
    cleanup() { for (const effect of effects) effect?.cleanup?.(); if (oldUtterance === undefined) delete globalThis.SpeechSynthesisUtterance; else globalThis.SpeechSynthesisUtterance = oldUtterance; },
    start() { onStarted?.(); return f.render(); },
    otherTab(on) { const key = preferenceKey; local.set(key,on?"on":"off"); for(const fn of listeners.get("storage")||[])fn({key}); return f.render(); },
    unsupported() { delete browserWindow.speechSynthesis; return f.render(); },
    async initialize(snap = f.snapshot(1)) {
      f.deliver(snap).initialize(); return f.start();
    },
  };
  return f;
}

test("10L fresh devices remain silent until explicitly enabled; no historical replay", () => {
  const f = previewFixture(null);
  try {
    let audio = f.deliver(f.snapshot(1));
    assert.equal(audio.enabled, false); assert.equal(audio.selected, false);
    audio.initialize(); audio.test(); f.deliver(f.snapshot(2));
    assert.deepEqual(f.spoken, []);
    f.render().toggle(); audio = f.render();
    assert.equal(audio.enabled, true); assert.equal(audio.activating, true);
    assert.equal(f.start().initialized, true); f.finish();
    f.deliver(f.snapshot(2)); f.deliver(f.snapshot(3));
    assert.deepEqual(f.spoken, ["Audio initialized.", "Rally 3"]);
    assert.equal(f.reads, 0);
  } finally {f.cleanup();}
});

test("10L Test Audio and voice selection are local, never play while muted or before activation", async () => {
  const f = previewFixture();
  try {
    f.render().test(); assert.equal(f.spoken.length,0);
    const audio = f.deliver(f.snapshot(1)); assert.equal(audio.selected,true);
    assert.equal(audio.voicePreference.select("test-local"),true);
    audio.initialize(); assert.equal(f.render().initialized,false); assert.equal(f.render().activating,true);
    assert.equal(f.start().initialized,true); f.finish();
    f.render().test(); assert.deepEqual(f.spoken,["Audio initialized.","This is a test announcement. Audio is working correctly."]);
    assert.deepEqual(f.spokenVoices,["test-local","test-local"]);
    f.finish(); f.deliver(f.snapshot(1)); assert.equal(f.spoken.length,2);
    f.render().toggle(); f.render().test(); assert.equal(f.spoken.length,2); assert.equal(f.reads,0);
  } finally {f.cleanup();}
});

test("10L busy speech skips preview; a rally arriving during manual score verification is not interrupted", async () => {
  const f=previewFixture();
  try {
    let audio=await f.initialize(); audio.test(); assert.match(f.render().error,/Wait until/); assert.equal(f.reads,0);
    f.finish(); const release=f.deferRead(); const manual=f.render().announce("Score");
    const next=f.snapshot(2); f.deliver(next); assert.equal(f.spoken.at(-1),"Rally 2"); release(f.snapshot(1)); await manual;
    assert.deepEqual(f.spoken,["Audio initialized.","Rally 2"]); assert.equal(f.reads,1);
  } finally {f.cleanup();}
});

test("10L explicit current-score verification seeing a newer revision cannot baseline away the listener rally", async () => {
  const f=previewFixture();
  try {
    await f.initialize(); f.finish(); const next=f.snapshot(2); f.server(next);
    await f.render().announce("Score"); assert.equal(f.spoken.length,1); assert.equal(f.reads,1);
    f.deliver(next); assert.deepEqual(f.spoken,["Audio initialized.","Rally 2"]);
  } finally {f.cleanup();}
});

test("10L manual speech still rechecks server state and cannot speak after ownership loss", async () => {
  const f=previewFixture();
  try {
    await f.initialize(); f.finish(); const release=f.deferRead(); const pending=f.render().announce("Score");
    f.render(device,{tabGranted:false}); release(f.snapshot(1)); await pending;
    assert.deepEqual(f.spoken,["Audio initialized."]); assert.equal(f.reads,1);
    f.render(device,{tabGranted:false}).test(); assert.equal(f.spoken.length,1);
  } finally {f.cleanup();}
});

test("10L legacy assignments are irrelevant to activation; only future rallies play without reads", async () => {
  const f=previewFixture();
  try {
    const other={...assignment("tournament-a"),deviceId:"other"};
    const audio=f.deliver(f.snapshot(6,other)); assert.equal(audio.selected,true); assert.equal(audio.initialized,false);
    audio.test(); f.deliver(f.snapshot(7,other)); assert.deepEqual(f.spoken,[]);
    await f.initialize(f.snapshot(7,other)); f.finish(); f.deliver(f.snapshot(7,other));
    f.deliver(f.snapshot(8,other)); assert.deepEqual(f.spoken,["Audio initialized.","Rally 8"]); assert.equal(f.reads,0);
  } finally {f.cleanup();}
});

test("10L local mute cancels speech and unmute silently baselines without reactivation", async () => {
  const f=previewFixture();
  try {
    await f.initialize(); f.finish(); f.deliver(f.snapshot(2)); assert.equal(f.busy,true);
    f.render().toggle(); let audio=f.render(); assert.equal(audio.enabled,false); assert.equal(audio.selected,false); assert.equal(f.busy,false);
    f.deliver(f.snapshot(3)); audio=f.deliver(f.snapshot(4)); audio.toggle(); audio=f.render();
    assert.equal(audio.enabled,true); assert.equal(audio.initialized,true); audio.initialize();
    f.deliver(f.snapshot(4)); f.deliver(f.snapshot(5));
    assert.deepEqual(f.spoken,["Audio initialized.","Rally 2","Rally 5"]); assert.equal(f.reads,0);
  } finally {f.cleanup();}
});

test("10L autoplay refusal requires another user gesture without lost preference or replay", async () => {
  const f=previewFixture();
  try {
    await f.initialize(); const blocked=f.playbackBlocked(); assert.equal(blocked.enabled,true); assert.equal(blocked.initialized,false);
    assert.match(blocked.error,/Tap to activate audio again/); const next=f.snapshot(2); f.deliver(next);
    assert.deepEqual(f.spoken,["Audio initialized."]); await f.initialize(next); f.finish();
    f.deliver(next); f.deliver(f.snapshot(3)); assert.deepEqual(f.spoken,["Audio initialized.","Audio initialized.","Rally 3"]); assert.equal(f.reads,0);
  } finally {f.cleanup();}
});

test("10L pending activation is cancelled on ownership loss; stale callbacks cannot mark it ready", () => {
  const f=previewFixture();
  try {
    f.deliver(f.snapshot(5)).initialize();
    assert.equal(f.render().initialized,false); f.render(device,{tabGranted:false}); f.start();
    const audio=f.render(device,{tabGranted:false});
    assert.equal(audio.usable,false); assert.equal(audio.initialized,false); assert.equal(audio.selected,false);
    audio.initialize(); assert.deepEqual(f.spoken,["Audio initialized."]); assert.equal(f.reads,0);
  } finally {f.cleanup();}
});

test("10L another tab changes preference: owner cancels immediately; enabling baselines without historical replay", async()=>{
  const f=previewFixture();
  try {await f.initialize(); f.finish(); f.deliver(f.snapshot(2)); assert.equal(f.busy,true);
    assert.equal(f.otherTab(false).enabled,false); assert.equal(f.busy,false); f.deliver(f.snapshot(3));
    assert.equal(f.otherTab(true).enabled,true); f.deliver(f.snapshot(3)); f.deliver(f.snapshot(4));
    assert.deepEqual(f.spoken,["Audio initialized.","Rally 2","Rally 4"]); assert.equal(f.reads,0);
  }finally{f.cleanup();}
});
test("10L unsupported browser remains truthful, permits local toggle, and never starts speech",()=>{
  const f=previewFixture();
  try {let audio=f.unsupported(); assert.equal(audio.supported,false); assert.equal(audio.initialized,false); audio.initialize(); audio.test();
    assert.equal(f.spoken.length,0); audio.toggle(); assert.equal(f.render().enabled,false); assert.equal(f.reads,0);
  }finally{f.cleanup();}
});
