import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import postcss from "postcss";
import { Children, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createScoringEngine } from "../logic/scoringEngine.js";
import * as utility from "../utils/utility.js";
import * as scoreboardView from "../utils/scoreboardView.js";

// Exercise the actual scoreboard and team panels without mounting a browser
// or any Firebase hooks. Only the unrelated center controls and popup are stubbed.
const require = createRequire(import.meta.url);
function load(relative, dependencies = {}) {
  const source = readFileSync(new URL(relative, import.meta.url), "utf8");
  const { code } = transformSync(source, { loader: "jsx", jsx: "automatic", format: "cjs" });
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(name => {
    return name in dependencies ? dependencies[name] : require(name);
  }, module, module.exports);
  return module.exports;
}

const left = load("./LeftTeamPanel.jsx");
const right = load("./RightTeamPanel.jsx");
const layout = load("./ScoreboardLayout.jsx", {
  "./LeftTeamPanel": left,
  "./RightTeamPanel": right,
  "./CenterPanel": () => createElement("div", { className: "center-panel" }),
  "./SetPopup": () => null,
  "../utils/utility": utility,
}).default;

function propsFor(engine, overrides = {}) {
  return {
    game: engine.getState(),
    canScore: true,
    device: { mode: "primary" },
    scoreboardRoute: true,
    score: engine.addPoint,
    isServingPlayer: () => false,
    ...overrides,
  };
}

const render = (engine, overrides) => renderToStaticMarkup(createElement(layout, propsFor(engine, overrides)));
const scoringButtons = markup => markup.match(/<button class="score-btn"[^>]*>\+1<\/button>/g) || [];
const css = postcss.parse(readFileSync(new URL("../index.css", import.meta.url), "utf8"));
const lower = ".scoreboard-control-grid > .team:last-child";
const footer = `${lower} > .team-footer`;
const button = `${footer} > .score-btn`;

test("portrait reversal is scoped to the existing stacked breakpoint and the second visual team only", () => {
  const rules = [];
  css.walkRules(rule => {
    if (rule.selector.includes(".scoreboard-control-grid")) rules.push(rule);
  });
  assert.deepEqual(rules.map(rule => rule.selector), [lower, footer, button]);
  assert.ok(rules.every(rule => rule.parent.name === "media" && rule.parent.params === "(max-width: 920px) and (orientation: portrait)"));
  const declarations = rule => Object.fromEntries(rule.nodes.map(declaration => [declaration.prop, declaration.value]));
  assert.equal(declarations(rules[0])["flex-direction"], "column-reverse");
  assert.equal(declarations(rules[1])["flex-direction"], "column-reverse");
  assert.equal(declarations(rules[1])["justify-content"], "flex-end");
  assert.equal(declarations(rules[1])["border-top"], "0");
  assert.equal(declarations(rules[2]).margin, "0 0 20px");

  // Verify the source media-query boundary, not browser-computed geometry.
  const maxWidth = Number(rules[0].parent.params.match(/max-width: (\d+)px/)[1]);
  const applies = (width, height) => width <= maxWidth && height >= width;
  for (const width of [320, 360, 390, 412, 920]) assert.ok(applies(width, 1000));
  for (const [width, height] of [[360, 320], [820, 600], [1280, 800], [921, 1100]]) assert.equal(applies(width, height), false);
  const stacked = css.nodes.find(node => node.name === "media" && node.params === "(max-width: 920px)");
  const grid = stacked.nodes.find(node => node.selector === ".scoreboard-main-grid");
  assert.equal(declarations(grid)["flex-direction"], "column");
  assert.equal(declarations(stacked.nodes.find(node => node.selector === ".center-panel")).order, "-1");
});

test("scoreboard retains two original buttons and player groups, with read-only displays excluded", () => {
  const engine = createScoringEngine();
  engine.startMatch();
  const html = render(engine);
  assert.match(html, /class="scoreboard-main-grid scoreboard-control-grid"><div class="team left">.*class="center-panel"><\/div><div class="team right">/s);
  for (const side of ["left", "right"]) {
    const teamHtml = html.split(`class="team ${side}"`)[1].split(side === "left" ? 'class="center-panel"' : "</main>")[0];
    assert.match(teamHtml, /class="players-section".*class="team-score score-animate".*class="score-btn"/s);
    assert.equal(scoringButtons(teamHtml).length, 1);
  }
  assert.equal(scoringButtons(html).length, 2);
  const projector = render(engine, { scoreboardRoute: false, readOnly: true, canScore: false, device: { mode: "projector" } });
  assert.match(projector, /class="scoreboard-main-grid"/);
  assert.doesNotMatch(projector, /scoreboard-control-grid/);
  assert.equal(scoringButtons(projector).filter(markup => markup.includes("disabled")).length, 2);
});

function findByClass(element, className) {
  if (!element?.props) return undefined;
  if (element.props.className === className) return element;
  for (const child of Children.toArray(element.props.children)) {
    const result = findByClass(child, className);
    if (result) return result;
  }
}

function verifyPointButtons(engine) {
  const state = engine.getState();
  for (const [side, panel] of [["left", left], ["right", right]]) {
    const current = engine.getState();
    const team = current.courtSides[side];
    const other = current.courtSides[side === "left" ? "right" : "left"];
    const component = panel.default(propsFor(engine));
    const players = findByClass(component, "players-section");
    const displayedNames = Children.toArray(players.props.children).filter(child => child.type === "div").map(child => child.props.children);
    assert.deepEqual(displayedNames, current.players[team].map(player => player.name));
    const scoreButton = findByClass(component, "score-btn");
    assert.equal(scoreButton.props.disabled, false);
    const before = { ...current.score };
    scoreButton.props.onClick();
    assert.equal(engine.getState().score[team], before[team] + 1);
    assert.equal(engine.getState().score[other], before[other]);
  }
  assert.deepEqual(engine.getState().courtSides, state.courtSides);
}

test("both original handlers award points to the visual court occupant including after prematch team swap", () => {
  const standard = createScoringEngine();
  standard.startMatch();
  verifyPointButtons(standard);
  const engine = createScoringEngine();
  engine.swapTeams();
  assert.equal(engine.getState().players.teamB[0].name, "Player A1");
  engine.startMatch();
  verifyPointButtons(engine);
  assert.deepEqual(engine.getState().score, { teamA: 1, teamB: 1 });
});

test("lower visual panel stays in place and points follow court occupants after confirmed third-game court change", () => {
  const engine = createScoringEngine();
  const logicalPoint = team => engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
  engine.startMatch();
  for (let i = 0; i < 15; i++) logicalPoint("teamA");
  engine.clearLastSetResult();
  engine.startMatch();
  for (let i = 0; i < 15; i++) logicalPoint("teamB");
  engine.clearLastSetResult();
  engine.startMatch();
  for (let i = 0; i < 8; i++) logicalPoint("teamA");
  const before = { ...engine.getState().courtSides };
  assert.equal(engine.getState().thirdGameSwapPending, true);
  engine.confirmThirdSetSwap();
  assert.deepEqual(engine.getState().courtSides, { left: before.right, right: before.left });
  assert.match(render(engine), /class="team left".*class="center-panel"><\/div><div class="team right">/s);
  verifyPointButtons(engine);
});

test("scoring remains disabled before start, between games, paused, finished and unauthorized", () => {
  const engine = createScoringEngine();
  const game = engine.getState();
  const variants = [
    {},
    { game: { ...game, matchStatus: "live", started: false } },
    { game: { ...game, matchStatus: "paused", started: true } },
    { game: { ...game, matchStatus: "finished", matchFinished: true, started: true } },
    { game: { ...game, matchStatus: "live", started: true }, canScore: false },
    { game: { ...game, matchStatus: "live", started: true }, readOnly: true },
  ];
  for (const overrides of variants) {
    const markup = render(engine, overrides);
    assert.match(markup, /class="scoreboard-main-grid scoreboard-control-grid"/);
    const buttons = scoringButtons(markup);
    assert.equal(buttons.length, 2);
    assert.ok(buttons.every(markup => markup.includes("disabled")));
  }
  engine.startMatch();
  const live = render(engine);
  assert.ok(scoringButtons(live).every(markup => !markup.includes("disabled")));
  // No enabled swap and score controls coexist in a team panel, so reversing
  // the groups does not introduce a new in-panel keyboard tab-order conflict.
  assert.doesNotMatch(live, /class="swap-btn"/);
  assert.match(render(engine, { game }), /class="swap-btn"/);
});

test("referee screen chooses the mobile control layout independently of the recovery read-only gate, unlike Projector", () => {
  const referee = readFileSync(new URL("../pages/ScoreboardScreen.jsx", import.meta.url), "utf8");
  const projector = readFileSync(new URL("../pages/ProjectorView.jsx", import.meta.url), "utf8");
  // Check the real call sites: the prop is unconditional, not derived from a
  // mode, authorization, disabled button or recovery state a fixture might omit.
  const scoreboardRouteCall = referee.match(/<ScoreboardLayout[\s\S]*?\/>}/)?.[0];
  const projectorLayoutCall = projector.match(/<ScoreboardLayout[\s\S]*?\/>}/)?.[0];
  assert.ok(scoreboardRouteCall && projectorLayoutCall);
  assert.match(scoreboardRouteCall, /\bscoreboardRoute\s*\r?\n/);
  assert.match(scoreboardRouteCall, /readOnly=\{!recoveryReady && device\?\.mode === "primary"\}/);
  assert.match(projectorLayoutCall, /scoreboardRoute=\{!projectorView\}/);
  const engine = createScoringEngine();
  engine.startMatch();
  for (const readOnly of [false, true]) {
    const html = render(engine, { readOnly, canScore: !readOnly });
    assert.match(html, /class="scoreboard-main-grid scoreboard-control-grid"/);
    assert.equal(scoringButtons(html).filter(markup => markup.includes("disabled")).length, readOnly ? 2 : 0);
  }
  const display = render(engine, { scoreboardRoute: false, readOnly: true, canScore: false });
  assert.doesNotMatch(display, /scoreboard-control-grid/);
});

test("the actual public-live parent uses compact Scoreboard presentation for Admin/Viewer navigation but not dedicated Projector", () => {
  const engine = createScoringEngine();
  engine.startMatch();
  // Render the real ProjectorView parent with a confirmed public-match fixture.
  // Only data acquisition is stubbed; the parent chooses the layout prop itself.
  const noop = () => {};
  const Empty = () => null;
  const projector = load("../pages/ProjectorView.jsx", {
    react: {
      useState: initial => [initial === null ? engine.getState() : initial, noop],
      useEffect: noop,
      useRef: initial => ({ current: initial }),
    },
    "firebase/firestore": { onSnapshot: () => { throw new Error("Unexpected Firestore listener during render"); } },
    "../components/ScoreboardLayout": layout,
    "../utils/tournament": { useActiveTournament: () => ({ id: "test-tournament" }), useActiveTournamentError: () => null, tournamentLiveDoc: noop },
    "../components/ActiveTournamentBanner": Empty,
    "../utils/useMatchAudio": { useMatchAudio: () => ({ receive: noop, invalidate: noop }) },
    "../components/AudioPlaybackStatus": Empty,
    "../components/GuideHelp.js": Empty,
    "../utils/scoreboardView": scoreboardView,
    "../utils/useUpdateGate": { useUpdateGuard: noop, useNavigationRisk: noop },
    "../utils/updateSafety": { displayUpdateReason: noop },
  }).default;
  const app = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
  assert.match(app, /<ProjectorView device=\{device\} recoveryScope=\{recoveryScope\} tabGranted=\{tabGranted\} projectorView=\{false\}/);
  assert.match(app, /case "projector":[\s\S]*?<ProjectorView device=\{device\} recoveryScope=\{recoveryScope\} tabGranted=\{tabGranted\} \/>/);
  for (const permissions of [["admin"], ["viewer"]]) {
    const props = { device: { mode: "standby", permissions }, tabGranted: true };
    const scoreboard = renderToStaticMarkup(createElement(projector, { ...props, projectorView: false }));
    assert.match(scoreboard, /class="scoreboard-main-grid scoreboard-control-grid"/);
    assert.equal(scoringButtons(scoreboard).length, 2);
    assert.ok(scoringButtons(scoreboard).every(markup => markup.includes("disabled")));
    const display = renderToStaticMarkup(createElement(projector, props));
    assert.doesNotMatch(display, /scoreboard-control-grid/);
    assert.equal(scoringButtons(display).filter(markup => markup.includes("disabled")).length, 2);
  }
});
