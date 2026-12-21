import { db } from "../firebase/firebase";
import { useEffect, useState, useRef, createContext, useContext, createElement } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  query,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { getTournamentSwitchBlockReason, switchingGame, switchResultMatches } from "./tournamentSwitchValidation";
import { writeProjectedLive } from "./publicProjections";
import { revokeAudio } from "./audioManagement";
import { watchActiveTournament } from "./activeTournamentSubscription";
import { liveErrorStatus } from "./scoreboardView";
import { useUpdateGuard } from "./useUpdateGate.js";
import { createTournamentConfiguration, editTournamentConfiguration } from "./tournamentConfiguration.js";

export const ACTIVE_TOURNAMENT_DOC = ["appConfig", "activeTournament"];

export function tournamentDoc(tournamentId) {
  return doc(db, "tournaments", tournamentId);
}

export function tournamentCollection(tournamentId, name) {
  return collection(db, "tournaments", tournamentId, name);
}

export function tournamentSubDoc(tournamentId, name, id) {
  return doc(db, "tournaments", tournamentId, name, id);
}

export function tournamentLiveDoc(tournamentId, publicView = false) {
  return tournamentSubDoc(tournamentId, publicView ? "livePublic" : "live", "current");
}

export async function getActiveTournament() {
  const snap = await getDoc(doc(db, ...ACTIVE_TOURNAMENT_DOC));
  if (!snap.exists() || !snap.data().tournamentId) return null;
  const id = snap.data().tournamentId;
  const tournament = await getDoc(tournamentDoc(id));
  return tournament.exists() ? { id: tournament.id, ...tournament.data() } : null;
}

export function subscribeActiveTournament(onChange, onError) {
  return watchActiveTournament({
    watchPointer: (next, error) => onSnapshot(doc(db, ...ACTIVE_TOURNAMENT_DOC), { includeMetadataChanges: true }, next, error),
    watchConfig: (id, next, error) => onSnapshot(tournamentDoc(id), { includeMetadataChanges: true }, next, error),
    onChange, onError,
  });
}

export async function listTournaments({ serverOnly = false } = {}) {
  const snap = await (serverOnly ? getDocsFromServer : getDocs)(collection(db, "tournaments"));
  return snap.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function createTournament(input) {
  const id = input.id || `tournament_${Date.now()}`;
  const data = await runTransaction(db, transaction => createTournamentConfiguration({ transaction, ref: tournamentDoc(id), integrityRef:tournamentSubDoc(id,"rosterIntegrity","verified"), input, timestamp: serverTimestamp() }));
  return { id, ...data };
}

export async function updateTournament(tournamentId, input, { repairStartingRound = false, assertLocalSafe } = {}) {
  const read = async (name, max) => {
    const snap = await getDocsFromServer(query(tournamentCollection(tournamentId, name), limit(max)));
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) throw new Error("Wait for server-confirmed tournament data.");
    return snap.size;
  };
  return runTransaction(db, transaction => editTournamentConfiguration({
    transaction, input, repairStartingRound, assertLocalSafe, timestamp: serverTimestamp(), tournamentId,
    verifyPrimary: async (tx,id) => (await tx.get(doc(db,"devices",id))).data(),
    refs: { tournament: tournamentDoc(tournamentId), live: tournamentLiveDoc(tournamentId), guard: tournamentSubDoc(tournamentId, "matchManagement", "revision"), registrationGuard: tournamentSubDoc(tournamentId, "teamRegistration", "revision"), finalSlot: tournamentSubDoc(tournamentId, "matchSlots", "final") },
    readBracketEvidence: async () => (await Promise.all(["tournamentMatches", "matchResults", "resultSummaries"].map(name => read(name, 1)))).some(Boolean),
    readTeamCount: count => read("teams", count + 1),
  }));
}

export async function setActiveTournament(tournamentId, { canSwitch = true, assertLocalSafe } = {}) {
  if (!canSwitch) throw new Error("Tournament switching is not allowed on this device");
  if (!tournamentId) throw new Error("A target tournament is required");
  const activeRef = doc(db, ...ACTIVE_TOURNAMENT_DOC);
  await runTransaction(db, async (transaction) => {
    const activeSnap = await transaction.get(activeRef);
    const targetSnap = await transaction.get(tournamentDoc(tournamentId));
    if (!targetSnap.exists()) throw new Error("The selected tournament no longer exists");
    if (activeSnap.data()?.tournamentId === tournamentId) return;
    const currentId = activeSnap.data()?.tournamentId;
    await assertLocalSafe?.(currentId, tournamentId);
    const liveSnap = currentId ? await transaction.get(tournamentLiveDoc(currentId)) : null;
    const liveData = liveSnap?.data();
    const primaryId = liveData?.authority?.deviceId;
    const primary = primaryId ? (await transaction.get(doc(db,"devices",primaryId))).data() : null;
    const reason = getTournamentSwitchBlockReason({
      liveData, activeData: activeSnap.data(), primary, verifyPrimary: true, tournamentId: currentId,
    });
    if (reason) throw new Error(reason);
    const currentGame = switchingGame(liveData, activeSnap.data());
    if (currentGame?.matchStatus === "finished") {
      const matchId = currentGame.prematch?.tournamentMatchId || currentGame.prematch?.matchId;
      const saved = matchId ? await transaction.get(tournamentSubDoc(currentId, "matchResults", matchId)) : null;
      if (!switchResultMatches(currentGame, saved?.data(), currentId)) {
        throw new Error("Tournament switching is blocked until the completed result is acknowledged in canonical permanent storage.");
      }
    }
    if (liveSnap?.data()?.audioAssignment?.deviceId) {
      writeProjectedLive(transaction, tournamentLiveDoc(currentId), tournamentLiveDoc(currentId, true), liveSnap.data(), {
        audioAssignment: { ...revokeAudio(liveSnap.data().audioAssignment, currentId, liveSnap.data().gameState), updatedAt: serverTimestamp() },
      });
    }
    transaction.set(activeRef, { tournamentId, updatedAt: serverTimestamp() });
  });
}

export function useTournamentCollection(tournamentId, name) {
  return tournamentId ? tournamentCollection(tournamentId, name) : null;
}

export function useActiveTournament() {
  return useContext(ActiveTournamentContext);
}

export const ActiveTournamentContext = createContext(null);
const ActiveTournamentErrorContext = createContext(null);
export function useActiveTournamentError() {
  return useContext(ActiveTournamentErrorContext);
}

export function ActiveTournamentProvider({ children }) {
  const [tournament, setTournament] = useState(undefined);
  const [error, setError] = useState(null);
  // The update interlock also sees an incoming scope change before React commits
  // it. This uses the existing subscription, not another tournament watch.
  const latest = useRef({ tournament: undefined, error: null });
  useUpdateGuard("tournament", () => latest.current.error || error || latest.current.tournament !== tournament || tournament === undefined || (tournament && !tournament._serverVerified) ? "Active tournament is changing or not server verified." : "");
  useEffect(() => {
    const unsubscribe = subscribeActiveTournament((nextTournament) => {
      latest.current = { tournament: nextTournament, error: null };
      setTournament(nextTournament);
      setError(null);
    }, failure => { latest.current = { ...latest.current, error: liveErrorStatus(failure) }; setError(liveErrorStatus(failure)); setTournament(previous => previous ?? null); });
    return () => {
      unsubscribe();
    };
  }, []);
  return createElement(ActiveTournamentContext.Provider, { value: tournament },
    createElement(ActiveTournamentErrorContext.Provider, { value: error }, children));
}

