import { db } from "./firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc } from "../utils/tournament";
import { canWriteLiveState, nextAuthorityEpoch, AUTHORITY_LEASE_MS } from "../utils/deviceAuthority";

export async function pushMatchState(game, deviceId, tournamentId = game?.tournamentId) {
  const ref = tournamentId ? tournamentLiveDoc(tournamentId) : doc(db, "matches", "live");
  const deviceRef = doc(db, "devices", deviceId);
  const revision = Number(game.revision) || 0;
  const identity = `${game.tournamentMatchNumber}:${game.prematch?.tournamentMatchId || game.prematch?.matchId || game.prematch?.matchLabel || "unselected"}`;

  const written = await runTransaction(db, async (transaction) => {
    const deviceSnapshot = await transaction.get(deviceRef);
    if (!deviceSnapshot.exists()) return { written: false, reason: "device-not-registered" };
    const snapshot = await transaction.get(ref);
    const remoteState = snapshot.data()?.gameState;
    const authority = snapshot.data()?.authority;
    const authorityDeviceSnapshot = authority?.deviceId && authority.deviceId !== deviceId
      ? await transaction.get(doc(db, "devices", authority.deviceId))
      : deviceSnapshot;
    const device = { id: deviceId, ...deviceSnapshot.data() };
    const authorityDevice = authorityDeviceSnapshot?.exists()
      ? { id: authorityDeviceSnapshot.id, ...authorityDeviceSnapshot.data() }
      : null;
    const permission = canWriteLiveState({ device, authority, authorityDevice });
    if (!permission.allowed) return { written: false, reason: permission.reason };
    const remoteIdentity = remoteState
      ? `${remoteState.tournamentMatchNumber}:${remoteState.prematch?.tournamentMatchId || remoteState.prematch?.matchId || remoteState.prematch?.matchLabel || "unselected"}`
      : null;
    const serverRevision = Number(snapshot.data()?.revision) || 0;

    if (remoteIdentity && remoteIdentity !== identity && remoteState.matchStatus !== "finished") {
      return { written: false, reason: "different-active-match" };
    }
    if (remoteIdentity === identity && serverRevision > revision) {
      return { written: false, reason: "newer-remote-revision" };
    }

    transaction.set(ref, {
      gameState: game,
      revision,
      updatedAt: serverTimestamp(),
      updatedBy: deviceId,
      tournamentId: tournamentId || null,
      authority: {
        deviceId,
        mode: device.mode,
        epoch: permission.shouldClaim ? nextAuthorityEpoch(authority) : Number(authority?.epoch) || 1,
        leaseUntil: Date.now() + AUTHORITY_LEASE_MS,
        updatedAt: serverTimestamp(),
      },
    }, { merge: true });
    return { written: true };
  });

  return { acknowledgedRevision: revision, identity, ...written };
}
