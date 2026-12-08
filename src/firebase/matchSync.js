import { writeProjectedLive } from "../utils/publicProjections";
import { stateToken } from "../utils/durableRecovery";
import { db } from "./firebase";
import { auth } from "./auth";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc } from "../utils/tournament";
import { canWriteLiveState } from "../utils/deviceAuthority";
import { assertHistoryDocumentSize } from "../utils/historyDocumentSize";
import { hasConflictingRallyRevision } from "../utils/rallyHistory";
import { audioScope, shouldRevokeAudio, revokeAudio } from "../utils/audioManagement";

export async function pushMatchState(game, deviceId, tournamentId = game?.tournamentId, expectedEpoch, recoveryGuard) {
  assertHistoryDocumentSize(game);
  const ref = tournamentId ? tournamentLiveDoc(tournamentId) : doc(db, "matches", "live");
  const deviceRef = doc(db, "devices", deviceId);
  const revision = Number(game.revision) || 0;
  const identity = `${game.tournamentMatchNumber}:${game.prematch?.tournamentMatchId || game.prematch?.matchId || game.prematch?.matchLabel || "unselected"}`;

  const written = await runTransaction(db, async (transaction) => {
    const deviceSnapshot = await transaction.get(deviceRef);
    if (!deviceSnapshot.exists()) return { written: false, reason: "device-not-registered" };
    const snapshot = await transaction.get(ref);
    const remoteState = snapshot.data()?.gameState;
    if (recoveryGuard) {
      if (recoveryGuard.recovered) {
        if (remoteState && Number(snapshot.data()?.revision ?? remoteState.revision) !== Number(remoteState.revision)) return { written: false, reason: "invalid-server-recovery-revision" };
        const active = await transaction.get(doc(db, "appConfig", "activeTournament"));
        if (active.data()?.tournamentId !== tournamentId) return { written: false, reason: "inactive-recovery-tournament" };
      }
      const remoteToken = stateToken(remoteState);
      if (!recoveryGuard.allowed.includes(remoteToken) && remoteToken !== stateToken(game)) return { written: false, reason: "recovery-lineage-conflict" };
    }
    const authority = snapshot.data()?.authority;
    const device = { id: deviceId, ...deviceSnapshot.data() };
    if (!auth.currentUser || device.userId !== auth.currentUser.uid || !device.permissions?.includes("referee")) return { written: false, reason: "referee-account-required" };
    const permission = canWriteLiveState({ device, authority, tournamentId });
    if (!permission.allowed) return { written: false, reason: permission.reason };
    if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) return { written: false, reason: "obsolete-authority-epoch" };
    if (recoveryGuard && stateToken(remoteState) === stateToken(game)) return { written: true };
    const remoteIdentity = remoteState
      ? `${remoteState.tournamentMatchNumber}:${remoteState.prematch?.tournamentMatchId || remoteState.prematch?.matchId || remoteState.prematch?.matchLabel || "unselected"}`
      : null;
    const serverRevision = Number(snapshot.data()?.revision) || 0;

    if (remoteIdentity && remoteIdentity !== identity && !["finished", "idle"].includes(remoteState.matchStatus)) {
      return { written: false, reason: "different-active-match" };
    }
    if (remoteIdentity === identity && serverRevision > revision) {
      return { written: false, reason: "newer-remote-revision" };
    }
    if (remoteState?.matchStatus === "idle" &&
        (serverRevision > revision || (serverRevision === revision && audioScope(remoteState) !== audioScope(game)))) {
      return { written: false, reason: "newer-remote-preparation" };
    }
    if (remoteIdentity === identity && hasConflictingRallyRevision(remoteState, game, serverRevision)) {
      return { written: false, reason: "conflicting-rally-history" };
    }

    const audioAssignment = snapshot.data()?.audioAssignment;
    writeProjectedLive(transaction, ref, tournamentId ? tournamentLiveDoc(tournamentId, true) : null, snapshot.data(), {
      gameState: game,
      revision,
      updatedAt: serverTimestamp(),
      updatedBy: deviceId,
      tournamentId: tournamentId || null,
      authority,
      ...(shouldRevokeAudio(audioAssignment, remoteState, game) ? {
        audioAssignment: { ...revokeAudio(audioAssignment, tournamentId, game, deviceId), updatedAt: serverTimestamp() },
      } : {}),
    });
    return { written: true };
  });

  return { acknowledgedRevision: revision, identity, ...written };
}
