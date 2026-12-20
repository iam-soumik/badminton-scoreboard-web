import { matchesDeviceSearch } from "./deviceAccountIdentity.js";

// Sort only on data already present in the Admin Panel. Missing/invalid
// timestamps are unknown, not an invented epoch or the current time.
export function timestampMillis(value) {
  if (value == null) return null;
  try {
    let millis;
    if (typeof value === "number") millis = value;
    else if (value instanceof Date) millis = value.getTime();
    else if (typeof value.toMillis === "function") millis = value.toMillis();
    else if (typeof value.toDate === "function") millis = value.toDate()?.getTime();
    else if (Number.isInteger(value.seconds)) {
      const nanos = value.nanoseconds ?? 0;
      if (!Number.isInteger(nanos) || nanos < 0 || nanos >= 1e9) return null;
      millis = value.seconds * 1000 + nanos / 1e6;
    } else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
      millis = Date.parse(value); // legacy, explicit timezone only
    }
    return Number.isFinite(millis) ? millis : null;
  } catch { return null; }
}

function latestMillis(...values) {
  return values.reduce((latest, value) => {
    const millis = timestampMillis(value);
    return millis !== null && (latest === null || millis > latest) ? millis : latest;
  }, null);
}

const compareId = (a, b) => a === b ? 0 : a < b ? -1 : 1;
const recentFirst = (a, b) => a === b ? 0 : a === null ? 1 : b === null ? -1 : b - a;

function ranked(items, rank, timestamp, id) {
  // Decorate once, never sort or mutate the source array. Stable document IDs
  // resolve timestamp ties independently of delivery order or render timing.
  return items.map(item => ({ item, rank: rank(item), stamp: timestamp(item), id: String(id(item) ?? "") }))
    .sort((a, b) => a.rank - b.rank || recentFirst(a.stamp, b.stamp) || compareId(a.id, b.id))
    .map(entry => entry.item);
}

export function deviceActivityMillis(device) {
  // Pull confirmation and registration are actual device events. Admin-side
  // authority claim/release/revocation timestamps are not user activity.
  return latestMillis(device?.lastHeartbeat, device?.manualPullConfirmedAt, device?.createdAt);
}

const deviceId = device => device.id ?? device.deviceId;

// Identical to the existing Current Primary card label/control predicate.
export function isConfirmedPrimaryDevice(device, authority, tournamentId, identity) {
  const referee = identity?.confirmed ? !identity.disabled && !identity.deleted && identity.roles?.includes("referee") : device?.permissions?.includes("referee");
  return Boolean(device?.id && device.mode === "primary" && referee && authority?.deviceId === device.id &&
    authority.tournamentId === tournamentId && device.authorityTournamentId === tournamentId &&
    Number(authority.epoch) === Number(device.authorityEpoch));
}

export function sortAudioRows(rows, { assignedDeviceId, isOnline }) {
  return ranked(rows, ({ device, eligible }) => {
    if (assignedDeviceId && device.id === assignedDeviceId) return 0;
    if (!eligible) return 4;
    if (isOnline(device.lastHeartbeat)) {
      if (device.mode === "primary") return 1;
      if (device.mode === "projector") return 2;
    }
    return 3;
  }, row => deviceActivityMillis(row.device), row => deviceId(row.device));
}

export function selectDeviceGroups({ devices, identities, search, modeFilter, onlineFilter, isOnline, authority, tournamentId }) {
  const filtered = devices.filter(d => (onlineFilter === "deleted" ? d.deleted === true || identities.get(d.id)?.deleted === true : !d.deleted && !identities.get(d.id)?.deleted) && (modeFilter === "all" || d.mode === modeFilter) &&
    (onlineFilter === "all" || onlineFilter === "deleted" || (onlineFilter === "retired" ? d.retired === true : !d.retired && isOnline(d.lastHeartbeat) === (onlineFilter === "online"))) &&
    matchesDeviceSearch(d, identities.get(d.id), search));
  const sorted = ranked(filtered, device => {
    if (device.deleted || identities.get(device.id)?.deleted) return 5;
    if (device.retired) return 4;
    if (isConfirmedPrimaryDevice(device, authority, tournamentId, identities.get(device.id))) return 0;
    // The confirmed account directory exposes disabled access. Historical
    // authority revocation alone is not device-wide or current account revocation.
    if (identities.get(device.id)?.disabled === true) return 3;
    return isOnline(device.lastHeartbeat) ? 1 : 2;
  }, deviceActivityMillis, deviceId);
  return { devices: sorted.filter(device => device.mode !== "projector"), projectors: sorted.filter(device => device.mode === "projector"), count: sorted.length };
}

export function indexDevicesByAccount(devices) {
  const groups = new Map();
  for (const device of devices) {
    if (!device.userId) continue;
    if (!groups.has(device.userId)) groups.set(device.userId, []);
    groups.get(device.userId).push(device);
  }
  return groups;
}

export function sortAssociatedDevices(devices, isOnline) {
  return ranked(devices, device => device.deleted || device.retired ? 2 : isOnline(device.lastHeartbeat) ? 0 : 1, deviceActivityMillis, deviceId);
}

export function userStatus(item) {
  return item.account?.deleted || item.request?.status === "deleted" ? "deleted" : item.account ? item.account.disabled ? "disabled" : "enabled" : item.request?.status;
}

export function mergeUserItems(accounts, requests) {
  const requestMap = new Map((requests || []).map(request => [request.uid, request]));
  const items = new Map((accounts || []).map(account => [account.uid, { uid: account.uid, account, request: requestMap.get(account.uid) }]));
  for (const request of requests || []) if (!items.has(request.uid)) items.set(request.uid, { uid: request.uid, request });
  return [...items.values()];
}

export function selectUserItems(items, { devicesByAccount, isOnline, statusFilter, role, search }) {
  const filtered = items.filter(item => (statusFilter === "all" ? userStatus(item) !== "deleted" : userStatus(item) === statusFilter) &&
    (role === "all" || item.account?.roles?.includes(role)) &&
    [item.uid, item.account?.displayName, item.account?.email, item.request?.displayName, item.request?.email].join(" ").toLowerCase().includes(search.toLowerCase()));
  const associated = item => devicesByAccount.get(item.uid) || [];
  return ranked(filtered, item => {
    if (userStatus(item) === "pending") return 0;
    if (userStatus(item) === "enabled") return associated(item).some(device => !device.deleted && !device.retired && isOnline(device.lastHeartbeat)) ? 1 : 2;
    return 3;
  }, item => {
    if (userStatus(item) === "pending") return timestampMillis(item.request?.requestedAt);
    // Administrative timestamps only order users *within* their availability
    // category; they never prove the account has an online device.
    return latestMillis(item.account?.updatedAt, item.account?.approvedAt, item.account?.requestedAt,
      item.request?.reviewedAt, item.request?.requestedAt, ...associated(item).map(deviceActivityMillis));
  }, item => item.uid);
}

export function sortTournaments(tournaments, activeId) {
  return ranked(tournaments, tournament => activeId && tournament.id === activeId ? 0 : 1,
    tournament => latestMillis(tournament.updatedAt, tournament.createdAt), tournament => tournament.id);
}
