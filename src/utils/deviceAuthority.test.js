import test from "node:test";
import assert from "node:assert/strict";
import { canWriteLiveState, canWritePermanentResult, isCurrentPrimary, isPrimaryPullConfirmed, nextAuthorityEpoch } from "./deviceAuthority.js";

test("primary can write when it owns the assigned authority epoch", () => {
  assert.deepEqual(canWriteLiveState({ device: { id: "p", mode: "primary", authorityEpoch: 3 }, authority: { deviceId: "p", epoch: 3 } }).allowed, true);
});

test("standby devices cannot write live state", () => {
  assert.equal(canWriteLiveState({ device: { id: "s", mode: "standby", authorityEpoch: 1 }, authority: { deviceId: "s", epoch: 1 } }).reason, "device-not-primary");
});

test("active devices cannot automatically take over", () => {
  assert.equal(canWriteLiveState({
    device: { id: "a", mode: "active", authorityEpoch: 5 },
    authority: { deviceId: "p", epoch: 5 },
  }).reason, "device-not-primary");
});

test("manual handover requires the newly assigned epoch and completed pull", () => {
  assert.equal(canWriteLiveState({
    device: { id: "a", mode: "primary", authorityEpoch: 5, requiresManualPull: true },
    authority: { deviceId: "a", epoch: 5 },
  }).reason, "manual-pull-required");
  assert.equal(nextAuthorityEpoch({ epoch: 4 }), 5);
  assert.equal(canWriteLiveState({
    device: { id: "a", mode: "primary", authorityEpoch: 5, requiresManualPull: false },
    authority: { deviceId: "a", epoch: 4 },
  }).reason, "obsolete-authority-epoch");
});

test("former Primary cannot save or delete a permanent result", () => {
  const permission = canWritePermanentResult({
    device: {
      id: "former-primary",
      mode: "standby",
      authorityEpoch: 8,
      manualPullConfirmedEpoch: 8,
    },
    authority: { deviceId: "new-primary", epoch: 9 },
  });
  assert.equal(permission.allowed, false);
  assert.equal(permission.reason, "device-not-primary");
});

test("permanent result writes require the current epoch and Pull confirmation", () => {
  assert.equal(canWritePermanentResult({
    device: { id: "p", mode: "primary", authorityEpoch: 4, primaryAssignmentEpoch: 4, requiresManualPull: false, manualPullConfirmedEpoch: null },
    authority: { deviceId: "p", epoch: 4 },
  }).reason, "manual-pull-confirmation-required");
  assert.equal(canWritePermanentResult({
    device: { id: "p", mode: "primary", authorityEpoch: 3, primaryAssignmentEpoch: 3, requiresManualPull: false, manualPullConfirmedEpoch: 3 },
    authority: { deviceId: "p", epoch: 4 },
  }).reason, "obsolete-authority-epoch");
});

test("browser refresh cannot treat an unconfirmed Pull as complete", () => {
  const assigned = {
    mode: "primary",
    primaryAssignmentEpoch: 7,
    requiresManualPull: false,
    lastPulledAuthorityEpoch: 7,
    manualPullConfirmedEpoch: null,
  };
  assert.equal(isPrimaryPullConfirmed(assigned), false);
  assert.equal(isPrimaryPullConfirmed({ ...assigned, manualPullConfirmedEpoch: 7 }), true);
});

test("a Primary assigned to another tournament must Pull again", () => {
  assert.equal(isPrimaryPullConfirmed({
    mode: "primary",
    authorityTournamentId: "old-tournament",
    primaryAssignmentEpoch: 2,
    lastPulledAuthorityEpoch: 2,
    manualPullConfirmedEpoch: 2,
  }, "new-tournament"), false);
  assert.equal(canWriteLiveState({
    device: { id: "p", mode: "primary", authorityEpoch: 2, authorityTournamentId: "old-tournament", primaryAssignmentEpoch: 2, manualPullConfirmedEpoch: 2 },
    authority: { deviceId: "p", epoch: 2 },
    tournamentId: "new-tournament",
  }).reason, "wrong-tournament-authority");
});

test("only the live authority owner and epoch is Primary-ready", () => {
  const former = { id: "device-a", mode: "standby", authorityEpoch: 4 };
  const current = { id: "device-b", mode: "primary", authorityEpoch: 5 };
  assert.equal(isCurrentPrimary({
    device: former,
    deviceId: "device-a",
    authority: { deviceId: "device-b", epoch: 5, tournamentId: "t1" },
    tournamentId: "t1",
  }), false);
  assert.equal(isCurrentPrimary({
    device: current,
    deviceId: "device-b",
    authority: { deviceId: "device-b", epoch: 5, tournamentId: "t1" },
    tournamentId: "t1",
  }), true);
  assert.equal(isCurrentPrimary({
    device: { ...current, authorityEpoch: 4 },
    deviceId: "device-b",
    authority: { deviceId: "device-b", epoch: 5, tournamentId: "t1" },
    tournamentId: "t1",
  }), false);
});

test("a former Primary loses Pull confirmation when demoted", () => {
  assert.equal(isPrimaryPullConfirmed({
    mode: "standby",
    primaryAssignmentEpoch: 5,
    requiresManualPull: false,
    lastPulledAuthorityEpoch: 5,
    manualPullConfirmedEpoch: 5,
  }, "t1"), true);
  assert.equal(canWriteLiveState({
    device: { id: "device-a", mode: "standby", authorityEpoch: 5 },
    authority: { deviceId: "device-b", epoch: 6 },
    tournamentId: "t1",
  }).allowed, false);
});
