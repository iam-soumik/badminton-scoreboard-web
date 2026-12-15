import test from "node:test";
import assert from "node:assert/strict";
import { Timestamp } from "firebase/firestore";
import { audioPanelState } from "./audioPanelState.js";
import { audioScope } from "./audioManagement.js";
import { resolveDeviceAccount } from "./deviceAccountIdentity.js";
import { timestampMillis, deviceActivityMillis, isConfirmedPrimaryDevice, sortAudioRows, selectDeviceGroups, indexDevicesByAccount, sortAssociatedDevices, mergeUserItems, selectUserItems, sortTournaments } from "./adminSorting.js";

const NOW = 1_800_000_000_000;
const recent = age => Timestamp.fromMillis(NOW - age);
// Same existing Admin Panel two-minute heartbeat classification. No current
// clock, actual device, Firebase project or network required for these tests.
const isOnline = heartbeat => timestampMillis(heartbeat) !== null && NOW - timestampMillis(heartbeat) < 120000;
const ids = records => records.map(record => record.id);
const uids = records => records.map(record => record.uid);
const freeze = items => Object.freeze(items.map(item => Object.freeze(item)));
const primary = { id: "p", mode: "primary", permissions: ["referee"], authorityEpoch: 4, authorityTournamentId: "t", primaryAssignmentEpoch: 4, requiresManualPull: true };
const authority = { deviceId: "p", epoch: 4, tournamentId: "t" };

test("10E timestamp normalization uses recorded Firestore, Date, numeric and legacy explicit-zone values; invalid/missing stay unknown", () => {
  assert.equal(timestampMillis(Timestamp.fromMillis(NOW)), NOW);
  assert.equal(timestampMillis(new Date(NOW)), NOW);
  assert.equal(timestampMillis(NOW), NOW);
  assert.equal(timestampMillis({ toDate: () => new Date(NOW) }), NOW);
  assert.equal(timestampMillis({ seconds: 100, nanoseconds: 123456000 }), 100123.456);
  assert.equal(timestampMillis({ seconds: 0, nanoseconds: 0 }), 0);
  assert.equal(timestampMillis(new Date(NOW).toISOString()), NOW);
  for (const value of [undefined, null, NaN, Infinity, new Date(NaN), "not a date", "2026-12-15", "123", { seconds: 12, nanoseconds: -1 }, { seconds: 12, nanoseconds: 1e9 }, { toMillis() { throw new Error("invalid"); } }]) {
    assert.equal(timestampMillis(value), null);
  }
});

test("10E device activity uses heartbeat, Pull confirmation and registration, not Admin-side authority edit timestamps", () => {
  assert.equal(deviceActivityMillis({ lastHeartbeat: recent(500), manualPullConfirmedAt: recent(100), createdAt: recent(10000), authorityClaimedAt: recent(1) }), NOW - 100);
  assert.equal(deviceActivityMillis({ createdAt: recent(90000) }), NOW - 90000);
  assert.equal(deviceActivityMillis({ authorityRevokedAt: recent(50), authorityReleasedAt: recent(10) }), null);
  assert.equal(deviceActivityMillis({}), null);
});

test("10E audio ordering uses existing assigned output, eligible recent Primary, eligible recent Projectors, other eligible and then ineligible", () => {
  const rows = freeze([
    { device: { id: "ineligible-new", mode: "standby", lastHeartbeat: recent(1) }, eligible: false, canAssign: false },
    { device: { id: "projector-old", mode: "projector", lastHeartbeat: recent(50000) }, eligible: true, canAssign: true },
    { device: { id: "stale-eligible", mode: "projector", lastHeartbeat: recent(400000) }, eligible: true, canAssign: true },
    { device: { id: "assigned-stale", mode: "projector", lastHeartbeat: recent(900000) }, eligible: true, canAssign: true },
    { device: { id: "projector-new", mode: "projector", lastHeartbeat: recent(2000) }, eligible: true, canAssign: true },
    { device: { ...primary, lastHeartbeat: recent(100000) }, eligible: true, canAssign: true },
    { device: { id: "ineligible-unknown", mode: "active" }, eligible: false, canAssign: false },
  ]);
  const before = rows.map(row => row.device.id);
  const sorted = sortAudioRows(rows, { assignedDeviceId: "assigned-stale", isOnline });
  assert.deepEqual(sorted.map(row => row.device.id), ["assigned-stale", "p", "projector-new", "projector-old", "stale-eligible", "ineligible-new", "ineligible-unknown"]);
  assert.deepEqual(rows.map(row => row.device.id), before);
  for (const row of sorted) assert.equal(row, rows.find(original => original.device.id === row.device.id));
  assert.equal(sortAudioRows(rows, { assignedDeviceId: null, isOnline })[0].device.id, "p");
});

for (const matchStatus of ["idle", "paused", "live"]) {
  test(`10E stale eligible Primary and Projector remain assignable in existing ${matchStatus} eligibility state`, () => {
    const devices = freeze([{ id: "standby", mode: "standby", lastHeartbeat: recent(1) }, { ...primary, lastHeartbeat: recent(400000) }, { id: "projector", mode: "projector", lastHeartbeat: recent(300000) }]);
    const gameState = { matchStatus, prematch: { tournamentMatchId: "QF1" } };
    const state = audioPanelState({ activeTournament: { id: "t" }, devices, localDevice: { permissions: ["admin"], userId: "admin", _serverVerified: true }, uid: "admin", tabGranted: true, syncStatus: "connected", live: { tournamentId: "t", verified: true, data: { authority, gameState, audioAssignment: { tournamentId: "t", deviceId: "projector", mode: "projector", scope: audioScope(gameState) } } } });
    assert.equal(state.assigned, true);
    const sorted = sortAudioRows(state.rows, { assignedDeviceId: state.owner.id, isOnline });
    assert.deepEqual(sorted.map(row => [row.device.id, row.eligible, row.canAssign]), [["projector", true, true], ["p", true, true], ["standby", false, false]]);
    assert.equal(sorted[1].pullRequired, true);
  });
}

const deviceRecords = freeze([
  { id: "offline-old", mode: "standby", lastHeartbeat: recent(700000), userId: "old" },
  { id: "projector-stale", mode: "projector", lastHeartbeat: recent(500000) },
  { id: "disabled-recent", mode: "active", lastHeartbeat: recent(1), userId: "disabled" },
  { id: "standby-new", mode: "standby", lastHeartbeat: recent(500), userId: "standby", nickName: "Front Court", systemName: "Android Chrome Mobile", authorityRevokedAt: recent(1) },
  { ...primary, lastHeartbeat: recent(900000), userId: "referee" },
  { id: "projector-new", mode: "projector", lastHeartbeat: recent(300) },
  { id: "active-mid", mode: "active", lastHeartbeat: recent(3000), userId: "active" },
  { id: "offline-new", mode: "standby", lastHeartbeat: recent(200000) },
  { id: "projector-disabled", mode: "projector", lastHeartbeat: recent(100), userId: "disabled" },
  { id: "missing", mode: "standby" },
]);
const accountMap = new Map([["disabled", { disabled: true, email: "disabled@example.test" }], ["standby", { displayName: "Court Referee", email: "court@example.test", roles: ["referee"] }]]);
const identities = new Map(deviceRecords.map(d => [d.id, resolveDeviceAccount(d, accountMap)]));
const groups = overrides => selectDeviceGroups({ devices: deviceRecords, identities, search: "", modeFilter: "all", onlineFilter: "all", isOnline, authority, tournamentId: "t", ...overrides });

test("10E confirmed current Primary leads ordinary devices, availability orders each group, disabled devices last and Projectors remain separate", () => {
  const result = groups();
  assert.deepEqual(ids(result.devices), ["p", "standby-new", "active-mid", "offline-new", "offline-old", "missing", "disabled-recent"]);
  assert.deepEqual(ids(result.projectors), ["projector-new", "projector-stale", "projector-disabled"]);
  assert.equal(result.count, deviceRecords.length);
  assert.equal(isConfirmedPrimaryDevice(primary, authority, "t"), true);
  assert.equal(isConfirmedPrimaryDevice(primary, { ...authority, epoch: 3 }, "t"), false);
  assert.equal(groups({ authority: null }).devices[0].id, "standby-new");
  assert.equal(deviceRecords[0].id, "offline-old");
});

test("10E device search by name, email, nickname, system, device ID and UID remains case-insensitive with mode/connection filters", () => {
  for (const search of ["COURT REFEREE", "COURT@EXAMPLE.TEST", "front court", "android chrome", "STANDBY-NEW", "standby"]) {
    const result = groups({ search, modeFilter: "standby", onlineFilter: "online" });
    assert.deepEqual(ids(result.devices), ["standby-new"]);
    assert.equal(result.projectors.length, 0);
  }
  assert.deepEqual(ids(groups({ modeFilter: "projector", onlineFilter: "offline" }).projectors), ["projector-stale"]);
  assert.equal(groups({ search: "no such device" }).count, 0);
});

test("10E equal or missing device timestamps break ties by stable ID, not snapshot delivery order", () => {
  const devices = freeze([{ id: "z" }, { id: "b", lastHeartbeat: recent(600000) }, { id: "a", lastHeartbeat: recent(600000) }, { id: "c" }, { id: "registered", createdAt: recent(800000) }]);
  const expected = ["a", "b", "registered", "c", "z"];
  assert.deepEqual(ids(sortAssociatedDevices(devices, isOnline)), expected);
  assert.deepEqual(ids(sortAssociatedDevices([...devices].reverse(), isOnline)), expected);
  assert.deepEqual(ids(devices), ["z", "b", "a", "c", "registered"]);
});

const users = freeze([
  { uid: "offline-edited", displayName: "Recently modified", email: "edited@example.test", roles: ["admin"], updatedAt: recent(1), disabled: false },
  { uid: "online-old", displayName: "Present older", roles: ["referee"], approvedAt: recent(500000) },
  { uid: "disabled", displayName: "Disabled user", roles: ["referee"], disabled: true, updatedAt: recent(2) },
  { uid: "no-device", displayName: "No device", roles: ["viewer"], approvedAt: recent(20000) },
  { uid: "online-new", displayName: "Present new", email: "present@example.test", roles: ["referee"], approvedAt: recent(500000) },
  { uid: "legacy", roles: ["viewer"] },
]);
const requests = freeze([
  { uid: "pending-older", status: "pending", requestedAt: recent(600000), email: "pending@example.test" },
  { uid: "rejected", status: "rejected", requestedAt: recent(700000), reviewedAt: recent(3) },
  { uid: "pending-newer", status: "pending", requestedAt: recent(1000) },
  { uid: "online-new", status: "approved", requestedAt: recent(700000), reviewedAt: recent(500000) },
  { uid: "pending-legacy", status: "pending" },
]);
const associatedDevices = freeze([
  { id: "off", userId: "offline-edited", lastHeartbeat: recent(500000) },
  { id: "new-off", userId: "online-new", lastHeartbeat: recent(400000) },
  { id: "new-online-second", userId: "online-new", lastHeartbeat: recent(20000) },
  { id: "old", userId: "online-old", lastHeartbeat: recent(70000) },
  { id: "new-online-first", userId: "online-new", lastHeartbeat: recent(500) },
  { id: "disabled-online", userId: "disabled", lastHeartbeat: recent(100) },
  { id: "unowned", lastHeartbeat: recent(10) },
]);
const items = freeze(mergeUserItems(users, requests));
const devicesByAccount = indexDevicesByAccount(associatedDevices);
const selectUsers = overrides => selectUserItems(items, { devicesByAccount, isOnline, statusFilter: "all", role: "all", search: "", ...overrides });

test("10E pending registration requests first, then enabled users with recent devices, other enabled users and disabled/rejected last", () => {
  assert.deepEqual(uids(selectUsers()), ["pending-newer", "pending-older", "pending-legacy", "online-new", "online-old", "offline-edited", "no-device", "legacy", "disabled", "rejected"]);
  assert.equal(items.filter(item => item.uid === "online-new").length, 1);
  // New account edit and disabled account's recent heartbeat cannot make
  // either account outrank users with a recently available enabled device.
  assert.deepEqual(uids(selectUsers({ statusFilter: "enabled" })), ["online-new", "online-old", "offline-edited", "no-device", "legacy"]);
  assert.equal(users[0].uid, "offline-edited");
  assert.equal(requests[0].uid, "pending-older");
});

test("10E user search and role/status filters still apply before sorting", () => {
  assert.deepEqual(uids(selectUsers({ statusFilter: "pending", search: "PENDING@EXAMPLE.TEST" })), ["pending-older"]);
  assert.deepEqual(uids(selectUsers({ statusFilter: "enabled", role: "referee", search: "PRESENT" })), ["online-new", "online-old"]);
  assert.deepEqual(uids(selectUsers({ search: "OFFLINE-EDITED" })), ["offline-edited"]);
  assert.deepEqual(selectUsers({ statusFilter: "pending", role: "referee" }), []);
});

test("10E associated device lists use recent first, then stale, with newest activity and original grouping untouched", () => {
  assert.deepEqual(ids(devicesByAccount.get("online-new")), ["new-off", "new-online-second", "new-online-first"]);
  assert.deepEqual(ids(sortAssociatedDevices(devicesByAccount.get("online-new"), isOnline)), ["new-online-first", "new-online-second", "new-off"]);
  assert.equal(devicesByAccount.has(undefined), false);
  const newDevices = indexDevicesByAccount(associatedDevices.map(d => d.id === "old" ? { ...d, lastHeartbeat: recent(1) } : d));
  assert.deepEqual(uids(selectUsers({ devicesByAccount: newDevices, statusFilter: "enabled" })).slice(0, 2), ["online-old", "online-new"]);
});

test("10E active tournament is first, other tournaments use latest update/creation, missing/equal timestamps use IDs and active changes re-sort", () => {
  const tournaments = freeze([
    { id: "legacy-z", name: "A" }, { id: "z-updated", name: "B", updatedAt: recent(1000) },
    { id: "active", name: "Z", createdAt: recent(900000) }, { id: "new-created", createdAt: recent(1) },
    { id: "legacy-a", name: "Y" }, { id: "a-updated", updatedAt: recent(1000), createdAt: recent(600000) },
  ]);
  assert.deepEqual(ids(sortTournaments(tournaments, "active")), ["active", "new-created", "a-updated", "z-updated", "legacy-a", "legacy-z"]);
  assert.deepEqual(ids(sortTournaments(tournaments, "legacy-z")), ["legacy-z", "new-created", "a-updated", "z-updated", "active", "legacy-a"]);
  assert.deepEqual(ids(tournaments), ["legacy-z", "z-updated", "active", "new-created", "legacy-a", "a-updated"]);
});
