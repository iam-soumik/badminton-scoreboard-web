export const AUTHORITY_LEASE_MS = 120000;

export function timestampMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  if (typeof value.seconds === "number") return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000);
  if (value instanceof Date) return value.getTime();
  return typeof value === "number" ? value : null;
}

export function isLeaseFresh(authority, now = Date.now()) {
  return Boolean(authority?.deviceId && Number(authority.leaseUntil) > now);
}

export function canWriteLiveState({ device, authority, authorityDevice, now = Date.now() }) {
  if (!device?.id || !["primary", "active"].includes(device.mode)) {
    return { allowed: false, reason: "device-not-authorized" };
  }
  if (!authority?.deviceId || authority.deviceId === device.id) {
    return { allowed: true, shouldClaim: authority?.deviceId !== device.id };
  }
  if (isLeaseFresh(authority, now) && ["primary", "active"].includes(authorityDevice?.mode)) {
    return { allowed: false, reason: "authoritative-writer-active" };
  }
  return { allowed: true, shouldClaim: true };
}

export function nextAuthorityEpoch(authority) {
  return (Number(authority?.epoch) || 0) + 1;
}
