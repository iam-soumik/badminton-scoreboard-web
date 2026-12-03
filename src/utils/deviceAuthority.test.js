import test from "node:test";
import assert from "node:assert/strict";
import { canWriteLiveState, isLeaseFresh, nextAuthorityEpoch } from "./deviceAuthority.js";

test("primary can write when it owns the authority lease", () => {
  assert.deepEqual(canWriteLiveState({ device: { id: "p", mode: "primary" }, authority: { deviceId: "p", leaseUntil: Date.now() + 1000 } }).allowed, true);
});

test("standby devices cannot write live state", () => {
  assert.equal(canWriteLiveState({ device: { id: "s", mode: "standby" }, authority: null }).allowed, false);
});

test("active device cannot overwrite a fresh primary authority", () => {
  assert.equal(canWriteLiveState({
    device: { id: "a", mode: "active" },
    authority: { deviceId: "p", leaseUntil: Date.now() + 10000 },
    authorityDevice: { id: "p", mode: "primary" },
  }).reason, "authoritative-writer-active");
});

test("active device can claim authority after the previous lease expires", () => {
  assert.equal(canWriteLiveState({
    device: { id: "a", mode: "active" },
    authority: { deviceId: "p", leaseUntil: Date.now() - 1, epoch: 4 },
    authorityDevice: { id: "p", mode: "standby" },
  }).shouldClaim, true);
  assert.equal(nextAuthorityEpoch({ epoch: 4 }), 5);
  assert.equal(isLeaseFresh({ deviceId: "p", leaseUntil: Date.now() - 1 }), false);
});
