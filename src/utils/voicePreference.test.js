import test from "node:test";
import assert from "node:assert/strict";
import { createVoicePreference, englishVoices, voiceId, voiceAccent, watchEnglishVoices, VOICE_STORAGE_KEY } from "./voicePreference.js";
import { createSpeechOutput } from "./speak.js";
import { audioScope, createAudioController } from "./audioManagement.js";

const voice = (voiceURI, lang, name, localService = true) => ({ voiceURI, lang, name, localService });
const india = voice("example:in", "en-IN", "Example Indian voice");
const britain = voice("example:gb", "en-GB", "Example British voice");
const america = voice("example:us", "en-US", "Example American voice");
const australia = voice("example:au", "en-AU", "Example Australian voice");
const remote = voice("example:remote", "en-US", "Remote voice", false);
const hindi = voice("example:hi", "hi-IN", "Hindi voice");

function fixture(initialVoices = []) {
  const storage = new Map(), listeners = new Set(), utterances = [];
  let voices = initialVoices, cancelCount = 0;
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  const synthesis = {
    getVoices: () => voices,
    addEventListener(type, handler) { assert.equal(type, "voiceschanged"); listeners.add(handler); },
    removeEventListener(type, handler) { assert.equal(type, "voiceschanged"); listeners.delete(handler); },
    speak(utterance) { utterances.push(utterance); },
    cancel() { cancelCount++; },
  };
  return { storage, localStorage, listeners, utterances, synthesis, get cancellations() { return cancelCount; },
    changeVoices(next) { voices = next; for (const handler of listeners) handler(); },
    preference: () => createVoicePreference({ getStorage: () => localStorage, getSynthesis: () => synthesis }),
  };
}

function withOutput(f, run, options = {}) {
  const oldWindow = globalThis.window, oldUtterance = globalThis.SpeechSynthesisUtterance;
  globalThis.window = { speechSynthesis: f.synthesis, localStorage: f.localStorage };
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const output = createSpeechOutput(options);
  try { run(output); } finally {
    output.cancel();
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldUtterance === undefined) delete globalThis.SpeechSynthesisUtterance; else globalThis.SpeechSynthesisUtterance = oldUtterance;
  }
}

test("10D System Default preserves the existing browser voice, language and rate", () => {
  const f = fixture([india, britain]);
  withOutput(f, output => {
    assert.equal(output.voicePreference.selected, "");
    output.play("Audio initialized.");
    const [utterance] = f.utterances;
    assert.equal(utterance.voice, undefined);
    assert.equal(utterance.lang, undefined);
    assert.equal(utterance.rate, 0.9);
    assert.equal(output.isBusy(), true);
    utterance.onend();
    assert.equal(output.isBusy(), false);
    assert.equal(f.storage.size, 0);
  });
});

test("10D discovers English voices, preserves browser names and URIs, and groups accents without gender assumptions", () => {
  const secondIndia = voice("example:in-2", "en-IN", "Another browser voice");
  const olderBrowser = { voiceURI: "example:other", lang: "en-ZA", name: "Other browser voice" };
  const f = fixture([remote, india, hindi, australia, america, britain, secondIndia, india, olderBrowser, voice("", "en-US", "No stable URI")]);
  const found = englishVoices(f.synthesis);
  assert.deepEqual(found.map(v => v.voiceURI), [secondIndia.voiceURI, india.voiceURI, britain.voiceURI, america.voiceURI, '', remote.voiceURI, australia.voiceURI, olderBrowser.voiceURI]);
  assert.deepEqual(found.map(v => voiceAccent(v.lang)), ["Indian English", "Indian English", "British English", "American English", "American English", "American English", "Australian English", "South African English"]);
  assert.equal(found[1], india);
  assert.equal(f.preference().select(remote.voiceURI), true);
});

test("10D initially empty voice list loads asynchronously and subscription is removed on cleanup", () => {
  const f = fixture(), updates = [];
  const dispose = watchEnglishVoices(voices => updates.push(voices), f.synthesis);
  assert.deepEqual(updates, [[]]);
  assert.equal(f.listeners.size, 1);
  f.changeVoices([india, hindi]);
  assert.deepEqual(updates, [[], [india]]);
  f.changeVoices([america]);
  assert.deepEqual(updates.at(-1), [america]);
  dispose();
  assert.equal(f.listeners.size, 0);
  f.changeVoices([britain]);
  assert.equal(updates.length, 3);
});

test("10D local URI is persisted, restored on remount, and reset to system default", () => {
  const f = fixture([india, britain]);
  const first = f.preference();
  assert.equal(first.select(britain.voiceURI), true);
  assert.equal(f.storage.get(VOICE_STORAGE_KEY), britain.voiceURI);
  const refreshed = f.preference();
  assert.equal(refreshed.selected, britain.voiceURI);
  assert.equal(refreshed.resolve(), britain);
  assert.equal(refreshed.select(""), true);
  assert.equal(f.storage.has(VOICE_STORAGE_KEY), false);
  assert.equal(f.preference().resolve(), undefined);
});

test("10D unavailable saved voice falls back without deleting preference; asynchronous restoration uses the current browser voice object", () => {
  const f = fixture([india]);
  f.storage.set(VOICE_STORAGE_KEY, britain.voiceURI);
  withOutput(f, output => {
    output.play("First");
    assert.equal(f.utterances[0].voice, undefined);
    assert.equal(output.voicePreference.selected, britain.voiceURI);
    f.utterances[0].onend();
    const restored = { ...britain, name: "New browser name" };
    f.changeVoices([restored]);
    output.play("Second");
    assert.equal(f.utterances[1].voice, restored);
    assert.equal(f.utterances[1].lang, restored.lang);
    f.changeVoices([]);
    output.play("Third");
    assert.equal(f.utterances[2].voice, undefined);
    assert.equal(f.storage.get(VOICE_STORAGE_KEY), britain.voiceURI);
  });
});

test("10D missing, empty or throwing browser voice API and denied localStorage fail safely", () => {
  assert.deepEqual(englishVoices({}), []);
  assert.deepEqual(englishVoices({ getVoices() { throw new Error("unsupported"); } }), []);
  const f = fixture();
  const p = f.preference();
  assert.equal(p.select(india.voiceURI), false);
  assert.equal(p.resolve(), undefined);
  const denied = createVoicePreference({ getStorage() { throw new Error("denied"); }, getSynthesis: () => f.synthesis });
  f.changeVoices([india]);
  assert.equal(denied.select(india.voiceURI), true);
  assert.equal(denied.resolve(), india);
  assert.equal(denied.select(""), true);
  assert.equal(denied.resolve(), undefined);
});

test("10D live voice change never interrupts or replays existing rally; next fresh event uses new voice and local mute cancels", () => {
  const f = fixture([india, britain]);
  withOutput(f, output => {
    const clock = 123456;
    const game = { tournamentMatchNumber: 1, prematch: { matchId: "QF1" }, preparationSessionId: "prep" };
    const device = { id: "speaker", mode: "projector" };
    const assignment = { tournamentId: "t", scope: audioScope(game), deviceId: device.id, mode: device.mode, revision: 1 };
    const c = createAudioController({ ...output, now: () => clock });
    const observe = (revision, assignmentOverride = assignment, controller = c, enabled = true) => controller.observe({ enabled, tournamentId: "t", device, online: true, verified: true, initialized: true,
      data: { revision, gameState: { ...game, latestAnnouncement: { revision, key: `point-${revision}`, timestamp: clock, text: `Rally ${revision}` } }, audioAssignment: assignmentOverride } });
    observe(1); // baseline: no previous announcement
    assert.equal(f.utterances.length, 0);
    output.voicePreference.select(india.voiceURI);
    observe(2);
    assert.equal(f.utterances[0].voice, india);
    const before = f.cancellations;
    output.voicePreference.select(britain.voiceURI);
    assert.equal(f.cancellations, before);
    assert.equal(f.utterances[0].voice, india);
    observe(2);
    assert.equal(f.utterances.length, 1);
    observe(3);
    assert.equal(f.utterances[1].voice, britain);
    assert.deepEqual(f.utterances.map(u => u.text), ["Rally 2", "Rally 3"]);
    observe(3, { ...assignment, deviceId: "someone-else", revision: 2 }, c, false);
    assert.equal(output.isBusy(), false);
    assert.equal(c.manual("Test"), false);
    const refreshed = createAudioController(output);
    observe(3, assignment, refreshed);
    assert.equal(f.utterances.length, 2);
    assert.equal(f.storage.get(VOICE_STORAGE_KEY), britain.voiceURI);
  });
});

test("10D speech busy state recognizes browser pending speech and ignores stale completion events", () => {
  const f = fixture([india]);
  withOutput(f, output => {
    f.synthesis.pending = true;
    assert.equal(output.isBusy(), true);
    f.synthesis.pending = false;
    output.play("First");
    output.play("Second");
    f.utterances[0].onend();
    assert.equal(output.isBusy(), true);
    f.utterances[1].onend();
    assert.equal(output.isBusy(), false);
  });
});

test("10D initialization and Test Audio both use the actual selected browser voice at utterance creation", () => {
  const f = fixture([india, britain]);
  withOutput(f, output => {
    output.voicePreference.select(india.voiceURI);
    output.play("Audio initialized.");
    assert.equal(f.utterances[0].text, "Audio initialized.");
    assert.equal(f.utterances[0].voice, india);
    f.utterances[0].onend();
    output.voicePreference.select(britain.voiceURI);
    output.play("This is a test announcement. Audio is working correctly.");
    assert.equal(f.utterances[1].text, "This is a test announcement. Audio is working correctly.");
    assert.equal(f.utterances[1].voice, britain);
  });
});

test("10D browser autoplay refusal triggers local reinitialization only for the current utterance", () => {
  const f = fixture([india]), errors = [];
  let refusals = 0;
  withOutput(f, output => {
    output.play("Audio initialized.");
    f.utterances[0].onerror({ error: "not-allowed" });
    assert.equal(refusals, 1);
    assert.equal(output.isBusy(), false);
    assert.match(errors[0], /Tap to activate audio again/);
    output.play("Audio initialized.");
    f.utterances[0].onerror({ error: "not-allowed" }); // delayed old refusal
    assert.equal(refusals, 1);
    assert.equal(errors.length, 1);
    assert.equal(output.isBusy(), true);
    output.cancel();
    f.utterances[1].onerror({ error: "not-allowed" }); // cancelled after revocation
    assert.equal(refusals, 1);
  }, { onPlaybackBlocked: () => refusals++, onError: error => errors.push(error) });
});

test("10D synchronous browser NotAllowedError is also handled as local playback refusal", () => {
  const f = fixture(), errors = [];
  let refusals = 0;
  f.synthesis.speak = () => { throw Object.assign(new Error("Autoplay denied"), { name: "NotAllowedError" }); };
  withOutput(f, output => {
    output.play("Audio initialized.");
    assert.equal(refusals, 1);
    assert.match(errors[0], /Tap to activate audio again/);
    assert.equal(output.isBusy(), false);
  }, { onPlaybackBlocked: () => refusals++, onError: error => errors.push(error) });
});

test("10N-A named voices without URI survive enumeration changes and support regional English tags", () => {
  const named = voice("", "en_SG", "Lee");
  const f = fixture([named, named, voice("", "en_SG", "Sam"), hindi]);
  const p = f.preference();
  assert.equal(p.voices().length, 2);
  assert.equal(p.select(voiceId(named)), true);
  f.changeVoices([]);
  assert.equal(p.resolve(), undefined);
  const restored = { ...named, lang: "en-SG" };
  f.changeVoices([restored]);
  assert.equal(f.preference().resolve(), restored);
});

test("10N-A scoped choices inherit the old URI until explicitly changed, including System Default", () => {
  const f = fixture([india, britain, america, australia, remote]);
  f.storage.set(VOICE_STORAGE_KEY, india.voiceURI);
  const open = (extra = {}) => createVoicePreference({
    identity: { projectId: "p", userId: "u", deviceId: "d", ...extra },
    getStorage: () => f.localStorage, getSynthesis: () => f.synthesis,
  });
  assert.equal(open().resolve(), india);
  assert.equal(f.storage.size, 1);
  for (const item of [britain, america, australia, remote, india]) {
    assert.ok(open().select(item.voiceURI));
    assert.equal(open({ tournamentId: "other", mode: "projector", build: "new" }).resolve(), item);
  }
  assert.ok(open().select(""));
  assert.equal(open().resolve(), undefined);
  for (const extra of [{projectId:"q"}, {userId:"v"}, {deviceId:"e"}]) assert.equal(open(extra).resolve(), india);
  assert.equal(f.storage.get(VOICE_STORAGE_KEY), india.voiceURI);
});
