import test from "node:test";
import assert from "node:assert/strict";
import { createScoringEngine } from "../logic/scoringEngine.js";
import { audioScope, audioEligible, authorizedAdmin, nextAudioAssignment, assignmentMatches, shouldRevokeAudio, revokeAudio, revokeOnModeChange, revokeOnPrimaryHandover, createAudioController, newestAnnouncement } from "./audioManagement.js";
import { projectLive } from "./publicProjections.js";
import { writeAudioAssignment } from "./audioAssignmentTransaction.js";
import { createLatestStateSync } from "./latestStateSync.js";
import { validatePullServerData } from "./pullStateValidation.js";

const tournamentId = "outdoor";
const primary = { id: "p", mode: "primary", authorityEpoch: 1, primaryAssignmentEpoch: 1, manualPullConfirmedEpoch: 1, lastPulledAuthorityEpoch: 1, authorityTournamentId: tournamentId };
const projector = { id: "j", mode: "projector" };
const otherProjector = { id: "j2", mode: "projector" };
const authority = { deviceId: "p", epoch: 1, tournamentId };
const admin = { role: "admin", userId: "uid", mode: "standby" };
function engine(gameFormat = 15) {
  const e = createScoringEngine();
  e.loadPrematchData({ matchId: "qf1", tournamentMatchId: "qf1", matchLabel: "QF1", teamAId: "a", teamBId: "b", teamA: { name: "A", players: ["A1", "A2"] }, teamB: { name: "B", players: ["B1", "B2"] }, gameFormat });
  return e;
}
function point(e, team = "teamA") { e.addPoint(e.getState().courtSides.left === team ? "left" : "right"); }
function assign(game, device, previous, auth = authority) {
  return nextAudioAssignment(previous, { tournamentId, game, device, authority: auth, actorId: "admin" });
}
function data(e, assignment, auth = authority) { const gameState = e.getState(); return { gameState, revision: gameState.revision, authority: auth, audioAssignment: assignment }; }
function listener(device, options = {}) {
  const spoken = []; let cancellations = 0;
  const c = createAudioController({ play: text => spoken.push(text), cancel: () => cancellations++, ...options });
  return { c, spoken, get cancellations() { return cancellations; }, observe: (d, extra = {}) => c.observe({ data: d, verified: true, online: true, initialized: true, device, tournamentId, ...extra }) };
}

test("10L explicit ON: independent Primary and Projector play, passive Standby remains unavailable", () => {
  const e = engine(); e.startMatch(); const p = listener(primary), j = listener(projector);
  p.observe(data(e), { enabled: true }); j.observe(data(e), { enabled: true }); point(e); p.observe(data(e), { enabled: true }); j.observe(data(e), { enabled: true });
  assert.equal(p.spoken.length, 1); assert.deepEqual(j.spoken,p.spoken); assert.equal(j.c.manual("test"), true);
  assert.equal(audioEligible({ id: "new", mode: "standby" }, authority, tournamentId), false);
});
test("6B primary and projector eligibility is exclusive and authority-epoch bound", () => {
  const e = engine(); const game = e.getState(); const p = assign(game, primary);
  const check = (assignment, device, auth = authority) => assignmentMatches({ assignment, game, device, authority: auth, tournamentId });
  assert.equal(check(p, primary), true); assert.equal(check(p, projector), false);
  const j = assign(game, projector, p); assert.equal(j.revision, p.revision + 1);
  assert.equal(check(j, primary), false); assert.equal(check(j, projector), true);
  const off = assign(game, null, j); assert.equal(check(off, projector), false);
  for (const mode of ["active", "standby", "admin"]) assert.throws(() => assign(game, { id: mode, mode }), /eligible/);
  assert.throws(() => assign(game, { ...primary, authorityEpoch: 0 }), /eligible/);
});
test("6B assignment requires authorized actor identity, not a device role alone", () => {
  assert.equal(authorizedAdmin(admin, "uid"), true);
  assert.equal(authorizedAdmin(admin, "other"), false);
  assert.equal(authorizedAdmin({ ...admin, role: "referee" }, "uid"), false);
  assert.equal(authorizedAdmin(admin, null), false);
});

function transactionFixture(e) {
  const docs = new Map([["actor", admin], ["active", { tournamentId }], ["live", data(e)], ["p", primary], ["j", projector], ["j2", otherProjector], ["standby", { mode: "standby" }]]);
  const writes = [];
  const tx = { get: async ref => ({ data: () => docs.get(ref), exists: () => docs.has(ref) }), set: (ref, value, options) => { assert.equal(options.merge, true); writes.push([ref, structuredClone(value)]); docs.set(ref, { ...docs.get(ref), ...structuredClone(value) }); } };
  const run = (targetId, extra = {}) => writeAudioAssignment({ tx, actorRef: "actor", activeRef: "active", liveRef: "live", targetRef: targetId, actorId: "actor", targetId, uid: "uid", tournamentId, expectedScope: audioScope(e.getState()), timestamp: 123, ...extra });
  return { docs, writes, run };
}
for (const status of ["idle", "live", "paused"]) {
  test(`6B transaction updates only audio while ${status}, without scoring revisions or Undo changes`, async () => {
    const e = engine(); if (status !== "idle") { e.startMatch(); point(e); } if (status === "paused") e.pauseMatch();
    const f = transactionFixture(e); const before = structuredClone(f.docs.get("live"));
    const p = await f.run("p"); const j = await f.run("j"); const j2 = await f.run("j2"); const off = await f.run(null);
    assert.deepEqual([p.deviceId, j.deviceId, j2.deviceId, off.deviceId], ["p", "j", "j2", null]);
    assert.deepEqual([p.revision, j.revision, j2.revision, off.revision], [1, 2, 3, 4]);
    assert.deepEqual(f.docs.get("live").gameState, before.gameState);
    assert.deepEqual(f.docs.get("live").authority, before.authority);
    assert.equal(f.docs.get("live").revision, before.revision);
    assert.ok(f.writes.every(([ref, payload]) => ref === "live" && Object.keys(payload).join() === "audioAssignment"));
  });
}
test("6B transactional rejection of unauthorized, ineligible, stale match selection and wrong tournament", async () => {
  const e = engine(), f = transactionFixture(e);
  await assert.rejects(f.run("p", { uid: "intruder" }), /Admin/);
  await assert.rejects(f.run("standby"), /eligible/);
  await assert.rejects(f.run("j", { expectedScope: "previous" }), /preparation changed/i);
  await assert.rejects(f.run("j", { tournamentId: "other" }), /tournament changed/i);
  assert.equal(f.writes.length, 0);
});
test("6B concurrent Admin requests serialize on one live document and last acknowledged assignment wins", async () => {
  const e = engine(), f = transactionFixture(e);
  // Model Firestore serializable transaction retries: contenders are committed
  // sequentially against the same authoritative document, never per-device flags.
  let queue = Promise.resolve();
  const transact = target => { const next = queue.then(() => f.run(target)); queue = next; return next; };
  const [a,b,c] = await Promise.all([transact("p"),transact("j"),transact("j2")]);
  assert.deepEqual([a.revision,b.revision,c.revision],[1,2,3]);
  assert.equal(f.docs.get("live").audioAssignment.deviceId, "j2");
});
test("10L Projector announces synchronized rally while explicitly muted Primary and passive Standby remain silent", () => {
  const e = engine(), a = assign(e.getState(), projector);
  const p = listener(primary), j = listener(projector), s = listener({ id: "s", mode: "standby" });
  for (const l of [p,j,s]) l.observe(data(e,a), { enabled: l !== p });
  e.startMatch(); for (const l of [p,j,s]) l.observe(data(e,a), { enabled: l !== p });
  assert.match(j.spoken[0], /Game 1/);
  point(e); for (const l of [p,j,s]) l.observe(data(e,a), { enabled: l !== p });
  assert.equal(j.spoken.length, 2); assert.match(j.spoken[1], /1 0/);
  assert.equal(p.spoken.length, 0); assert.equal(s.spoken.length, 0);
});
test("6B Primary announces only acknowledged new events and pending snapshots do not speak", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(), primary), p = listener(primary);
  p.observe(data(e,a)); point(e);
  p.observe(data(e,a), { verified: false, pendingOnly: true }); assert.equal(p.spoken.length, 0);
  p.observe(data(e,a)); assert.equal(p.spoken.length, 1);
  for (let i=0;i<5;i++) p.observe(data(e,a)); assert.equal(p.spoken.length, 1);
});
test("6B hydration, refresh, remount, Pull confirmation and re-enable baseline silently", () => {
  const e = engine(); e.startMatch(); point(e); const a = assign(e.getState(), primary);
  const p = listener(primary); p.observe(data(e,a), { blocked: true });
  const restored = validatePullServerData({ serverData: { tournamentId, ...data(e,a) }, tournamentId });
  e.setFullState(restored.serverGame);
  p.observe(data(e,a)); assert.deepEqual(p.spoken, []);
  const refreshed = listener(primary); refreshed.observe(data(e,a)); assert.deepEqual(refreshed.spoken, []);
  const off = assign(e.getState(), null, a); p.observe(data(e,off), {enabled:false}); point(e);
  p.observe(data(e,off), {enabled:false}); const enabled = assign(e.getState(), primary, off); p.observe(data(e,enabled));
  assert.deepEqual(p.spoken, []); point(e); p.observe(data(e,enabled)); assert.equal(p.spoken.length, 1);
});
test("10L independent mute cancels prior output and enabling never announces unchanged score", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(), primary);
  const p = listener(primary), j = listener(projector); p.observe(data(e,a)); j.observe(data(e,a),{enabled:false}); point(e); p.observe(data(e,a));
  const b = assign(e.getState(), projector, a); p.observe(data(e,b),{enabled:false}); j.observe(data(e,b));
  assert.equal(p.cancellations, 1); assert.equal(j.spoken.length, 0);
  point(e); p.observe(data(e,b),{enabled:false}); j.observe(data(e,b));
  assert.equal(p.spoken.length, 1); assert.equal(j.spoken.length, 1);
  j.observe(data(e,assign(e.getState(), null,b)),{enabled:false}); assert.equal(j.cancellations, 1); assert.equal(j.c.manual("test"), false);
});
test("6B existing Projector assignment survives Primary handover but former Primary cannot retain audio", () => {
  const e = engine(); e.startMatch();
  const a = assign(e.getState(), projector), j = listener(projector); j.observe(data(e,a));
  const nextAuthority = { deviceId: "new", epoch: 2, tournamentId };
  j.observe(data(e,a,nextAuthority)); point(e); j.observe(data(e,a,nextAuthority)); assert.equal(j.spoken.length,1);
  const p = listener(primary), old = assign(e.getState(), primary);
  p.observe(data(e,old)); p.observe(data(e,old,nextAuthority));
  assert.equal(p.c.manual("test"),false);
  const promoted = { ...primary, id: "new", authorityEpoch: 2, primaryAssignmentEpoch: 2, manualPullConfirmedEpoch: 2, lastPulledAuthorityEpoch: 2 };
  assert.equal(assignmentMatches({ assignment: old, game:e.getState(), device:promoted, authority:nextAuthority,tournamentId }),false);
});
test("6B mode changes invalidate audio regardless of stale selected-device flag", () => {
  const e = engine(); const a = assign(e.getState(), projector); const j = listener(projector);
  j.observe(data(e,a)); j.observe(data(e,a), { device: { ...projector, mode:"standby" } });
  assert.equal(j.c.manual("test"),false); assert.equal(j.cancellations,1);
});
test("6B production revocation predicates preserve unrelated Projector and revoke promotion, demotion and obsolete epochs", () => {
  const e = engine(), p = assign(e.getState(), primary), j = assign(e.getState(), projector);
  assert.equal(revokeOnPrimaryHandover(j, "new", 2), false);
  assert.equal(revokeOnPrimaryHandover(j, "j", 2), true);
  assert.equal(revokeOnPrimaryHandover(p, "new", 2), true);
  assert.equal(revokeOnPrimaryHandover(p, "p", 2), true);
  assert.equal(revokeOnModeChange(j, "j", "standby"), true);
  assert.equal(revokeOnModeChange(j, "p", "standby"), false);
  assert.equal(revokeOnModeChange(j, "j", "projector"), false);
});
test("6B cached snapshots, disconnected devices and reconnection do not replay missed events", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(), projector), j = listener(projector);
  j.observe(data(e,a)); point(e); j.observe(data(e,a), { online:false });
  point(e); j.observe(data(e,a), { verified:false }); j.observe(data(e,a));
  assert.deepEqual(j.spoken, []); point(e); j.observe(data(e,a)); assert.equal(j.spoken.length,1);
  const off = assign(e.getState(), null,a); j.observe(data(e,off), {enabled:false});
  j.observe(data(e,a), {enabled:false}); point(e); j.observe(data(e,a), {enabled:false}); assert.equal(j.spoken.length,1); assert.equal(j.c.manual("test"),false);
});
test("6B stale timestamps are dropped even when browser missed a network disconnect", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(), projector);
  const j = listener(projector, { now: () => Date.now() + 20000 });
  j.observe(data(e,a)); point(e); j.observe(data(e,a)); assert.deepEqual(j.spoken,[]);
});
test("6B New Match and reselecting same fixture revoke assignment, distinct preparation token persists through Pull", () => {
  const e = engine(), original = e.getState(), a = assign(original, projector);
  e.startMatch(); assert.equal(audioScope(e.getState()),audioScope(original));
  e.startNewMatch(); const fresh = e.getState(); assert.equal(audioScope(fresh),null);
  assert.equal(shouldRevokeAudio(a, original, fresh),true);
  const off = revokeAudio(a,tournamentId,fresh,"p"); assert.equal(off.deviceId,null);
  const replacement = engine().getState(); assert.notEqual(audioScope(replacement),audioScope(original));
  assert.equal(shouldRevokeAudio(a,original,replacement),true);
  assert.equal(assignmentMatches({assignment:a,game:replacement,device:projector,authority,tournamentId}),false);
});
test("10L tournament boundaries and returning to a tournament with explicit local OFF stay muted", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(),projector), j = listener(projector);
  j.observe(data(e,a)); const off = revokeAudio(a,tournamentId,e.getState(),"admin");
  j.observe({...data(e,a), tournamentId}, { tournamentId:"indoor" }); assert.equal(j.c.manual("test"),false);
  j.observe(data(e,off), {enabled:false}); point(e); j.observe(data(e,off), {enabled:false}); assert.equal(j.spoken.length,0);
});
test("6B Undo and re-score same score uses new event ID; metadata-only court update is silent", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(),projector), j = listener(projector);
  j.observe(data(e,a)); point(e); j.observe(data(e,a)); const first = e.getState().rallyHistory[0].eventId;
  e.undo(); j.observe(data(e,a)); assert.equal(j.spoken.length,1); point(e); j.observe(data(e,a));
  assert.notEqual(e.getState().rallyHistory[0].eventId,first); assert.equal(j.spoken.length,2);
  e.pauseMatch(); j.observe(data(e,a)); e.resumeMatch(); j.observe(data(e,a)); assert.equal(j.spoken.length,2);
});
test("6B coalesced snapshots announce at most newest fresh rally, not a backlog or duplicate initial state", () => {
  const e = engine(), a = assign(e.getState(),projector), j = listener(projector);
  j.observe(data(e,a)); e.startMatch(); point(e); point(e); point(e);
  j.observe(data(e,a)); assert.equal(j.spoken.length,1); assert.match(j.spoken[0],/3 0/);
  j.observe(data(e,a)); assert.equal(j.spoken.length,1);
});
test("6B game and match completion, service over, tied scores and deciding court change derive from real rally events", () => {
  const e = engine(); e.startMatch(); point(e,"teamB"); assert.match(newestAnnouncement(e.getState(),0).text,/Service over/);
  for(let i=0;i<14;i++) { point(e,"teamA"); if(i<13) point(e,"teamB"); }
  assert.match(newestAnnouncement(e.getState(),0).text,/14 14\.$/);
  point(e,"teamA"); point(e,"teamA"); assert.match(newestAnnouncement(e.getState(),0).text,/Game over/);
  e.clearLastSetResult(); e.startMatch(); for(let i=0;i<15;i++) point(e,"teamB");
  e.clearLastSetResult(); e.startMatch(); for(let i=0;i<8;i++) point(e);
  assert.match(newestAnnouncement(e.getState(),0).text,/Change court sides/);
  e.confirmThirdSetSwap(); for(let i=0;i<7;i++) point(e);
  assert.match(newestAnnouncement(e.getState(),0).text,/wins the match/);
});
for (const format of [15, 21]) test(`${format}-point tied scores announce only the score, without the former Deuce suffix`, () => {
  const e = engine(format); e.startMatch();
  for (let i = 1; i <= format; i++) {
    point(e, "teamA"); point(e, "teamB");
    if (i < format - 1) continue;
    const game = e.getState(), event = newestAnnouncement(game, 0);
    assert.equal(game.score.teamA, i); assert.equal(game.score.teamB, i);
    assert.match(event.text, new RegExp(`${i} ${i}\\.$`));
    assert.doesNotMatch(event.text, /deuce/i);
    const publicGame = projectLive({ gameState: game, revision: game.revision }).gameState;
    assert.equal(newestAnnouncement(publicGame, 0).text, event.text);
    // A legacy publisher's event is spoken without the suffix, retaining dedup identity.
    const legacy = { ...publicGame.latestAnnouncement, text: `${event.text} Deuce.` };
    assert.deepEqual(newestAnnouncement({ latestAnnouncement: legacy }, 0), publicGame.latestAnnouncement);
    assert.equal(newestAnnouncement({ latestAnnouncement: legacy }, legacy.revision), null);
    assert.match(legacy.text, /Deuce\.$/);
  }
});
test("10L playback initialization remains local and silent until activation and confirmation", () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(),primary), p = listener(primary);
  p.observe(data(e,a),{initialized:false}); point(e); p.observe(data(e,a),{initialized:false});
  assert.equal(p.c.manual("test"),false); p.observe(data(e,a)); assert.equal(p.spoken.length,0);
  assert.equal(p.c.manual("test"),true); assert.deepEqual(p.spoken,["test"]);
});
test("6B scoring sync coalescer is unaffected by audio-only updates and no announcement writes are made", async () => {
  const e = engine(); e.startMatch(); const a = assign(e.getState(),projector), j = listener(projector);
  let writes = 0; const sync = createLatestStateSync({write: async g => {writes++; return {acknowledgedRevision:g.revision};}});
  await sync.enqueue(e.getState()); j.observe(data(e,a));
  const switched = assign(e.getState(),otherProjector,a); j.observe(data(e,switched));
  await sync.enqueue(e.getState()); assert.equal(writes,1);
  point(e); await sync.enqueue(e.getState()); assert.equal(writes,2);
  assert.equal(j.spoken.length,0);
});

test("10L delayed legacy assignment cannot override mute; previous preparation cannot restore playback", () => {
  const e = engine(); e.startMatch();
  const a = assign(e.getState(), projector), j = listener(projector);
  j.observe(data(e,a)); const off = assign(e.getState(),null,a);
  j.observe(data(e,off),{enabled:false}); point(e);
  j.observe(data(e,{...a,revision:off.revision}),{enabled:false}); assert.equal(j.c.manual("test"),false);
  j.observe(data(e,off),{enabled:false}); const next = engine(); const b = assign(next.getState(),projector,off);
  j.observe(data(next,b)); j.observe(data(e,a)); assert.equal(j.c.manual("test"),false);
  j.observe(data(next,b)); next.startMatch(); j.observe(data(next,b));
  assert.equal(j.spoken.length,1); assert.match(j.spoken[0],/Game 1/);
});

test("6B browser speech adapter cancels previous speech and never retains a stale queue", async () => {
  const { createSpeechOutput } = await import("./speak.js");
  const oldWindow = globalThis.window, oldUtterance = globalThis.SpeechSynthesisUtterance;
  const spoken = []; let cancels = 0;
  globalThis.window = { speechSynthesis: { cancel(){cancels++;}, speak(u){spoken.push(u.text);} } };
  globalThis.SpeechSynthesisUtterance = class { constructor(text){this.text=text;} };
  try {
    const out = createSpeechOutput();
    out.play("one"); out.play("two"); out.cancel();
    assert.deepEqual(spoken,["one","two"]); assert.equal(cancels,2);
  } finally {
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldUtterance === undefined) delete globalThis.SpeechSynthesisUtterance; else globalThis.SpeechSynthesisUtterance = oldUtterance;
  }
});

test("10L legacy cleanup requires reviewed scope and assignment revision, without changing score or authority",async()=>{
  const e=engine(), f=transactionFixture(e); const a=await f.run("j");
  await assert.rejects(f.run(null,{expectedAssignmentRevision:a.revision-1}),/assignment changed/i);
  await assert.rejects(f.run(null,{expectedAssignmentRevision:a.revision,expectedScope:"other"}),/preparation changed/i);
  const before=structuredClone(f.docs.get("live"));
  const off=await f.run(null,{expectedAssignmentRevision:a.revision}); assert.equal(off.deviceId,null);
  assert.deepEqual(f.docs.get("live").gameState,before.gameState); assert.deepEqual(f.docs.get("live").authority,before.authority);
});

for (const format of [15, 21]) test("10N-A service changes keep server-first scores through game and match point in " + format, () => {
  const e = engine(format);
  for (let game = 1; game <= 2; game++) {
    e.startMatch();
    const spoken = () => newestAnnouncement(e.getState(), 0).text;
    assert.match(spoken(), /to serve\. Love all\.$/);
    point(e, "teamA");
    point(e, "teamA");
    for (let i = 1; i < format; i++) {
      point(e, "teamB");
      assert.equal(spoken(), (i === 1 ? "Service over. " : "") + i + " 2.");
    }
    const state = e.getState();
    assert.equal(projectLive({gameState: state}).gameState.latestAnnouncement.text, spoken());
    point(e, "teamB");
    assert.match(spoken(), game === 1 ? /^Game over\./ : /wins the match/);
    if (game === 1) e.clearLastSetResult();
  }
});

test("10N-A older public service phrases lose only the server identification", () => {
  const event = { key: "event", timestamp: 1, revision: 2, text: "Service over. A. Singh & B to serve. 8 5. Change court sides." };
  assert.deepEqual(newestAnnouncement({ latestAnnouncement: event }, 1), { ...event, text: "Service over. 8 5. Change court sides." });
  assert.equal(newestAnnouncement({ latestAnnouncement: event }, 2), null);
});
