import test from "node:test";
import assert from "node:assert/strict";
import { permissionsFor, resolveRoles } from "./rolePolicy.js";
import { scoreboardViewFor, displaySnapshotUpdate, readOnlyDescription, readOnlyWaitingMessage, tournamentWaitingMessage, liveErrorStatus, hasDisplayedMatch } from "./scoreboardView.js";
import { watchActiveTournament } from "./activeTournamentSubscription.js";
import { validatePullServerData } from "./pullStateValidation.js";

const snap = (data, fromCache = false, hasPendingWrites = false) => ({
  data: () => data, exists: () => data !== undefined, metadata: { fromCache, hasPendingWrites },
});
const auth = { deviceId: "primary", epoch: 1, tournamentId: "t" };

test("Admin-only and Viewer scoreboard route to display, Referee routes to scoring, projector stays display", () => {
  for (const roles of [["admin"], ["viewer"]]) {
    assert.equal(scoreboardViewFor(permissionsFor(resolveRoles({roles})), "scoreboard"), "display");
  }
  for (const roles of [["referee"], ["admin", "referee"]]) {
    const permissions = permissionsFor(resolveRoles({roles}));
    assert.equal(scoreboardViewFor(permissions, "scoreboard"), "scoring");
    assert.equal(scoreboardViewFor(permissions, "projector"), "display");
  }
});

test("confirmed missing public live document is a normal unassigned state, not connecting", () => {
  const update = displaySnapshotUpdate(snap(undefined));
  assert.equal(update.replace, true);
  assert.equal(update.game, null);
  assert.equal(update.status, "connected");
  assert.equal(readOnlyWaitingMessage(update.status, update.authority, update.game), "No Primary assigned for this tournament.");
});

test("cache and pending-write absence are not server-confirmed missing state", () => {
  const cached = displaySnapshotUpdate(snap(undefined, true));
  assert.equal(cached.replace, false);
  assert.equal(cached.status, "cached");
  assert.match(readOnlyWaitingMessage(cached.status, null, null), /server confirmation/i);
  assert.equal(displaySnapshotUpdate(snap(undefined, false, true)).status, "cached");
});

test("authority-only live projection waits for assigned Primary to start", () => {
  const update = displaySnapshotUpdate(snap({authority: auth, gameState: null, revision: 0}));
  assert.equal(readOnlyWaitingMessage(update.status, update.authority, update.game), "Waiting for Primary to start a match.");
  assert.equal(validatePullServerData({serverData: {authority: auth, tournamentId: "t"}, tournamentId: "t"}).hasLiveMatch, false);
});

test("preparation and New Match transitions cannot show obsolete game at same revision", () => {
  const game = {matchStatus: "live", prematch: {matchId: "QF1"}, revision: 1};
  assert.ok(hasDisplayedMatch(displaySnapshotUpdate(snap({authority: auth, gameState: game, revision: 1})).game));
  const cleared = displaySnapshotUpdate(snap({authority: auth, gameState: null, revision: 1}));
  assert.equal(cleared.game, null);
  assert.equal(cleared.replace, true);
  const idle = {matchStatus: "idle", prematch: {matchId: null}, revision: 1};
  assert.equal(hasDisplayedMatch(idle), false);
  assert.equal(readOnlyWaitingMessage("connected", auth, idle), "Waiting for Primary to start a match.");
  const prepared = {...idle, prematch: {matchId: "QF2"}};
  assert.equal(hasDisplayedMatch(prepared), true);
  assert.equal(readOnlyWaitingMessage("connected", auth, prepared), "Waiting for Primary to start a match.");
  assert.equal(readOnlyWaitingMessage("connected", auth, game), "");
});

test("read-only guidance distinguishes Admin, Referee standby/active and Viewer Projector", () => {
  const admin = readOnlyDescription({mode:"standby", permissions:["admin"]});
  assert.match(admin.title, /Standby/);
  assert.match(admin.guidance, /not authorized for scoring/);
  assert.match(admin.guidance, /Admin Panel/);
  for (const mode of ["standby", "active"]) {
    const referee = readOnlyDescription({mode, permissions:["referee"]});
    assert.match(referee.title, new RegExp(mode, "i"));
    assert.match(referee.guidance, /read-only/);
    assert.doesNotMatch(referee.guidance, /not authorized for scoring/);
  }
  assert.match(readOnlyDescription({mode:"projector", permissions:["viewer"]}).title, /Projector display/);
  assert.match(readOnlyDescription({mode:"primary", permissions:["referee"]}, true).guidance, /read-only/);
});

test("permission denial, synchronization failure, initial connection and no active tournament are distinct", () => {
  assert.equal(liveErrorStatus({code:"permission-denied"}), "permission-denied");
  assert.match(readOnlyWaitingMessage("permission-denied", null, null), /Permission denied/);
  assert.match(readOnlyWaitingMessage("error", null, null), /synchronization unavailable/);
  assert.match(readOnlyWaitingMessage("connecting", null, null), /Connecting to Firebase/);
  assert.match(tournamentWaitingMessage(undefined, null, true), /Connecting/);
  assert.match(tournamentWaitingMessage(null, null, true), /Tournament Management/);
  assert.match(tournamentWaitingMessage(null, null, false), /Ask the tournament administrator/);
  assert.match(tournamentWaitingMessage(undefined, "permission-denied", false), /Permission denied/);
});

test("cached missing active pointer only becomes no active tournament on verified snapshot without another listener", () => {
  let next, fail, configCount = 0, stopped = 0;
  const values = [], errors = [];
  const stop = watchActiveTournament({
    watchPointer(receive, error) { next=receive; fail=error; return () => stopped++; },
    watchConfig() { configCount++; return ()=>{}; },
    onChange: value => values.push(value), onError: error => errors.push(error),
  });
  next(snap(undefined, true));
  assert.equal(values.at(-1), undefined);
  next(snap(undefined));
  assert.equal(values.at(-1), null);
  fail({code:"permission-denied"});
  assert.equal(errors.at(-1).code, "permission-denied");
  assert.equal(configCount, 0);
  stop();
  assert.equal(stopped, 1);
});
