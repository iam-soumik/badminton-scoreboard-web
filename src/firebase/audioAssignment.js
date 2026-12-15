import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { tournamentLiveDoc, ACTIVE_TOURNAMENT_DOC } from "../utils/tournament";
import { writeAudioAssignment } from "../utils/audioAssignmentTransaction";
import { auth } from "./auth";

export async function assignMatchAudio({ tournamentId, actorId, targetId, expectedScope, expectedAssignmentRevision }) {
  const uid = auth.currentUser?.uid;
  if (!uid || !tournamentId || !actorId) throw new Error("Admin sign-in required.");
  return runTransaction(db, tx => writeAudioAssignment({
    tx, actorRef: doc(db, "devices", actorId), activeRef: doc(db, ...ACTIVE_TOURNAMENT_DOC),
    liveRef: tournamentLiveDoc(tournamentId), publicRef: tournamentLiveDoc(tournamentId, true), targetRef: targetId ? doc(db, "devices", targetId) : null,
    actorId, targetId, uid, tournamentId, expectedScope, expectedAssignmentRevision, timestamp: serverTimestamp(), requireTrustedRoles: true,
  }));
}
