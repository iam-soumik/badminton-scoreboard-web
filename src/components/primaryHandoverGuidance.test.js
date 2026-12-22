import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { PrimaryHandoverNotice, PrimaryPullSteps, assignedPrimaryGuidance, hasPendingPrimaryPull } from "./PrimaryHandoverGuidance.js";
import { scoreboardPrimaryReady } from "../utils/liveMatchListener.js";
import { createAppNavigation } from "../utils/navigationSafety.js";

const pending = { id: "next", mode: "primary", _serverVerified: true, authorityTournamentId: "t", primaryAssignmentEpoch: 9, requiresManualPull: true };
const confirmed = { ...pending, requiresManualPull: false, lastPulledAuthorityEpoch: 9, manualPullConfirmedEpoch: 9 };
const details = { hasLiveMatch: true, authorityEpoch: 9, revision: 10 };
const render = (Component, props) => renderToStaticMarkup(createElement(Component, props));
const home = (device = pending, tabGranted = true) => render(PrimaryHandoverNotice, { device, tabGranted, navigate() {} });
const props = { device: pending, primaryAssignmentPending: true, primaryReady: false, pullStatus: "required", tabGranted: true, onPull() {}, onConfirm() {} };
const steps = extra => render(PrimaryPullSteps, { ...props, ...extra });
const disabled = (markup, label) => new RegExp('<button[^>]*disabled[^>]*>' + label + '</button>').test(markup);
const walk = (node, pred) => {
  if (!node || typeof node !== "object") return undefined;
  if (pred(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) {
    const found = walk(child, pred);
    if (found) return found;
  }
};
const action = (node, label) => walk(node, el => el.type === "button" && el.props.children === label);

test("Home displays immediate handover notice for newly promoted Primary; repeated render/refresh is record-driven", () => {
  for (const device of [pending, {...pending}, {...pending, requiresManualPull: false, manualPullConfirmedEpoch: 8}]) {
    assert.match(home(device), /Primary device.*Action required/);
    assert.match(home(device), /Open the Scoreboard and pull the latest match state/);
    assert.match(home(device), /Scoring remains disabled/);
    assert.match(home(device), /Go to Scoreboard/);
  }
  assert.match(home({...confirmed, _serverVerified: false}), /confirmation is not yet server verified/);
});

test("Home CTA invokes existing navigation to Scoreboard only on explicit click; no Pull or confirm runs", () => {
  const visits = [];
  const win = { history: { state: null, pushState(state) {this.state=state;}, replaceState(state) {this.state=state;}, back() {} }, addEventListener() {}, removeEventListener() {} };
  const nav = createAppNavigation({ win, scope: "test", initialScreen: "menu", commit: screen => visits.push(screen),
    present: () => assert.fail("Unexpected prompt entering Scoreboard"), reasons: () => ["Primary handover is incomplete"], allowed: () => true });
  const btn = action(PrimaryHandoverNotice({ device: pending, tabGranted: true, navigate: nav.navigate }), "Go to Scoreboard");
  assert.deepEqual(visits, []);
  btn.props.onClick();
  assert.deepEqual(visits, ["scoreboard"]);
  nav.dispose();
});

test("Admin instructions target the assigned Primary device, and existing warning and explicit assignment dialog are retained", () => {
  assert.match(assignedPrimaryGuidance, /On the assigned Primary device, open Scoreboard.*Pull Latest Match State.*Confirm Restored State/);
  const admin = readFileSync(new URL("../pages/AdminPanel.jsx", import.meta.url), "utf8");
  assert.match(admin, /window\.confirm\(.*assignedPrimaryGuidance/);
  assert.match(admin, /getPrimaryHandoverWarning/);
  assert.match(admin, /d\.id === \(localDevice\?\.id \|\| localDevice\?\.deviceId\) && tabGranted === true/);
});

test("Scoreboard step 1 highlights existing Pull and does not invoke it automatically", () => {
  let calls = 0;
  const view = PrimaryPullSteps({...props, onPull: () => calls++});
  const btn = action(view, "Pull Latest Match State");
  assert.equal(btn.props.disabled, false);
  assert.equal(calls, 0);
  btn.props.onClick(); assert.equal(calls, 1);
  assert.match(steps(), /aria-current="step">Pull Latest Match State/);
  assert.doesNotMatch(steps(), /<button[^>]*>Confirm Restored State/);
});

test("Pull success guides review and explicit confirmation, including no live match", () => {
  let calls=0;
  const view=PrimaryPullSteps({...props, pullDetails: details, pullStatus: "pulled", onConfirm:()=>calls++});
  const btn=action(view,"Confirm Restored State");
  assert.equal(calls,0); btn.props.onClick(); assert.equal(calls,1);
  assert.match(steps({pullDetails: details,pullStatus:"pulled"}), /aria-current="step">Review and Confirm/);
  assert.match(steps({pullDetails: details,pullStatus:"pulled"}), /scores, players, positions and rally history/);
  assert.match(steps({pullDetails:{...details,hasLiveMatch:false},pullStatus:"pulled"}), /Confirm only if this is expected/);
});

test("failed Pull retains inline error and existing Pull retry, no scoring-ready message", () => {
  const markup=steps({pullStatus:"failed",pullError:"Connection failed"});
  assert.match(markup,/ui-message--error.*Connection failed.*retry Pull/);
  assert.equal(disabled(markup,"Pull Latest Match State"),false);
  assert.doesNotMatch(markup,/Primary ready for scoring/);
});

test("confirmation failure offers fresh Pull using the existing handler, not a no-op confirmation button", () => {
  const markup=steps({pullDetails:details,pullStatus:"failed",pullError:"Confirmation denied"});
  assert.match(markup,/Confirmation denied/);
  assert.match(markup,/<button[^>]*>Retry Pull Latest Match State/);
  assert.doesNotMatch(markup,/<button[^>]*>Confirm Restored State/);
});

test("busy actions disabled; acknowledged confirmation waits for actual readiness, then removes warnings", () => {
  assert.ok(disabled(steps({pullStatus:"pulling"}),"Pulling…"));
  assert.ok(disabled(steps({pullDetails:details,pullStatus:"confirming"}),"Confirming…"));
  assert.match(steps({pullDetails:details,pullStatus:"confirmed"}),/Confirmation acknowledged.*Do not score yet/);
  const primaryReady=scoreboardPrimaryReady({recoveryReady:true,authorityMatchesDevice:true,primaryAssignmentPending:false,device:confirmed,pullStatus:"confirmed"});
  const markup=steps({device:confirmed,primaryAssignmentPending:false,primaryReady,pullDetails:details,pullStatus:"confirmed",pullError:"old error"});
  assert.match(markup,/Primary ready for scoring/);
  assert.doesNotMatch(markup,/Action required|old error|<button/);
  assert.equal(home(confirmed),"");
});

test("demotion and closed registration remove stale Pull guidance; normal confirmed Primary has no mandatory Pull warning", () => {
  for(const device of [{...pending,mode:"standby"},{...pending,mode:"active"},{...pending,retired:true},{...pending,deleted:true},confirmed]){
    assert.equal(hasPendingPrimaryPull(device),false);
    assert.equal(home(device),"");
    assert.equal(steps({device,primaryAssignmentPending:false,pullDetails:details,pullStatus:"pulled"}),"");
  }
});

test("additional browser tab cannot use Home CTA or Pull/confirm and receives owning-tab guidance", () => {
  assert.match(home(pending,false),/tab that owns this device/);
  assert.ok(disabled(home(pending,false),"Go to Scoreboard"));
  assert.ok(disabled(steps({tabGranted:false}),"Pull Latest Match State"));
  assert.ok(disabled(steps({tabGranted:false,pullDetails:details,pullStatus:"pulled"}),"Confirm Restored State"));
  let navigated=false;
  const btn=action(PrimaryHandoverNotice({device:pending,tabGranted:false,navigate:()=>{navigated=true;}}),"Go to Scoreboard");
  btn.props.onClick(); assert.equal(navigated,false);
});

test("unverified authority and outstanding recovery cannot be mistaken for ready scoring", () => {
  assert.match(steps({primaryAssignmentPending:false}),/Pull is not available yet/);
  assert.doesNotMatch(steps({primaryAssignmentPending:false}),/<button/);
  assert.match(steps({recoveryBlocked:true}),/Resolve the existing local recovery restriction/);
  assert.ok(disabled(steps({recoveryBlocked:true}),"Pull Latest Match State"));
  assert.ok(disabled(steps({recoveryBlocked:true,pullDetails:details,pullStatus:"pulled"}),"Confirm Restored State"));
  const primaryReady=scoreboardPrimaryReady({recoveryReady:false,authorityMatchesDevice:true,primaryAssignmentPending:false,device:confirmed,pullStatus:"confirmed"});
  assert.equal(primaryReady,false);
  assert.doesNotMatch(steps({device:confirmed,primaryAssignmentPending:false,primaryReady,pullStatus:"confirmed"}),/Primary ready for scoring/);
});

test("guidance CSS and production entry points retain existing handlers and navigation", () => {
  const css=readFileSync(new URL("../index.css",import.meta.url),"utf8");
  assert.match(css,/\.handover-guidance[^}]*flex-direction: column/);
  assert.match(css,/\.utility-btn\.handover-action[^}]*min-height: 44px[^}]*max-width: 100%[^}]*overflow-wrap: anywhere/);
  const scoreboard=readFileSync(new URL("../pages/ScoreboardScreen.jsx",import.meta.url),"utf8");
  assert.match(scoreboard,/onPull=\{handlePullLatestMatch\} onConfirm=\{confirmPulledState\}/);
  assert.match(scoreboard,/!sessionActive\.current \|\| !tabGranted/);
  const menu=readFileSync(new URL("../pages/MainMenu.jsx",import.meta.url),"utf8");
  assert.match(menu,/permissions\.referee && <PrimaryHandoverNotice device=\{device\} tabGranted=\{tabGranted\} navigate=\{navigate\}/);
});
