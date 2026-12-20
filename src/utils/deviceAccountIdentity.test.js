import test from "node:test";
import assert from "node:assert/strict";
import { adminAccountDirectoryUid, matchesDeviceSearch, resolveDeviceAccount } from "./deviceAccountIdentity.js";

const device = { id: "device-123", userId: "owner1234567890", nickName: "Court Phone", systemName: "Android Chrome Mobile" };
const records = new Map([[device.userId, { displayName: "  Test Referee  ", email: "Court@Example.test", roles: ["referee"] }],
  ["someone-else", { displayName: "Other User", email: "private@example.test" }]]);

test("Admin account directory is scoped to the authenticated owner and effective Admin roles", () => {
  for (const permissions of [["admin"], ["referee", "admin"]]) assert.equal(adminAccountDirectoryUid({ userId: "a", permissions }, "a"), "a");
  for (const permissions of [["referee"], ["viewer"], [], undefined]) assert.equal(adminAccountDirectoryUid({ userId: "a", permissions }, "a"), null);
  assert.equal(adminAccountDirectoryUid({ userId: "a", permissions: ["admin"] }, "b"), null);
  assert.equal(adminAccountDirectoryUid({ userId: "a", permissions: ["admin"] }, null), null);
});

test("identity joins by exact UID, never by matching device or browser labels", () => {
  const identity = resolveDeviceAccount(device, records);
  assert.deepEqual(identity, { identifier: "Test Referee", displayName: "Test Referee", email: "Court@Example.test", roles: ["referee"], disabled: false, confirmed: true });
  assert.deepEqual(resolveDeviceAccount({ ...device, id: "another-device" }, records), identity);
  assert.equal(resolveDeviceAccount({ ...device, userId: "someone-else" }, records).email, "private@example.test");
  assert.equal(resolveDeviceAccount({ ...device, userId: "not-present", nickName: "Test Referee" }, records).identifier, "Account not found (not-present)");
  assert.equal(resolveDeviceAccount({ ...device, userId: ` ${device.userId}` }, records).email, "");
});

test("search is case-insensitive across registered user and original device fields with no lookup", () => {
  const identity = resolveDeviceAccount(device, records);
  for (const needle of ["REFEREE", "  court@example.TEST ", "court phone", "ANDROID CHROME", "DEVICE-123", "OWNER1234567890", ""]) assert.equal(matchesDeviceSearch(device, identity, needle), true, needle);
  assert.equal(matchesDeviceSearch(device, identity, "private@example.test"), false);
  assert.equal(matchesDeviceSearch(device, resolveDeviceAccount(device, null), "Court@Example.test"), false);
  assert.equal(matchesDeviceSearch(device, resolveDeviceAccount(device, null), "Court Phone"), true);
});

test("account updates, deletion and device reassociation replace identity from the latest confirmed records", () => {
  const changed = new Map(records);
  changed.set(device.userId, { displayName: "Updated Name", email: "new@example.test", roles: ["viewer"], disabled: true });
  const next = resolveDeviceAccount(device, changed);
  assert.equal(next.identifier, "Updated Name"); assert.equal(next.email, "new@example.test"); assert.deepEqual(next.roles, ["viewer"]); assert.equal(next.disabled, true);
  changed.delete(device.userId);
  assert.equal(resolveDeviceAccount(device, changed).email, "");
  assert.equal(resolveDeviceAccount({ ...device, userId: "someone-else" }, changed).identifier, "Other User");
  assert.equal(resolveDeviceAccount({ ...device, userId: undefined }, changed).identifier, "Account UID not recorded");
});

test("device model search includes commercial name and manufacturer model number", () => {
  const enriched = {...device, deviceModel:"SM-S911B", deviceModelName:"Samsung Galaxy S23"};
  const identity = resolveDeviceAccount(enriched, records);
  for (const needle of ["Samsung","s23","SM-S911B","court phone","Android"]) assert.ok(matchesDeviceSearch(enriched,identity,needle));
  assert.equal(matchesDeviceSearch(enriched,identity,"Pixel"),false);
});
