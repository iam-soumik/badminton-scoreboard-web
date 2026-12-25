import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as voicePreference from "../utils/voicePreference.js";

const require = createRequire(import.meta.url);
function load(relative, dependencies = {}) {
  const { code } = transformSync(readFileSync(new URL(relative, import.meta.url), "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => name in dependencies ? dependencies[name] : require(name), module, module.exports);
  return module.exports.default;
}
const Selector = load("./AudioVoiceSelector.jsx", { "../utils/voicePreference.js": voicePreference });
const Status = load("./AudioPlaybackStatus.jsx", { "./AudioVoiceSelector.jsx": Selector });
const render = (Component, props) => renderToStaticMarkup(react.createElement(Component, props));
const sampleVoices = [
  { voiceURI: "indian-1", lang: "en-IN", name: "Browser Indian voice 1", localService: true },
  { voiceURI: "indian-2", lang: "en-IN", name: "Browser Indian voice 2", localService: true },
  { voiceURI: "british", lang: "en-GB", name: "Browser British voice", localService: true },
  { voiceURI: "american", lang: "en-US", name: "Browser American voice", localService: true },
  { voiceURI: "other", lang: "en-CA", name: "Browser Canadian voice", localService: true },
];
const preferenceFor = (voices, saved = "") => voicePreference.createVoicePreference({
  getSynthesis: () => ({ getVoices: () => voices }), getStorage: () => ({ getItem: () => saved, setItem() {}, removeItem() {} }),
});

test("10D the actual audio status renders Voice beside Initialize/Test on the enabled owning device", () => {
  const preference = preferenceFor(sampleVoices);
  const audio = { enabled: false, usable: true, supported: true, selected: false, initialized: true, voicePreference: preference };
  const muted = render(Status, { audio });
  assert.doesNotMatch(muted, /<select|Test Audio|Initialize Audio/);
  const selected = render(Status, { audio: { ...audio, enabled: true, selected: true, initialized: false } });
  assert.match(selected, /Tap to activate audio/);
  assert.match(selected, /<label><span>Voice<\/span><select>/);
  assert.match(selected, /System Default/);
  for (const accent of ["Indian English", "British English", "American English", "Canadian English"]) assert.match(selected, new RegExp(`optgroup label="${accent}"`));
  for (const voice of sampleVoices) assert.ok(selected.includes(`${voice.name} (${voice.lang})`));
  assert.doesNotMatch(selected, /Male|Female/);
  assert.match(render(Status, { audio: { ...audio, enabled: true, selected: true, initialized: true } }), /Test Audio/);
});

test("10D saved unavailable and empty voice lists show truthful fallback with System Default available", () => {
  const missing = render(Selector, { preference: preferenceFor([], "missing-voice") });
  assert.match(missing, /Saved voice unavailable/);
  assert.match(missing, /No English voices reported yet/);
  assert.match(missing, /value="">System Default/);
  assert.match(missing, /value="missing-voice"[^>]*selected=""/);
  const restored = render(Selector, { preference: preferenceFor(sampleVoices, "british") });
  assert.match(restored, /value="british" selected=""/);
  assert.doesNotMatch(restored, /unavailable/);
});

test("10D real selector change handler selects only local preference and voiceschanged cleanup occurs on unmount", () => {
  let cleanup, selected = "", selectionCount = 0, update;
  const listeners = new Set();
  const preference = {
    get selected() { return selected; }, voices: () => sampleVoices,
    watch(callback) { listeners.add(callback); callback(sampleVoices); return () => listeners.delete(callback); },
    select(uri) { selectionCount++; selected = uri; return true; },
  };
  const Component = load("./AudioVoiceSelector.jsx", { "../utils/voicePreference.js": voicePreference, react: {
    useState(initial) { return [initial(), value => { update = value; }]; },
    useEffect(effect) { cleanup = effect(); },
  } });
  const mounted = Component({ preference });
  assert.equal(listeners.size, 1);
  const select = mounted.props.children[0].props.children[1];
  select.props.onChange({ target: { value: "british" } });
  assert.equal(selectionCount, 1);
  assert.equal(selected, "british");
  assert.equal(update, "british");
  cleanup();
  assert.equal(listeners.size, 0);
});

test("10D actual Initialize/Test button delegates to the appropriate guarded handler", () => {
  const calls = [];
  const audio = { enabled: true, usable: true, supported: true, selected: true, initialize: () => calls.push("initialize"), test: () => calls.push("test"), voicePreference: preferenceFor([]) };
  for (const initialized of [false, true]) {
    const element = Status({ audio: { ...audio, initialized } });
    const controls = element.props.children[2];
    controls.props.children[0].props.onClick();
  }
  assert.deepEqual(calls, ["initialize", "test"]);
});

test("10D reassigned device shows highlighted initialization action only until playback is initialized", () => {
  const audio = { enabled: true, usable: true, supported: true, selected: true, initialized: false, voicePreference: preferenceFor(sampleVoices) };
  const pending = render(Status, { audio });
  assert.match(pending, /Audio ON - browser activation required/);
  assert.match(pending, /<button[^>]*class="utility-btn audio-initialize-required"[^>]*>Tap to activate audio<\/button>/);
  assert.doesNotMatch(pending, /Test Audio/);
  const ready = render(Status, { audio: { ...audio, initialized: true } });
  assert.match(ready, /Audio ON - ready/);
  assert.match(ready, /<button[^>]*class="utility-btn"[^>]*>Test Audio<\/button>/);
  assert.doesNotMatch(ready, /audio-initialize-required|Please initialize audio/);
  const muted = render(Status, { audio: { ...audio, enabled: false, selected: false } });
  assert.match(muted, /Audio OFF/);
  assert.doesNotMatch(muted, /audio-initialize-required|Audio assigned to this device/);
  const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
  assert.match(css, /\.audio-playback-status \.audio-initialize-required\s*\{[^}]*background:\s*#e5c38e[^}]*color:\s*#2d2116/i);
});

test("10L accessible ON/OFF toggle and owner/unsupported status use a wrapping touch control",()=>{
  let toggled=0;
  const audio={enabled:true,supported:true,usable:false,selected:false,initialized:false,reason:"Use the owning browser tab.",toggle:()=>toggled++,voicePreference:preferenceFor([])};
  const secondary=render(Status,{audio}); assert.match(secondary,/aria-label="Mute audio on this device" aria-pressed="true"/);assert.match(secondary,/Use the owning browser tab/);assert.doesNotMatch(secondary,/Tap to activate audio|Test Audio/);
  Status({audio}).props.children[0].props.onClick();assert.equal(toggled,1);
  assert.match(render(Status,{audio:{...audio,enabled:false}}),/aria-label="Enable audio on this device" aria-pressed="false"/);
  assert.match(render(Status,{audio:{...audio,supported:false}}),/Audio unavailable/);
  const css=readFileSync(new URL("../index.css",import.meta.url),"utf8");assert.match(css,/\.audio-playback-status \.audio-toggle[^}]*min-height: 44px/);
  for(const file of ["../pages/ScoreboardScreen.jsx","../pages/ProjectorView.jsx"])assert.match(readFileSync(new URL(file,import.meta.url),"utf8"),/<AudioPlaybackStatus audio=\{audio\}/);
});

test("10N-A real voice menu groups regional variants, labels service only when known and explains limited inventory", () => {
  const locales = ["IN","GB","US","AU","CA","IE","NZ","ZA","PH"];
  const voices = locales.map(region => ({ name: "Voice " + region, voiceURI: region, lang: "en-" + region }));
  voices[1].localService = false;
  voices[2].localService = true;
  const markup = render(Selector, { preference: preferenceFor(voices.reverse()) });
  assert.deepEqual([...markup.matchAll(/optgroup label="([^"]+)"/g)].map(m => m[1]),
    ["Indian", "British", "American", "Australian", "Canadian", "Irish", "New Zealand", "South African", "Other"].map(name => name + " English"));
  assert.match(markup, /Voice GB .* - Network/);
  assert.match(markup, /Voice US .* - Local/);
  assert.ok(markup.includes("Voice PH (en-PH)</option>"));
  assert.doesNotMatch(markup, /male|female/i);
  assert.match(render(Selector, { preference: preferenceFor([voices[0]]) }), /one English voice/);
});
