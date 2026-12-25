import { writeProjectedLive } from "../utils/publicProjections.js";
import { stateToken } from "../utils/durableRecovery.js";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

import { canWriteLiveState } from "../utils/deviceAuthority.js";
import { assertHistoryDocumentSize } from "../utils/historyDocumentSize.js";
import { hasConflictingRallyRevision } from "../utils/rallyHistory.js";
import { audioScope, shouldRevokeAudio, revokeAudio } from "../utils/audioManagement.js";

export async function writeMatchState({ db, auth }, game, deviceId, tournamentId = game?.tournamentId, expectedEpoch, recoveryGuard) {
  assertHistoryDocumentSize(game);
  const ref = tournamentId ? doc(db, "tournaments", tournamentId, "live", "current") : doc(db, "matches", "live");
  const deviceRef = doc(db, "devices", deviceId);
  const revision = Number(game.revision) || 0;
  const identity = `${game.tournamentMatchNumber}:${game.prematch?.tournamentMatchId || game.prematch?.matchId || game.prematch?.matchLabel || "unselected"}`;

  const written = await runTransaction(db, async (transaction) => {
    const deviceSnapshot = await transaction.get(deviceRef);
    if (!deviceSnapshot.exists()) return { written: false, reason: "device-not-registered" };
    const snapshot = await transaction.get(ref);
    const remoteState = snapshot.data()?.gameState;
    if (remoteState?.lastCancellationRevision !== game.lastCancellationRevision ||
        (remoteState?.lastCancellationRevision != null &&
          (["live", "paused"].includes(remoteState.matchStatus) || remoteState.revision === remoteState.lastCancellationRevision) &&
          game.preparationSessionId !== remoteState.preparationSessionId))
      return { written: false, reason: "obsolete-scoring-attempt" };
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
    if (!auth.currentUser || device.userId !== auth.currentUser.uid) return { written: false, reason: "referee-account-required" };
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
    writeProjectedLive(transaction, ref, tournamentId ? doc(db, "tournaments", tournamentId, "livePublic", "current") : null, snapshot.data(), {
      // Stamp only the wire payload, using the transaction-verified epoch.
      gameState: { ...game, syncAuthorityEpoch: Number(authority.epoch) },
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
