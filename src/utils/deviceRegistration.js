import { protectUpdateOperation } from "./useUpdateGate.js";
import { doc, getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { buildSystemName } from "./device.js";
import { deviceModelPatch } from "./deviceModel.js";
import { resolveRoles } from "./rolePolicy.js";

export function bootstrapError(code, message) {
  return Object.assign(new Error(message), { code });
}
export function describeBootstrapError(error) {
  const code = error?.code || "unknown";
  if (code === "device-retired") return { status: "permission-denied", message: "This device registration was retired. Its recovery records remain on this browser; contact the Admin to remove the retired registration." };
  if (code === "device-deleted") return { status: "permission-denied", message: "This device registration was deleted by an administrator. Access is revoked." };
  if (code === "device-ownership-mismatch") return { status: "ownership-mismatch", message: "This browser device belongs to another account. Sign out and use the original account or contact the Admin." };
  if (code === "permission-denied" || code === "unauthenticated") return { status: "permission-denied", message: "Device registration is not authorized. Verify account approval, device ownership and deployed security rules." };
  if (["unavailable", "deadline-exceeded", "aborted", "network-request-failed"].includes(code)) return { status: "connection-failed", message: "A server connection could not be confirmed. Check your connection and retry." };
  return { status: "failed", message: "Device registration failed. Retry or contact the Admin." };
}

// The transaction is server-confirmed, and a concurrent create is re-read
// before any update. Never replace mode, ownership or authority on refresh.
export async function registerApprovedDevice({ db, uid, roles, deviceId, systemName, deviceInfo, isCurrent = () => true, onRegistering = () => {}, refreshExisting = () => true, allowMetadataRefresh = () => true }) {
    return protectUpdateOperation("device registration", async () => {
  if (!uid || !deviceId || !resolveRoles({ roles }).length) throw bootstrapError("permission-denied", "Approved account required");
  const checkCurrent = () => { if (!isCurrent()) throw bootstrapError("aborted", "Registration cancelled"); };
  checkCurrent();
  const ref = doc(db, "devices", deviceId);
  const infoPromise = Promise.resolve(deviceInfo).catch(() => null);
  let attemptedMetadata = false, attemptedCreate = false;
  const verifyOwnedRegistration = existing => {
    if (existing.retired === true) throw bootstrapError("device-retired", "Device registration was retired");
    if (existing.deleted === true) throw bootstrapError("device-deleted", "Device registration was deleted");
    if (existing.userId !== uid || existing.deviceId !== deviceId) throw bootstrapError("device-ownership-mismatch", "Device is owned by another identity");
  };
  // A simultaneous tracked create can lose to the other tab with a rules
  // denial rather than an SDK retryable contention error. Do not retry a
  // destructive/create write or relax rules. Accept only fresh proof that the
  // exact owned, open document already exists; otherwise preserve the failure.
  const verifyConcurrentCreate = async error => {
    if (!attemptedCreate || error?.code !== "permission-denied") return false;
    checkCurrent();
    const confirmed = await getDocFromServer(ref);
    checkCurrent();
    if (!confirmed.exists() || confirmed.metadata.fromCache || confirmed.metadata.hasPendingWrites) return false;
    verifyOwnedRegistration(confirmed.data());
    return true;
  };
  const register = includeModel => runTransaction(db, async tx => {
    checkCurrent();
    const snapshot = await tx.get(ref);
    checkCurrent();
    if (snapshot.exists()) {
      const existing = snapshot.data();
      verifyOwnedRegistration(existing);
      // A secondary tab performs verification only; the owning tab refreshes
      // heartbeat and optional role/model metadata.
      if (!allowMetadataRefresh()) return;
      const sameRoles = Array.isArray(existing.permissions) && roles.length === existing.permissions.length && roles.every(role => existing.permissions.includes(role));
      const info = await infoPromise;
      checkCurrent();
      const patch = includeModel ? deviceModelPatch(existing, info) : {};
      attemptedMetadata ||= Object.keys(patch).length > 0;
      if (refreshExisting()) tx.update(ref, { permissions: roles, lastHeartbeat: serverTimestamp(), ...patch });
      else if (!sameRoles || Object.keys(patch).length) tx.update(ref, { ...(!sameRoles ? { permissions: roles } : {}), ...patch });
      return;
    }
    const accountRef = doc(db, "appUsers", uid);
    const account = (await tx.get(accountRef)).data();
    checkCurrent();
    if (account?.deviceRegistry !== undefined) {
      const open = account.deviceRegistry?.open;
      if (!Number.isInteger(open) || open < 0) throw bootstrapError("permission-denied", "Device registry cannot be verified");
      tx.update(accountRef, { deviceRegistry: { open: open + 1, deviceId, changedAt: serverTimestamp() } });
    }
    const info = await infoPromise;
    checkCurrent();
    const patch = includeModel ? deviceModelPatch(null, info) : {};
    attemptedMetadata ||= Object.keys(patch).length > 0;
    attemptedCreate = true;
    onRegistering();
    tx.set(ref, { deviceId, userId: uid, permissions: roles, mode: "standby", systemName: systemName ?? buildSystemName(info || { platform: "Unknown", browser: "Unknown", deviceType: "Desktop" }), nickName: "", createdAt: serverTimestamp(), lastHeartbeat: serverTimestamp(), ...patch });
  }, { maxAttempts: 3 });
  try {
    await register(true);
  } catch (error) {
    // A rejected optional metadata commit (e.g. older deployed rules) must
    // not block authorized initialization. Repeat all existing safety checks.
    // Never retry an ambiguous network failure as a metadata rejection.
    if (await verifyConcurrentCreate(error)) return;
    if (!attemptedMetadata || !["permission-denied", "invalid-argument"].includes(error?.code)) throw error;
    try { await register(false); }
    catch (retryError) { if (!await verifyConcurrentCreate(retryError)) throw retryError; }
  }

    });
  }

// Shared by React and integration tests. Only one explicit attempt per mount
// or Retry, one listener after successful registration, and bounded waiting.
export function startDeviceBootstrap({ register, subscribe, uid, deviceId, onState, timeoutMs = 20000, onError = () => {} }) {
  let closed = false, ready = false, unsubscribe;
  const active = () => !closed;
  const stop = () => { closed = true; clearTimeout(timer); unsubscribe?.(); };
  const fail = error => {
    if (!active()) return;
    const failure = describeBootstrapError(error);
    stop(); onError(error?.code || "unknown", failure.status); onState({ ...failure, device: null });
  };
  const timer = setTimeout(() => fail(bootstrapError("deadline-exceeded", "Device initialization timed out")), timeoutMs);
  onState({ status: "initializing", device: null });
  // Strict Mode setup/cleanup replay cannot start the discarded request.
  queueMicrotask(async () => {
    if (!active()) return;
    try {
      await register(active, () => { if (active()) onState({ status: "registering", device: null }); });
      if (!active()) return;
      unsubscribe = subscribe(snapshot => {
        if (!active()) return;
        const verified = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
        if (!ready && !verified) return;
        if (!snapshot.exists()) { if (verified) fail(bootstrapError("not-found", "Registered device is missing")); return; }
        const data = snapshot.data();
        if (data.retired === true && !snapshot.metadata.hasPendingWrites) { fail(bootstrapError("device-retired", "Device registration was retired")); return; }
        if (data.deleted === true && !snapshot.metadata.hasPendingWrites) { fail(bootstrapError("device-deleted", "Device registration was deleted")); return; }
        if (data.userId !== uid || data.deviceId !== deviceId) { fail(bootstrapError("device-ownership-mismatch", "Device ownership mismatch")); return; }
        ready = true; clearTimeout(timer);
        onState({ status: "ready", device: { ...data, _serverVerified: verified } });
      }, fail);
      if (!active()) unsubscribe?.();
    } catch (error) { fail(error); }
  });
  return stop;
}
