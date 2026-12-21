import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";
import { createScoringEngine } from "../logic/scoringEngine.js";
import * as utility from "./utility.js";


// Render the actual layout and center controls; unrelated child panels are
// replaced with a small observer so the test needs neither Firebase nor a DOM.
async function loadComponent(name, dependencies) {
  const url = new URL(`../components/${name}.jsx`, import.meta.url);
  const require = createRequire(url);
  const source = await readFile(url, "utf8");
  const { code } = await transformWithEsbuild(source, `${name}.jsx`, { jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(
    id => Object.hasOwn(dependencies, id) ? dependencies[id] : require(id),
    module, module.exports,
  );
  return module.exports.default;
}

test("paused match keeps Resume enabled only for an authorized controlling device", async () => {
  const engine = createScoringEngine();
  engine.startMatch();
  engine.addPoint("left");
  engine.pauseMatch();
  const game = engine.getState();
  const CenterPanel = await loadComponent("CenterPanel", { "./PrematchPanel": () => null });
  const TeamPanel = ({ canScore }) => createElement("button", { disabled: !canScore }, "+1");
  const Layout = await loadComponent("ScoreboardLayout", {
    "./CenterPanel": CenterPanel, "./LeftTeamPanel": TeamPanel, "./RightTeamPanel": TeamPanel,
    "./SetPopup": () => null, "../utils/utility": utility,
  });
  const render = (canScore, readOnly = false) => renderToStaticMarkup(createElement(Layout, {
    game, device: { mode: "primary" }, canScore, readOnly,
  }));
  const enabled = render(true);
  assert.match(enabled, /<button class="utility-btn">[^<]*Resume<\/button>/);
  assert.equal((enabled.match(/<button disabled="">\+1<\/button>/g) || []).length, 2);
  assert.match(render(false), /<button class="utility-btn" disabled="">[^<]*Resume<\/button>/);
  assert.doesNotMatch(render(true, true), /Resume/);
  engine.addPoint("left");
  assert.deepEqual(engine.getState().score, game.score);
  engine.resumeMatch();
  engine.addPoint("left");
  assert.equal(engine.getState().score.teamA, 2);
  assert.equal(engine.getState().rallyHistory.length, 2);
  assert.equal(engine.getState().gameInitialStates.length, 1);
});
