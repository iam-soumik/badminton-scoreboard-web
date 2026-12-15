import { collection, doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { deviceDeletionBlock, userDeletionBlock, retiredDevice } from "../utils/adminDeletion.js";

async function readSafety(tx, db, actorUid) {
  const [actor, pointer] = await Promise.all([tx.get(doc(db,"appUsers",actorUid)), tx.get(doc(db,"appConfig","activeTournament"))]);
  const account = actor.data();
  if (account?.disabled || account?.deleted || !account?.roles?.includes("admin")) throw new Error("Admin authorization required.");
  const id = pointer.data()?.tournamentId;
  if (pointer.exists() && (typeof id !== "string" || !id)) throw new Error("Active tournament could not be verified.");
  const live = id ? (await tx.get(doc(db,"tournaments",id,"live","current"))).data() : null;
  if ((live?.authority != null && (typeof live.authority !== "object" || Array.isArray(live.authority))) || (live?.audioAssignment != null && (typeof live.audioAssignment !== "object" || Array.isArray(live.audioAssignment)))) throw new Error("Assignment safety information is malformed.");
  if (live?.tournamentId && live.tournamentId !== id) throw new Error("Tournament safety information is inconsistent.");
  const primaryId = live?.authority?.deviceId;
  const audioId = live?.audioAssignment?.deviceId;
  if ([primaryId, audioId].some(value => value != null && (typeof value !== "string" || !value))) throw new Error("Assignment identity cannot be verified.");
  const ids = [...new Set([primaryId, audioId].filter(Boolean))];
  const assigned = await Promise.all(ids.map(async id => {
    const snap = await tx.get(doc(db,"devices",id));
    if (!snap.exists()) throw new Error("Assigned device could not be verified.");
    return { ...snap.data(), id };
  }));
  return { live, primary: assigned.find(d=>d.id===primaryId), assigned, verified: true };
}

export async function deleteDevice(db, actorUid, actorDeviceId, deviceId) {
  if (!actorUid || !deviceId || deviceId === actorDeviceId) throw new Error("Cannot delete your current device.");
  return runTransaction(db, async tx => {
    const safety = await readSafety(tx,db,actorUid);
    const ref = doc(db,"devices",deviceId);
    const snap = await tx.get(ref);
    if (!snap.exists() || !snap.data().userId) throw new Error("Device cannot be verified.");
    const accountRef = doc(db,"appUsers",snap.data().userId);
    const account = (await tx.get(accountRef)).data();
    const reason = deviceDeletionBlock({ ...safety, device: { ...snap.data(), id: deviceId }, account, actorUid, actorDeviceId });
    if (reason) throw new Error(reason);
    if (!retiredDevice(snap.data()) && account?.deviceRegistry !== undefined) {
      const open = account.deviceRegistry?.open;
      if (!Number.isInteger(open) || open <= 0) throw new Error("Device registry cannot be verified.");
      tx.update(accountRef, { deviceRegistry: { open: open - 1, deviceId, changedAt: serverTimestamp() } });
    }
    tx.update(ref,{ deleted: true, deletedAt: serverTimestamp(), deletedBy: actorUid });
    return "Device deleted. Its registration is revoked; recovery records were not removed.";
  }, { maxAttempts: 3 });
}

export async function deleteUser(db, actorUid, uid, reviewedDevices = []) {
  if (!actorUid || !uid || actorUid === uid) throw new Error("Cannot delete your own account.");
  const auditRef = doc(collection(db,"accountManagementAudit"));
  return runTransaction(db, async tx => {
    const safety = await readSafety(tx,db,actorUid);
    const accountRef = doc(db,"appUsers",uid), requestRef = doc(db,"userRegistrationRequests",uid);
    const [account, request] = await Promise.all([tx.get(accountRef),tx.get(requestRef)]);
    const item = { uid, account: account.data(), request: request.data() };
    // Account tombstone is the atomic revocation for ALL devices, including
    // registrations concurrent with this action. The UI list is advisory only.
    const devices = [...reviewedDevices, ...safety.assigned].filter(d=>d.userId===uid);
    const reason = userDeletionBlock({ ...safety, item, actorUid, devices });
    if (reason) throw new Error(reason);
    if (!account.exists()) {
      tx.update(requestRef,{ status:"deleted", deletedAt:serverTimestamp(), deletedBy:actorUid });
      return "Registration deleted. Application access cannot be approved.";
    }
    const previous = account.data();
    tx.update(accountRef,{ deleted:true, disabled:true, deletedAt:serverTimestamp(), deletedBy:actorUid,
      updatedAt:serverTimestamp(), updatedBy:actorUid, lastAuditId:auditRef.id });
    tx.set(auditRef,{ uid, actorUid, action:"delete", previousRoles:previous.roles, previousDisabled:previous.disabled===true,
      roles:previous.roles, disabled:true, at:serverTimestamp() });
    return "User deleted. Application access for all associated devices is revoked.";
  }, { maxAttempts: 3 });
}
