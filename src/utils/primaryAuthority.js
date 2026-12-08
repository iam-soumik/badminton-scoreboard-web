import { writeProjectedLive } from "./publicProjections";
import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { auth } from "../firebase/auth";
import { tournamentLiveDoc } from "./tournament";
import { canWritePermanentResult } from "./deviceAuthority";

function authorityEpoch(value) {
  return Number(value?.epoch) || 0;
}

export async function initializeTournamentAuthority({ deviceId, tournamentId }) {
  if (!deviceId || !tournamentId) throw new Error("A device and tournament are required");
  const deviceRef = doc(db, "devices", deviceId);
  const liveRef = tournamentLiveDoc(tournamentId);

  return runTransaction(db, async (transaction) => {
    const deviceSnap = await transaction.get(deviceRef);
    const liveSnap = await transaction.get(liveRef);
    if (!deviceSnap.exists()) throw new Error("This device is not registered");
    const device = { id: deviceId, ...deviceSnap.data() };
    if (!auth.currentUser || device.userId !== auth.currentUser.uid || !device.permissions?.includes("referee")) throw new Error("Approved Referee account required.");
    if (device.mode !== "primary") throw new Error("Only the assigned Primary can initialize tournament authority");

    const currentAuthority = liveSnap.data()?.authority;
    if (currentAuthority?.deviceId && currentAuthority.deviceId !== deviceId) {
      throw new Error("Another device owns Primary authority for this tournament");
    }
    if (currentAuthority?.deviceId === deviceId) {
      return { initialized: false, authority: currentAuthority };
    }

    const epoch = Math.max(authorityEpoch(currentAuthority), Number(device.authorityEpoch) || 0, 1);
    const authority = { deviceId, epoch, tournamentId, assignedAt: serverTimestamp() };
    writeProjectedLive(transaction, liveRef, tournamentLiveDoc(tournamentId, true), liveSnap.data(), { tournamentId, authority });
    transaction.update(deviceRef, {
      authorityEpoch: epoch,
      authorityTournamentId: tournamentId,
      primaryAssignmentEpoch: epoch,
      requiresManualPull: true,
      manualPullConfirmedEpoch: null,
    });
    return { initialized: true, authority };
  });
}

export async function confirmPrimaryPull({ deviceId, tournamentId, authorityEpoch: expectedEpoch }) {
  if (!deviceId || !tournamentId) throw new Error("A device and tournament are required");
  const deviceRef = doc(db, "devices", deviceId);
  const liveRef = tournamentLiveDoc(tournamentId);

  return runTransaction(db, async (transaction) => {
    const deviceSnap = await transaction.get(deviceRef);
    const liveSnap = await transaction.get(liveRef);
    if (!deviceSnap.exists()) throw new Error("This device is not registered");
    const device = { id: deviceId, ...deviceSnap.data() };
    if (!auth.currentUser || device.userId !== auth.currentUser.uid || !device.permissions?.includes("referee")) throw new Error("Approved Referee account required.");
    const authority = liveSnap.data()?.authority;
    const epoch = Number(expectedEpoch);
    if (device.mode !== "primary" || !authority || authority.deviceId !== deviceId || Number(authority.epoch) !== epoch || Number(device.authorityEpoch) !== epoch) {
      throw new Error("Primary authority changed. Pull again after Admin reassigns this device.");
    }
    transaction.update(deviceRef, {
      requiresManualPull: false,
      lastPulledAuthorityEpoch: epoch,
      authorityTournamentId: tournamentId,
      manualPullConfirmedEpoch: epoch,
      manualPullConfirmedAt: serverTimestamp(),
    });
    return { confirmed: true, authorityEpoch: epoch };
  });
}

export async function validatePermanentResultAuthority({ deviceId, tournamentId, transaction }) {
  const deviceRef = doc(db, "devices", deviceId);
  const liveRef = tournamentLiveDoc(tournamentId);
  const [deviceSnap, liveSnap] = await Promise.all([transaction.get(deviceRef), transaction.get(liveRef)]);
  if (!deviceSnap.exists()) throw new Error("This device is not registered");
  const device = { id: deviceId, ...deviceSnap.data() };
  const authority = liveSnap.data()?.authority;
  if (!auth.currentUser || device.userId !== auth.currentUser.uid || !device.permissions?.includes("referee")) throw new Error("Approved Referee account required.");
  const permission = canWritePermanentResult({ device, authority, tournamentId });
  if (!permission.allowed) throw new Error(`Permanent result write rejected: ${permission.reason}`);
  return { device, authority, deviceRef, liveRef, liveGame: liveSnap.data()?.gameState };
}

export async function readDeviceAndAuthority({ deviceId, tournamentId }) {
  const [deviceSnap, liveSnap] = await Promise.all([
    getDoc(doc(db, "devices", deviceId)),
    getDoc(tournamentLiveDoc(tournamentId)),
  ]);
  return { deviceSnap, liveSnap };
}
