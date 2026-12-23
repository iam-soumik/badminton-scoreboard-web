import { deviceActivityMillis, timestampMillis } from "./adminSorting.js";

export function formatActivityDate(value) {
  const ms = timestampMillis(value);
  if (ms === null || !Number.isFinite(new Date(ms).getTime())) return "Not recorded";
  const date = new Date(ms);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date) +
    ", " + new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).format(date);
}
export function latestUserActivity(devices = []) {
  return devices.reduce((latest, device) => {
    const ms = deviceActivityMillis(device);
    return ms !== null && (latest === null || ms > latest) ? ms : latest;
  }, null);
}
export function activityLabel(value, now = Date.now()) {
  const ms = timestampMillis(value);
  if (ms === null || formatActivityDate(ms) === "Not recorded") return "Last activity unavailable";
  const age = now - ms;
  if (age < 0) return formatActivityDate(ms) + " (clock discrepancy)";
  const units = [[86400000, "day"], [3600000, "hour"], [60000, "minute"]];
  const unit = units.find(([duration]) => age >= duration);
  const count = unit ? Math.floor(age / unit[0]) : 0;
  return formatActivityDate(ms) + " (" + (unit ? count + " " + unit[1] + (count === 1 ? "" : "s") + " ago" : "less than a minute ago") + ")";
}

// Only a registration-shaped record with no authority history can establish
// that this identity never held scoring authority under the current rules.
const registrationKeys = ["deviceId","userId","permissions","mode","systemName","nickName","createdAt","lastHeartbeat","deviceModel","deviceModelName"];
export function neverPrimary(device) {
  return Boolean(device?.deviceId && device.userId && ["standby","projector"].includes(device.mode) &&
    timestampMillis(device.createdAt) !== null && timestampMillis(device.lastHeartbeat) !== null && Array.isArray(device.permissions) &&
    typeof device.systemName === "string" && typeof device.nickName === "string" && Object.keys(device).every(key => registrationKeys.includes(key) || key === "id"));
}

export function deletionWindowBlock(live, _primary, verified) {
  if (!verified) return "Server safety information is unavailable. Refresh match status and retry.";
  if ([live?.authority, live?.audioAssignment].some(value => value != null && (typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value,"deviceId") ||
    (value.deviceId != null && (typeof value.deviceId !== "string" || !value.deviceId))))) return "Assignment safety information is malformed. Refresh and resolve the assignment.";
  return "";
}
export function retiredDevice(device) {
  return device?.retired === true && device.retiredBy === device.userId &&
    timestampMillis(device.retiredAt) !== null && device.retiredEpoch === (device.authorityEpoch ?? null);
}
export function deviceDeletionBlock({ device, account, actorUid, actorDeviceId, live, primary, verified }) {
  if (!device || device.deleted || account?.deleted) return "Device already deleted.";
  if (device.id === actorDeviceId) return "Your current Admin session device is protected. Use another device after retiring this one.";
  if (device.mode === "primary" || device.id === live?.authority?.deviceId) return "Transfer Primary authority safely before deletion.";
  if (device.id === live?.audioAssignment?.deviceId) return "Clear the legacy audio assignment in Admin Panel > Devices before deletion.";
  if (!account || !Array.isArray(account.roles) || !account.roles.length || account.roles.some(role => !["admin","viewer","referee"].includes(role))) return "Device owner cannot be verified.";
  if (device.mode === "active") return "Set this device to Standby before deletion or retirement.";
  if (device.userId === actorUid && !retiredDevice(device)) return "Same-account session protection: open this registration on its original device, set Standby, and retire it from the menu. Then delete it here.";
  if (!retiredDevice(device) && !neverPrimary(device)) return "Recovery safety is unverified. Set Standby, then open the original device and retire it after resolving any local recovery. If inaccessible, deletion remains blocked.";
  return deletionWindowBlock(live, primary, verified);
}
export function deviceRetirementBlock({ device, live, verified }) {
  const block = deletionWindowBlock(live, null, verified);
  if (block) return block;
  if (!device || device.deleted || device.retired) return "Registration already retired or deleted.";
  if (device.mode !== "standby" || device.id === live?.authority?.deviceId) return "Transfer Primary authority and set this device to Standby before retirement.";
  if (device.id === live?.audioAssignment?.deviceId) return "Clear this device's legacy audio assignment in Admin Panel > Devices before retirement.";
  if (!neverPrimary(device) && !live?.authority?.deviceId && live?.gameState && (live.gameState.matchStatus !== "idle" || live.gameState.prematch?.tournamentMatchId || live.gameState.prematch?.matchId)) return "Current match has no verified successor Primary. Complete the authority handover and mandatory Pull and confirmation on the assigned Primary device’s Scoreboard before retirement.";
  return "";
}
export function userDeletionBlock({ item, actorUid, devices = [], live, primary, verified }) {
  if (!item || item.uid === actorUid || item.account?.roles?.includes("admin")) return "Admin accounts are protected.";
  if (item.account?.deleted || item.request?.status === "deleted") return "Account already deleted.";
  if (devices.some(d => d.mode === "primary" || d.id === live?.authority?.deviceId)) return "Transfer Primary authority safely before deletion.";
  if (devices.some(d => d.id === live?.audioAssignment?.deviceId)) return "Clear the legacy audio assignment in Admin Panel > Devices before deletion.";
  const block = deletionWindowBlock(live, primary, verified);
  if (block) return block;
  if (!item.account) return ["pending","rejected"].includes(item.request?.status) && !devices.length ? "" : "Registration safety cannot be verified.";
  const account = item.account;
  const managed = timestampMillis(account.approvedAt) !== null && item.request?.status === "approved" && timestampMillis(item.request.reviewedAt) === timestampMillis(account.approvedAt);
  if (!managed) return "Recovery safety is unverified: managed approval provenance is missing. Keep access disabled or contact trusted provisioning.";
  if (account.roles?.length === 1 && account.roles[0] === "viewer" && account.refereeRevokedAt === null) return "";
  if (!["referee","viewer"].includes(account.roles?.[0]) || account.roles.length !== 1) return "Account roles cannot be verified.";
  if (!Number.isInteger(account.deviceRegistry?.open) || account.deviceRegistry.open < 0) return "Recovery safety is unverified: this legacy account has no complete server-enforced device registry. Retire accessible devices; keep the account disabled until trusted provisioning can verify its history.";
  if (account.deviceRegistry.open !== 0 || devices.some(d => !d.deleted && !retiredDevice(d))) return "Retire or safely delete all associated registrations first (" + account.deviceRegistry.open + " open). Resolve recovery on each original device; re-enable access temporarily if needed to retire it.";
  return "";
}
