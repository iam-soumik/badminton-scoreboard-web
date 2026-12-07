import { db } from "./firebase";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc } from "../utils/tournament";
import { canWriteLiveState } from "../utils/deviceAuthority";
import { assertHistoryDocumentSize } from "../utils/historyDocumentSize";
import { hasConflictingRallyRevision } from "../utils/rallyHistory";

export async function pushMatchState(game, deviceId, tournamentId = game?.tournamentId, expectedEpoch) {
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
    const authority = snapshot.data()?.authority;
    const device = { id: deviceId, ...deviceSnapshot.data() };
    const permission = canWriteLiveState({ device, authority, tournamentId });
    if (!permission.allowed) return { written: false, reason: permission.reason };
    if (expectedEpoch != null && Number(authority.epoch) !== expectedEpoch) return { written: false, reason: "obsolete-authority-epoch" };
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
    if (remoteIdentity === identity && hasConflictingRallyRevision(remoteState, game, serverRevision)) {
      return { written: false, reason: "conflicting-rally-history" };
    }

    transaction.set(ref, {
      gameState: game,
      revision,
      updatedAt: serverTimestamp(),
      updatedBy: deviceId,
      tournamentId: tournamentId || null,
      authority,
    }, { merge: true });
    return { written: true };
  });

  return { acknowledgedRevision: revision, identity, ...written };
}
