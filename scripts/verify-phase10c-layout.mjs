// Opt-in browser regression fixture: run with Node, then open its loopback URL.
// This uses only local components and in-memory game state, no Firebase app,
// authenticated browser session, credentials, or external network destinations.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const baseline = process.argv.includes("--baseline");
const legacy = baseline ? execFileSync("git", ["show", ":src/components/ScoreboardLayout.jsx"], { cwd: root, encoding: "utf8" }) : null;
if (legacy) assert.ok(legacy.includes('readOnly ? "" : " scoreboard-control-grid"'), "Expected the original Phase 10C implementation in the Git index");
const bundle = await build({
  stdin: {
    resolveDir: root,
    loader: "jsx",
    contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { flushSync } from "react-dom";
      import ScoreboardLayout from "./src/components/ScoreboardLayout.jsx";
      import { createScoringEngine } from "./src/logic/scoringEngine.js";
      const root = createRoot(document.getElementById("root"));
      window.renderScenario = (scenario) => {
        const engine = createScoringEngine();
        if (scenario === "team-swap") engine.swapTeams();
        engine.startMatch();
        if (scenario === "court-change") {
          const point = team => engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
          for (let i = 0; i < 15; i++) point("teamA");
          engine.clearLastSetResult(); engine.startMatch();
          for (let i = 0; i < 15; i++) point("teamB");
          engine.clearLastSetResult(); engine.startMatch();
          for (let i = 0; i < 8; i++) point("teamA");
          engine.confirmThirdSetSwap();
        }
        if (scenario === "paused") engine.pauseMatch();
        const projector = scenario === "projector";
        const readOnly = projector || scenario === "recovery";
        const canScore = !readOnly && !["unauthorized", "active"].includes(scenario);
        const paint = () => {
          const state = engine.getState();
          if (scenario === "before-start") state.started = false;
          flushSync(() => root.render(<div className="app-root"><ScoreboardLayout
            game={state} device={{ mode: projector ? "projector" : scenario === "active" ? "active" : "primary", permissions: projector ? ["viewer"] : ["referee"] }}
            scoreboardRoute={!projector} readOnly={readOnly} canScore={canScore}
            score={side => { engine.addPoint(side); paint(); }}
            isServingPlayer={(team, player) => state.server.team === team && state.players[team][state.server.playerIndex]?.name === player.name}
          /></div>));
        };
        paint();
        window.fixtureEngine = engine;
      };
    `,
  },
  bundle: true,
  format: "iife",
  platform: "browser",
  write: false,
  metafile: true,
  jsx: "automatic",
  plugins: [{
    name: "isolate-unmounted-prematch",
    setup(plugin) {
      if (legacy) plugin.onLoad({ filter: /ScoreboardLayout\.jsx$/ }, () => ({ contents: legacy, loader: "jsx", resolveDir: join(root, "src/components") }));
      // The live scoreboard never mounts PrematchPanel. Excluding its import
      // also excludes the Firebase initialization and data hooks from the bundle.
      plugin.onResolve({ filter: /^\.\/PrematchPanel$/ }, () => ({ path: "prematch", namespace: "local-test" }));
      plugin.onLoad({ filter: /.*/, namespace: "local-test" }, () => ({ contents: "export default function PrematchPanel() { throw new Error('Unexpected Prematch mount'); }" }));
    },
  }],
});
assert.ok(Object.keys(bundle.metafile.inputs).every(path => !/firebase/i.test(path)), "Fixture must not bundle Firebase");
const css = readFileSync(join(root, "src/index.css"), "utf8");
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${bundle.outputFiles[0].text.replaceAll("</script", "<\\/script")}</script></body></html>`;

// Serve the fixture and its browser-side checks on loopback only. The inner
// iframe is a true independent CSS viewport; no production URL is involved.
const runner = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Phase 10C isolated layout regression</title><style>body{font:14px system-ui;margin:16px;background:#e7edf4;color:#192b38}iframe{display:block;border:0;margin:12px 0}pre{white-space:pre-wrap}button{padding:8px 12px;margin-right:8px}</style></head><body><h2>Phase 10C isolated referee layout regression</h2><p id="status">Running actual browser geometry checks...</p><button id="show">Show 412 × 924 Primary fixture</button><pre id="results"></pre><iframe id="fixture" src="/fixture" width="412" height="924" title="Isolated scoreboard fixture"></iframe><script>
const frame = document.getElementById('fixture');
const output = document.getElementById('results');
const status = document.getElementById('status');
const baseline = ${baseline};
const rows = [];
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const oldOrder = p => p.players.bottom <= p.score.top + 1 && p.score.bottom <= p.button.top + 1;
const reversed = p => p.button.bottom <= p.score.top + 1 && p.score.bottom <= p.players.top + 1;
function geometry(width, height, scenario) {
  frame.width = width; frame.height = height;
  const win = frame.contentWindow;
  win.renderScenario(scenario);
  win.scrollTo(0,0);
  const doc = win.document;
  const rect = element => { const {top,bottom,left,right,width,height} = element.getBoundingClientRect(); return {top,bottom,left,right,width,height}; };
  const panel = element => ({ team: rect(element), players: [...element.querySelectorAll('.player-badge')].map(rect).reduce((bounds, box) => ({top: Math.min(bounds.top,box.top),bottom: Math.max(bounds.bottom,box.bottom)}), {top:Infinity,bottom:-Infinity}), score: rect(element.querySelector('.team-score')), button: rect(element.querySelector('.score-btn')), disabled: element.querySelector('.score-btn').disabled, names: [...element.querySelectorAll('.player-badge')].map(el => el.textContent), direction: win.getComputedStyle(element).flexDirection, footerDirection: win.getComputedStyle(element.querySelector('.team-footer')).flexDirection });
  const [upper, lower] = [...doc.querySelectorAll('.scoreboard-main-grid > .team')].map(panel);
  return {scenario,width: win.innerWidth,height: win.innerHeight,scrollWidth: doc.documentElement.scrollWidth,clientWidth: doc.documentElement.clientWidth,portrait: win.matchMedia('(max-width: 920px) and (orientation: portrait)').matches,gridClass: doc.querySelector('.scoreboard-main-grid').className,count: doc.querySelectorAll('.score-btn').length,upper,lower,gap: lower.button.top - upper.button.bottom};
}
function verify(width, height, scenario) {
  const result = geometry(width,height,scenario);
  rows.push(result);
  const key = width+'x'+height+' '+scenario;
  const portrait = width <= 920 && height >= width;
  const reverse = portrait && scenario !== 'projector' && !(baseline && scenario === 'recovery');
  const disabled = ['projector','recovery','paused','before-start','unauthorized','active'].includes(scenario);
  check(result.width === width && result.height === height,key+' viewport');
  check(result.portrait === portrait,key+' media query');
  check(result.count === 2,key+' button count');
  check(result.upper.disabled === disabled && result.lower.disabled === disabled,key+' disabled');
  check(oldOrder(result.upper),key+' upper order');
  check(reverse ? reversed(result.lower) : oldOrder(result.lower),key+' lower order');
  if (reverse) {
    check(result.gap >= 0 && result.gap <= 40,key+' boundary gap '+result.gap);
    check(result.scrollWidth <= result.clientWidth,key+' horizontal overflow '+result.scrollWidth);
    for (const panel of [result.upper,result.lower]) check(panel.button.height >= 44 && panel.button.width >= 44,key+' touch target');
  }
  if (['team-swap','court-change'].includes(scenario)) check(result.lower.names.some(name => name.includes('Player A')),key+' lower court occupant');
}
function show() {
  geometry(412,924,'primary');
  const win = frame.contentWindow;
  win.scrollTo(0,win.document.querySelector('.team.left').getBoundingClientRect().top + win.scrollY - 12);
  frame.scrollIntoView({block:'start'});
}
document.getElementById('show').addEventListener('click',show);
frame.addEventListener('load',()=>{
  try {
    if(baseline) {
      verify(412,924,'primary'); verify(412,924,'recovery');
    } else {
      for (const width of [320,360,390,412]) for (const scenario of ['primary','recovery','paused','before-start','unauthorized','active','team-swap','court-change','projector']) verify(width,924,scenario);
      for (const [width,height] of [[820,412],[1280,800]]) for (const scenario of ['primary','projector']) verify(width,height,scenario);
    }
    output.textContent = JSON.stringify({baseline,failures,rows:rows.map(r=>({scenario:r.scenario,width:r.width,height:r.height,media:r.portrait,gridClass:r.gridClass,disabled:r.lower.disabled,count:r.count,upperOrder:oldOrder(r.upper),lowerOrder:reversed(r.lower)?'button-score-players':oldOrder(r.lower)?'players-score-button':'invalid',lowerY:[Math.round(r.lower.button.top),Math.round(r.lower.score.top),Math.round(r.lower.players.top)],gap:Math.round(r.gap*10)/10,scrollWidth:r.scrollWidth,clientWidth:r.clientWidth,buttonHeight:r.lower.button.height,names:r.lower.names}))},null,2);
    status.textContent = failures.length ? 'FAIL: '+failures.join('; ') : 'PASS: '+rows.length+' browser geometry scenarios';
    show();
  } catch(error) { status.textContent='ERROR: '+error.stack; }
});
</script></body></html>`;
const preview = html.replace("</body>", `<script>window.renderScenario('primary'); requestAnimationFrame(()=>window.scrollTo(0,document.querySelector('.team.left').getBoundingClientRect().top+scrollY-12));</script></body>`);
const server = createServer((request, response) => {
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self'; connect-src 'none'; img-src data:; form-action 'none'");
  if (request.url === "/fixture") response.end(html);
  else if (request.url === "/") response.end(runner);
  else if (request.method === "GET" && request.url === "/preview") response.end(preview);
  else { response.statusCode = 404; response.end("Not found"); }
});
server.listen(0, "127.0.0.1", () => console.log(`Open isolated layout check: http://127.0.0.1:${server.address().port}/`));
