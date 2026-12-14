import test from "node:test";
import assert from "node:assert/strict";
import { audioPanelState } from "./audioPanelState.js";
import { nextAudioAssignment, assignmentMatches } from "./audioManagement.js";

const primary = { id: "p", mode: "primary", authorityEpoch: 4, primaryAssignmentEpoch: 4, requiresManualPull: true, authorityTournamentId: "t" };
const projector = { id: "j", mode: "projector" };
const standby = { id: "s", mode: "standby" };
const active = { id: "a", mode: "active" };
const wrongPrimary = { ...primary, id: "wrong", authorityEpoch: 3 };
const authority = { deviceId: "p", epoch: 4, tournamentId: "t" };
const game = { matchStatus: "idle", prematch: { tournamentMatchId: "QF1" }, preparationSessionId: "prep" };
const input = { activeTournament: { id: "t" }, devices: [primary, projector, standby, active, wrongPrimary], localDevice: { permissions: ["admin"], userId: "admin", _serverVerified: true }, uid: "admin", tabGranted: true, syncStatus: "connected", live: { tournamentId: "t", verified: true, data: { authority, gameState: game } } };
const state = (overrides = {}, data = input.live.data) => audioPanelState({ ...input, live: { ...input.live, data }, ...overrides });

test("audio selection requires confirmed match identity even when a Primary is assigned", () => {
  for (const data of [{}, { authority }, { authority, gameState: { matchStatus: "idle", prematch: {} } }]) {
    const result = state({}, data);
    assert.equal(result.canDisable, true);
    assert.ok(result.rows.every(row => !row.canAssign));
    assert.match(result.assignmentReasons.join(), /Select a match in Primary Prematch/);
  }
});

test("a prepared, live or paused match allows only current Primary and Projector, even without heartbeat", () => {
  for (const matchStatus of ["idle", "live", "paused"]) {
    const result = state({}, { authority, gameState: { ...game, matchStatus } });
    assert.deepEqual(result.rows.filter(row => row.canAssign).map(row => row.device.id), ["p", "j"]);
    assert.match(result.rows.at(-1).reasons.join(), /Primary authority/);
    assert.match(result.rows[2].reasons.join(), /Only the current Primary/);
    assert.equal(result.rows[0].pullRequired, true);
  }
});

test("audio assignment reports every authorization, synchronization and session gate without weakening Disable All", () => {
  const cases = [
    [{ tabGranted: false }, /recovery lock/], [{ uid: "other" }, /authorized Admin/],
    [{ localDevice: { ...input.localDevice, _serverVerified: false } }, /Admin device/],
    [{ syncStatus: "cached" }, /registered devices/], [{ syncStatus: "error" }, /Device synchronization failed/],
    [{ activeTournament: null }, /No active tournament/], [{ activeTournament: undefined }, /active tournament confirmation/],
    [{ live: { ...input.live, verified: false } }, /match state/], [{ live: { ...input.live, tournamentId: "other" } }, /match state/],
    [{ live: null, liveError: "permission-denied" }, /Permission denied/], [{ audioBusy: true }, /in progress/],
  ];
  for (const [overrides, reason] of cases) {
    const result = state(overrides);
    assert.equal(result.canDisable, false);
    assert.ok(result.rows.every(row => !row.canAssign));
    assert.match(result.controlsReasons.join(), reason);
  }
  const many = state({ tabGranted: false, syncStatus: "cached", audioBusy: true }, { authority });
  assert.equal(many.assignmentReasons.length, 4);
});

test("recorded audio ownership is scope-bound, exclusive, and does not imply playback before Pull", () => {
  const p = nextAudioAssignment(null, { tournamentId: "t", game, device: primary, authority });
  const j = nextAudioAssignment(p, { tournamentId: "t", game, device: projector, authority });
  const withAssignment = assignment => state({}, { authority, gameState: game, audioAssignment: assignment });
  assert.equal(withAssignment(p).owner.id, "p");
  assert.equal(withAssignment(p).assigned, true);
  assert.equal(assignmentMatches({ assignment: p, game, device: primary, authority, tournamentId: "t" }), false);
  assert.equal(withAssignment(j).owner.id, "j");
  assert.equal(assignmentMatches({ assignment: j, game, device: projector, authority, tournamentId: "t" }), true);
  assert.equal(assignmentMatches({ assignment: j, game, device: primary, authority, tournamentId: "t" }), false);
  assert.equal(withAssignment({ ...j, tournamentId: "other" }).assigned, false);
  assert.equal(withAssignment({ ...j, scope: "old" }).assigned, false);
  assert.equal(state({ syncStatus: "cached" }, { authority, gameState: game, audioAssignment: j }).summary, "Unverified");
});
