import { writeProjectedLive } from "./publicProjections.js";
import { authorizedAdmin, nextAudioAssignment } from "./audioManagement.js";

// Shared with the production Firestore adapter. The live document is the
// single transaction contention point for scoring, scope changes and audio.
export async function writeAudioAssignment({ tx, actorRef, activeRef, liveRef, targetRef, publicRef, actorId, targetId, uid, tournamentId, expectedScope, expectedAssignmentRevision, timestamp, requireTrustedRoles = false }) {
  const [actor, active, live] = await Promise.all([tx.get(actorRef), tx.get(activeRef), tx.get(liveRef)]);
  if ((requireTrustedRoles && !actor.data()?.permissions?.includes("admin")) || !authorizedAdmin(actor.data(), uid)) throw new Error("Only an authorized Admin can manage audio.");
  if (active.data()?.tournamentId !== tournamentId) throw new Error("The active tournament changed.");
  const data = live.data() || {};
  if (expectedAssignmentRevision !== undefined && (Number(data.audioAssignment?.revision) || 0) !== expectedAssignmentRevision) throw new Error("Audio assignment changed. Review the current owner and retry.");
  const target = targetId ? await tx.get(targetRef) : null;
  if (targetId && !target?.exists()) throw new Error("Audio device no longer registered.");
  const assignment = nextAudioAssignment(data.audioAssignment, { tournamentId, game: data.gameState, authority: data.authority, actorId, device: targetId ? { ...target.data(), id: targetId } : null });
  if ((targetId || expectedAssignmentRevision !== undefined) && assignment.scope !== expectedScope) throw new Error("Match preparation changed. Refresh the selection.");
  writeProjectedLive(tx, liveRef, publicRef, data, { audioAssignment: { ...assignment, updatedAt: timestamp } });
  return assignment;
}
