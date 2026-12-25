import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { canWriteLiveState, isPrimaryPullConfirmed } from "../utils/deviceAuthority.js";
import { projectLive } from "../utils/publicProjections.js";
import { revokeAudio } from "../utils/audioManagement.js";
import { getLegacyResultDocumentId, getResultDocumentId } from "../utils/resultIdentity.js";
import { cancellationOutcome, cancelledGame } from "../utils/matchCancellation.js";

export async function cancelMatch({ db, auth, record, active, onSubmit }) {
  const { userId, deviceId, tournamentId } = record.scope;
  const ref = (collection, id) => doc(db, "tournaments", tournamentId, collection, id);
  const live = ref("live", "current");
  const id = getResultDocumentId(record.game);
  const legacy = getLegacyResultDocumentId(record.game);
  const authorized = () => active() && auth.currentUser?.uid === userId;
  return runTransaction(db, async tx => {
    if (!authorized()) throw Error("Scoring session changed.");
    const [pointer, device, snapshot, schedule, ...results] = await Promise.all([
      doc(db, "appConfig", "activeTournament"), doc(db, "devices", deviceId), live,
      ref("tournamentMatches", id), ...[...new Set([id, legacy])].map(key => ref("matchResults", key))
    ].map(path => tx.get(path)));
    const data = snapshot.data();
    const game = data?.gameState;
    const authority = data?.authority;
    const assignment = { ...device.data(), id: deviceId };
    if (!authorized() || pointer.data()?.tournamentId !== tournamentId || data?.tournamentId !== tournamentId ||
        assignment.userId !== userId || !isPrimaryPullConfirmed(assignment,tournamentId) || authority?.epoch !== record.epoch ||
        !canWriteLiveState({ device: assignment, authority, tournamentId }).allowed)
      throw Error("Verify Primary assignment and confirm Pull.");
    const outcome = cancellationOutcome(record, game, authority);
    if (outcome === "committed") return game;
    const teams = [schedule.data()?.teamAId, schedule.data()?.teamBId];
    if (outcome !== "retry" || data.revision !== game.revision || results.some(s => s.exists()) ||
        !schedule.exists() || !teams.includes(game.prematch.teamAId) || !teams.includes(game.prematch.teamBId))
      throw Error("Match changed or a result exists. Check server state.");
    const next = { ...cancelledGame(game, record.pendingCancellation.session), syncAuthorityEpoch: authority.epoch };
    const patch = { gameState: next, revision: next.revision, updatedBy: deviceId, updatedAt: serverTimestamp() };
    if (data.audioAssignment?.deviceId) patch.audioAssignment = {
      ...revokeAudio(data.audioAssignment, tournamentId, next, deviceId), updatedAt: serverTimestamp()
    };
    onSubmit?.();
    tx.update(live, patch);
    tx.set(ref("livePublic", "current"), projectLive({ ...data, ...patch }));
    return next;
  });
}
