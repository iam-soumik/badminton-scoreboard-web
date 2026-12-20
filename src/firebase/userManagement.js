import { collection, doc, getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { accountChangeBlock, validAccountRoles } from "../utils/accountPolicy.js";

export async function submitRegistration(db, user, name) {
  const displayName = name.trim();
  if (!user?.uid || !user.email || !user.emailVerified || !displayName || displayName.length > 100) throw new Error("Verify your email and enter your full name first.");
  const ref = doc(db, "userRegistrationRequests", user.uid);
  try { return await runTransaction(db, async tx => {
    const [existing, approved] = await Promise.all([tx.get(ref), tx.get(doc(db, "appUsers", user.uid))]);
    if (approved.data()?.deleted || existing.data()?.status === "deleted") return "deleted";
    if (existing.exists() || approved.exists()) return existing.data()?.status || "approved";
    tx.set(ref, { uid: user.uid, email: user.email, displayName, status: "pending", requestedAt: serverTimestamp() });
    return "pending";
  }, { maxAttempts: 3 });
  } catch (error) {
    if (["permission-denied", "aborted"].includes(error.code)) {
      const [existing, approved] = await Promise.all([getDocFromServer(ref), getDocFromServer(doc(db, "appUsers", user.uid))]);
      if (approved.data()?.deleted || existing.data()?.status === "deleted") return "deleted";
    if (existing.exists() || approved.exists()) return existing.data()?.status || "approved";
    }
    throw error;
  }
}

export async function manageAccount(db, actorUid, uid, { action, roles, disabled = false }) {
  if (!actorUid || !uid || actorUid === uid) throw new Error("Self-management is not permitted.");
  if (!["approve", "reject", "update"].includes(action)) throw new Error("Unknown account operation.");
  if (action !== "reject" && !validAccountRoles(roles)) throw new Error("Select a supported role combination.");
  const accountRef = doc(db, "appUsers", uid), requestRef = doc(db, "userRegistrationRequests", uid);
  const auditRef = doc(collection(db, "accountManagementAudit"));
  try { return await runTransaction(db, async tx => {
    const [actor, account, registration, pointer] = await Promise.all([
      tx.get(doc(db, "appUsers", actorUid)), tx.get(accountRef), tx.get(requestRef), tx.get(doc(db, "appConfig", "activeTournament")),
    ]);
    if (actor.data()?.disabled || actor.data()?.deleted || !actor.data()?.roles?.includes("admin")) throw new Error("Admin authorization required.");
    const previous = account.data(), request = registration.data();
    if (previous?.deleted || request?.status === "deleted") throw new Error("Deleted accounts cannot be restored or approved.");
    if (action === "approve" && request?.status === "approved" && previous) {
      if (previous.roles?.length === roles.length && roles.every(role => previous.roles.includes(role)) && previous.disabled === false) return "Already approved";
      throw new Error("Registration was already approved with different authorization. Refresh the account before editing.");
    }
    if (action === "reject" && request?.status === "rejected") return "Already rejected";
    if (action !== "update" && (previous || request?.status !== "pending")) throw new Error("Registration is no longer pending.");
    if (action === "update" && !previous) throw new Error("Account no longer exists.");
    if (action === "reject") {
      tx.update(requestRef, { status: "rejected", reviewedAt: serverTimestamp(), reviewedBy: actorUid });
      return "Registration rejected";
    }
    const tournamentId = pointer.data()?.tournamentId;
    const live = tournamentId ? (await tx.get(doc(db, "tournaments", tournamentId, "live", "current"))).data() : null;
    const ids = [...new Set([live?.authority?.deviceId, live?.audioAssignment?.deviceId].filter(Boolean))];
    const devices = await Promise.all(ids.map(async id => ({ id, ...(await tx.get(doc(db, "devices", id))).data() })));
    const reason = accountChangeBlock({ actorUid, uid, previous, roles, disabled, devices, authority: live?.authority, audio: live?.audioAssignment });
    if (reason) throw new Error(reason);
    const oldRoles = previous?.roles || [], oldDisabled = previous?.disabled === true;
    if (action === "update" && oldDisabled === disabled && roles.length === oldRoles.length && roles.every(r => oldRoles.includes(r))) return "No changes";
    const revoked = previous && (disabled || (oldRoles.includes("referee") && !roles.includes("referee")));
    const metadata = { roles, disabled, updatedAt: serverTimestamp(), updatedBy: actorUid, lastAuditId: auditRef.id, refereeRevokedAt: revoked ? serverTimestamp() : previous?.refereeRevokedAt || null };
    if (action === "approve") {
      tx.set(accountRef, { ...metadata, deviceRegistry: { open: 0 }, displayName: request.displayName, email: request.email, requestedAt: request.requestedAt, approvedAt: serverTimestamp(), approvedBy: actorUid });
      tx.update(requestRef, { status: "approved", reviewedAt: serverTimestamp(), reviewedBy: actorUid });
    } else tx.update(accountRef, metadata);
    tx.set(auditRef, { uid, actorUid, action, previousRoles: oldRoles, previousDisabled: oldDisabled, roles, disabled, at: serverTimestamp() });
    return action === "approve" ? "Registration approved" : "Account updated";
  }, { maxAttempts: 3 });
  } catch (error) {
    // A competing approval can make the pending-only rule fail before Firestore
    // reports a transaction conflict. Confirm the committed outcome; do not
    // retry a forbidden write or report success for a different role selection.
    if (action === "approve" && ["permission-denied", "aborted"].includes(error.code)) {
      const [actor, account, registration] = await Promise.all([
        getDocFromServer(doc(db, "appUsers", actorUid)), getDocFromServer(accountRef), getDocFromServer(requestRef),
      ]);
      const current = account.data();
      if (!actor.data()?.disabled && !actor.data()?.deleted && actor.data()?.roles?.includes("admin") && registration.data()?.status === "approved" && current) {
        if (current.disabled === false && current.roles?.length === roles.length && roles.every(role => current.roles.includes(role))) return "Already approved";
        throw new Error("Registration was already approved with different authorization. Refresh the account before editing.");
      }
    }
    throw error;
  }
}
