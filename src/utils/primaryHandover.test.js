import test from "node:test";
import assert from "node:assert/strict";
import { getPrimaryHandoverWarning, isObsoleteRemoteMatch } from "./primaryHandover.js";

test("offline Primary receives an emergency handover warning", () => {
  const warning = getPrimaryHandoverWarning({ hasCurrentPrimary: true, currentPrimaryOnline: false });
  assert.match(warning, /offline/i);
  assert.match(warning, /unsynchronized points/i);
});

test("recent heartbeat still requires a conservative handover warning", () => {
  const warning = getPrimaryHandoverWarning({ hasCurrentPrimary: true, currentPrimaryOnline: true });
  assert.match(warning, /synchronization cannot be verified/i);
  assert.match(warning, /pending result operations/i);
});

test("no existing Primary requires no handover confirmation", () => {
  assert.equal(getPrimaryHandoverWarning({ hasCurrentPrimary: false, currentPrimaryOnline: true }), null);
});

test("a completed remote match cannot restore over a local New Match reset", () => {
  assert.equal(isObsoleteRemoteMatch({
    localMatchStatus: "idle",
    remoteIdentity: "qf1",
    obsoleteIdentity: "qf1",
  }), true);
  assert.equal(isObsoleteRemoteMatch({
    localMatchStatus: "idle",
    remoteIdentity: "qf2",
    obsoleteIdentity: "qf1",
  }), false);
  assert.equal(isObsoleteRemoteMatch({
    localMatchStatus: "live",
    remoteIdentity: "qf1",
    obsoleteIdentity: "qf1",
  }), false);
});
