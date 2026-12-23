import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { createElement, useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GUIDE_CONTENT, GUIDE_CATEGORIES } from "./guideContent.js";
import { createGuideAccess, permittedGuideSections, resolveGuideSection, searchGuide, groupGuideSections } from "./guideAccess.js";
import { GuideAccessContext } from "./guideContext.js";
import GuideHelp from "../components/GuideHelp.js";
import { canOpenScreen, permissionsFor, resolveRoles } from "./rolePolicy.js";
import { createScoringEngine } from "../logic/scoringEngine.js";

const access = (roles, mode = "standby") => createGuideAccess(roles, mode);
const ids = value => permittedGuideSections(value).map(s => s.id);
const source = relative => readFileSync(new URL(relative, import.meta.url), "utf8");
const render = (value, element) => renderToStaticMarkup(createElement(GuideAccessContext.Provider, { value }, element));
function loadGuide(query = "", hooks) {
  const url = new URL("../pages/UserGuideScreen.jsx", import.meta.url);
  const require = createRequire(url), module = { exports: {} };
  const code = transformSync(readFileSync(url, "utf8"), { loader: "jsx", jsx: "automatic", format: "cjs" }).code;
  new Function("require", "module", "exports", code)(name => name === "react" ? hooks || { useContext, useState: () => [query, () => {}] } : require(name), module, module.exports);
  return module.exports.default;
}
const view = (value, query = "") => render(value, createElement(loadGuide(query)));
const printed = markup => [...markup.matchAll(/data-topic-id="([^"]+)"/g)].map(m => m[1]);
const screenTopics = markup => [...markup.matchAll(/class="guide-topic" id="guide-([^"]+)"/g)].map(m => m[1]);
const adminOnly = ["quick-admin", "tournaments", "team-management", "match-delete", "accounts", "devices", "admin-handover", "admin-switch", "admin-update"];
const primaryOnly = ["quick-referee-primary", "prematch", "scoring", "finish-match", "primary-audio", "primary-offline", "pending-result", "primary-update"];

test("every approved role can open How to Use; pending, disabled and malformed accounts cannot", () => {
  for (const roles of [["admin"], ["referee"], ["viewer"], ["admin", "referee"]]) assert.equal(canOpenScreen("guide", permissionsFor(roles)), true);
  for (const account of [null, {}, { roles: [] }, { roles: ["viewer"], disabled: true }, { roles: ["admin", "root"] }]) {
    const value = access(resolveRoles(account));
    assert.equal(canOpenScreen("guide", value.permissions), false);
    assert.deepEqual(ids(value), []);
    assert.equal(view(value), "");
  }
});
test("admin, referee and viewer topics respect actual screen permissions in every mode", () => {
  for (const mode of ["primary", "active", "standby", "projector", null]) {
    for (const roles of [["admin"], ["referee"], ["viewer"], ["admin", "referee"], ["viewer", "referee"]]) {
      const value = access(roles, mode), permitted = ids(value);
      for (const id of adminOnly) assert.equal(permitted.includes(id), roles.includes("admin"), id);
      for (const id of primaryOnly) assert.equal(permitted.includes(id), roles.includes("referee") && mode === "primary", id);
      assert.equal(permitted.includes("teams"), roles.includes("admin") || roles.includes("referee"));
      assert.equal(permitted.includes("history"), roles.includes("admin") || roles.includes("referee"));
      assert.equal(permitted.includes("local-recovery"), roles.includes("referee"));
      assert.equal(permitted.includes("projector-audio"), canOpenScreen("projector", value.permissions));
      for (const section of permittedGuideSections(value)) assert.equal(canOpenScreen(section.screen, value.permissions), true);
    }
  }
});
test("multi-role guide is the permission union without promoting a non-referee device", () => {
  const a = ids(access(["admin"], "standby")), r = ids(access(["referee"], "standby"));
  const union = new Set([...a, ...r]); union.delete("standby-display");
  assert.deepEqual(new Set(ids(access(["admin", "referee"], "standby"))), union);
  assert.equal(access(["admin"], "primary").mode, null);
  assert.equal(access(["viewer"], "primary").mode, null);
});
test("Standby is passive, promotion unlocks Primary topics, demotion removes them immediately", () => {
  let value = access(["referee"], "standby");
  assert.ok(resolveGuideSection(value, "standby-referee"));
  assert.match(resolveGuideSection(value, "primary-pull").description, /only after promotion/);
  assert.equal(resolveGuideSection(value, "prematch"), null);
  value = access(["referee"], "primary"); assert.ok(resolveGuideSection(value, "prematch")); assert.equal(resolveGuideSection(value, "standby-referee"), null);
  value = access(["referee"], "active"); assert.equal(resolveGuideSection(value, "scoring"), null); assert.ok(resolveGuideSection(value, "active-mode"));
  assert.ok(resolveGuideSection(access(["viewer"], "standby"), "standby-display"));
});
test("direct or forged identifiers cannot access restricted topics", () => {
  const viewer = access(["viewer"], "standby");
  for (const id of [...adminOnly, ...primaryOnly, "history", "local-recovery", "../devices", "__proto__", "unknown"]) assert.equal(resolveGuideSection(viewer, id), null);
  assert.equal(resolveGuideSection(null, "safe-updates"), null);
  assert.deepEqual(ids(access(["admin", "fake"], "primary")), []);
});
test("search is case insensitive, multiword, and excludes every unauthorized result", () => {
  assert.ok(searchGuide(access(["admin"]), "SaVe RoLeS").some(s => s.id === "accounts"));
  assert.deepEqual(searchGuide(access(["viewer"]), "save roles"), []);
  assert.deepEqual(searchGuide(access(["referee"], "standby"), "start match").filter(s => s.id === "prematch"), []);
  assert.ok(searchGuide(access(["referee"], "primary"), "15 point").some(s => s.id === "scoring-rules"));
  for (const q of ["", " ", "audio", "recovery", "Primary", "Delete", "Admin", "not-a-real-control"]) {
    const value = access(["viewer"], "projector"); assert.ok(searchGuide(value, q).every(s => ids(value).includes(s.id)));
  }
});
test("real guide renders role, mode, app version, permitted nav and expanded print-only topics", () => {
  for (const value of [access(["viewer"], "projector"), access(["admin"]), access(["referee"], "primary"), access(["admin", "referee"], "active")]) {
    const markup = view(value);
    assert.match(markup, /How to Use/); assert.match(markup, /Account role/); assert.match(markup, /Device mode/); assert.match(markup, /Application version/); assert.match(markup, /Print \/ Save as PDF/);
    const grouped = groupGuideSections(permittedGuideSections(value)).flatMap(g => g.sections.map(s => s.id));
    assert.deepEqual(screenTopics(markup), grouped);
    assert.deepEqual(printed(markup), grouped);
    assert.equal(markup.includes('id="guide-accounts"'), value.permissions.admin);
    assert.equal(markup.includes('id="guide-scoring"'), value.permissions.referee && value.mode === "primary");
  }
});
test("search and no-result rendering cannot expand scope; print contains all and only permitted topics", () => {
  const value = access(["viewer"], "projector");
  const full = view(value), filtered = view(value, "initialize audio"), empty = view(value, "Save roles");
  assert.deepEqual(printed(filtered), printed(full)); assert.deepEqual(printed(empty), printed(full));
  assert.ok(screenTopics(filtered).includes("projector-audio")); assert.deepEqual(screenTopics(empty), []);
  assert.match(empty, /No guide topics match your search/); assert.doesNotMatch(empty, /data-topic-id="accounts"|id="guide-group-operating-procedures"/);
});
test("revocation, logout and mode changes remove restricted content from contextual, screen and print rendering", () => {
  const before = access(["admin", "referee"], "primary"), after = access(resolveRoles({ roles: ["viewer"] }), "standby");
  assert.ok(printed(view(before)).includes("accounts")); assert.ok(printed(view(before)).includes("scoring"));
  const markup = view(after); assert.doesNotMatch(markup, /id="guide-accounts"|data-topic-id="scoring"|User approval and account roles|Scoreboard scoring, Undo and court changes/);
  for (const value of [after, access([]), null]) assert.equal(render(value, createElement(GuideHelp, { sectionId: "devices" })), "");
  assert.match(render(before, createElement(GuideHelp, { sectionId: "devices" })), /Identify and assign devices/);
  assert.equal(view(null), "");
});
test("contextual help is a native disclosure, not an action, navigation or print handler", () => {
  const markup = render(access(["referee"], "primary"), createElement(GuideHelp, { sectionId: "primary-pull", label: "Mandatory Pull help" }));
  assert.match(markup, /<details[^>]*><summary>Mandatory Pull help<\/summary>/);
  assert.match(markup, /Confirm Restored State/); assert.doesNotMatch(markup, /<button|<a |<form/);
});
test("native print requires explicit button click and only calls window.print", () => {
  const previous = globalThis.window; let calls = 0;
  globalThis.window = { print() { calls++; } };
  try {
    const Guide = loadGuide("", { useContext: () => access(["viewer"]), useState: value => [value, () => {}] });
    const root = Guide(); assert.equal(calls, 0);
    const find = node => Array.isArray(node) ? node.map(find).find(Boolean) : node?.props?.className === "guide-print-button" ? node : node?.props ? find(node.props.children) : null;
    const print = find(root); assert.ok(print); print.props.onClick(); assert.equal(calls, 1);
  } finally { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; }
});
test("local guide catalog is complete and has unique stable topic IDs and approved categories", () => {
  const all = new Set(GUIDE_CONTENT.map(s => s.id)); assert.equal(all.size, GUIDE_CONTENT.length);
  for (const s of GUIDE_CONTENT) { assert.ok(GUIDE_CATEGORIES.includes(s.category)); assert.ok(s.title && s.description && s.steps.length && s.keywords.length, s.id); }
  for (const id of [...adminOnly, ...primaryOnly, "primary-pull", "projector", "results", "history", "recovery-conflict", "safe-updates"]) assert.ok(all.has(id), id);
});
test("guide code has no Firestore, fetch, cache lease, polling or operational action dependencies", () => {
  for (const file of ["./guideContent.js", "./guideAccess.js", "./guideContext.js", "../components/GuideHelp.js", "../pages/UserGuideScreen.jsx"]) {
    assert.doesNotMatch(source(file), /from\s+["'][^"']*(firebase|tournamentData|durableRecovery|matchSync|primaryAuthority)|\b(fetch|onSnapshot|getDocs|getDoc|setDoc|updateDoc|setInterval|setTimeout)\s*\(/, file);
  }
  const app = source("../App.jsx"); assert.match(app, /case "guide":/); assert.match(app, /createGuideAccess\(roles, deviceReady \? device\?\.mode : null\)/); assert.match(app, /<GuideAccessContext.Provider value=\{guideAccess\}>/);
  const css = source("../index.css"); assert.match(css, /@page guide-a4\s*\{\s*size: A4/); assert.match(css, /\.guide-print-only\s*\{ display: none/); assert.match(css, /\.user-guide \.guide-screen-only\s*\{ display: none !important/);
});
test("guide 15 and 21 point scoring cap descriptions match the real engine", () => {
  const rules = resolveGuideSection(access(["referee"], "primary"), "scoring-rules").steps.join(" ");
  for (const [format, cap, midpoint] of [[15, 21, 8], [21, 30, 11]]) {
    const e = createScoringEngine(); e.loadPrematchData({ matchId:"QF1", tournamentMatchId:"QF1", teamA:{name:"A",players:["A1","A2"]}, teamB:{name:"B",players:["B1","B2"]}, gameFormat:format }); e.startMatch();
    const point = team => e.addPoint(e.getState().courtSides.left === team ? "left" : "right");
    for (let n=0;n<cap-1;n++) { point("teamA"); point("teamB"); }
    assert.equal(e.getState().score.teamA, cap-1); assert.equal(e.getState().score.teamB, cap-1); point("teamA"); assert.deepEqual(e.getState().setResults[0], {teamA: cap, teamB: cap-1});
    assert.ok(rules.includes(`cap ${cap}`)); assert.ok(rules.includes(`court change at ${midpoint} points`));
  }
});

test("10N Devices help distinguishes legacy cleanup from local audio", () => {
  const guide = JSON.stringify(GUIDE_CONTENT);
  assert.doesNotMatch(guide, /Admin Panel > Audio|Admin Audio|admin-audio/);
  assert.match(GUIDE_CONTENT.find(item => item.id === "devices").steps.join(" "), /Clear legacy audio assignment.*Scoreboard or Projector Display/);
});
