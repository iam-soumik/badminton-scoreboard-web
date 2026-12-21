import { doc, getDocsFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { ACTIVE_TOURNAMENT_DOC, tournamentCollection, tournamentDoc, tournamentLiveDoc, tournamentSubDoc } from "../utils/tournament";
import { mutateTournamentMatch } from "../utils/matchManagementTransaction";

export function saveTournamentMatch(tournamentId, { operation, matchId, input }) {
  const matchCollection = tournamentCollection(tournamentId, "tournamentMatches");
  const match = matchId ? doc(matchCollection, matchId) : doc(matchCollection, input.round === "F" ? "final" : input.label);
  const read = async name => {
    const snapshot = await getDocsFromServer(tournamentCollection(tournamentId, name));
    if (snapshot.metadata.hasPendingWrites) throw new Error("Wait for pending tournament changes to be acknowledged.");
    return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
  };
  return runTransaction(db, transaction => mutateTournamentMatch({
    transaction, operation, input, matchId: match.id, activeTournamentId: tournamentId, timestamp: serverTimestamp(),
    refs: { active: doc(db, ...ACTIVE_TOURNAMENT_DOC), tournament: tournamentDoc(tournamentId), guard: tournamentSubDoc(tournamentId, "matchManagement", "revision"), integrity: tournamentSubDoc(tournamentId,"rosterIntegrity","verified"), finalSlot: tournamentSubDoc(tournamentId, "matchSlots", "final"), match, result: tournamentSubDoc(tournamentId, "matchResults", match.id), live: tournamentLiveDoc(tournamentId) },
    readMatches: () => read("tournamentMatches"), readResults: () => read("matchResults"), readTeams: () => read("teams"),
  }));
}
