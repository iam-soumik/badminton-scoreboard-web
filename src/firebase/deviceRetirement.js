import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { deviceRetirementBlock } from "../utils/adminDeletion.js";

// The signed-in owner attests from their original browser, after checking
// the existing recovery store under its exclusive tab lock. Rules independently
// fence authority and close the registration. No journal is discarded.
export async function retireDevice(db, { uid, deviceId, verifyLocal, isCurrent = () => true }) {
  if (!uid || !deviceId || typeof verifyLocal !== "function" || !isCurrent()) throw new Error("Original device and recovery lock required.");
  return runTransaction(db, async tx => {
    if (!isCurrent()) throw new Error("Device retirement cancelled.");
    const ref = doc(db,"devices",deviceId), accountRef = doc(db,"appUsers",uid);
    const [deviceSnap, accountSnap, pointer] = await Promise.all([tx.get(ref),tx.get(accountRef),tx.get(doc(db,"appConfig","activeTournament"))]);
    const device = deviceSnap.data(), account = accountSnap.data(), id = pointer.data()?.tournamentId;
    if (!device || device.deviceId !== deviceId || device.userId !== uid || !account || account.deleted || account.disabled || !account.roles?.length) throw new Error("Device ownership or account access cannot be verified.");
    if (pointer.exists() && (typeof id !== "string" || !id)) throw new Error("Active tournament cannot be verified.");
    // Public projection is readable even after a Referee changes to Viewer.
    // Rules check the authoritative private state, including handover.
    const live = id ? (await tx.get(doc(db,"tournaments",id,"livePublic","current"))).data() : null;
    const reason = deviceRetirementBlock({device:{...device,id:deviceId},live,verified:true});
    if (reason) throw new Error(reason);
    if (!await verifyLocal() || !isCurrent()) throw new Error("Local recovery or device lock could not be confirmed.");
    if (account.deviceRegistry !== undefined) {
      const open = account.deviceRegistry?.open;
      if (!Number.isInteger(open) || open <= 0) throw new Error("Device registry cannot be verified.");
      tx.update(accountRef,{deviceRegistry:{open:open-1,deviceId,changedAt:serverTimestamp()}});
    }
    tx.update(ref,{retired:true,retiredAt:serverTimestamp(),retiredBy:uid,retiredEpoch:device.authorityEpoch ?? null});
    return "Device retired. Its registration is closed and can now be deleted by an Admin.";
  }, {maxAttempts:3});
}
