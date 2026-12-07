import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import * as react from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as audioManagement from "./audioManagement.js";

// Execute the actual hook source with isolated browser/Firebase dependencies.
// Never query the application's live Firestore project during a test.
function loadHook(hooks = react) {
  const source = readFileSync(new URL("./useMatchAudio.js", import.meta.url), "utf8");
  const { code } = transformSync(source, { format: "cjs", loader: "js" });
  const module = { exports: {} };
  const require = createRequire(import.meta.url);
  let reads = 0;
  new Function("require", "module", "exports", "navigator", code)(name => {
    if (name === "react") return hooks;
    if (name === "firebase/firestore") return { getDocFromServer: async () => { reads++; throw new Error("Unexpected server read"); } };
    if (name === "./tournament") return { tournamentLiveDoc: id => id };
    if (name === "./audioManagement") return audioManagement;
    if (name === "./speak") return { createSpeechOutput: () => ({ play() {}, cancel() {} }) };
    if (name === "./device") return { getDeviceId: () => "device-1" };
    return require(name);
  }, module, module.exports, { onLine: true });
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
