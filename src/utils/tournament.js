import { db } from "../firebase/firebase";
import { useEffect, useState, createContext, useContext, createElement } from "react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getTournamentSwitchBlockReason } from "./tournamentSwitchValidation";
import { revokeAudio } from "./audioManagement";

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

export function tournamentLiveDoc(tournamentId) {
  return tournamentSubDoc(tournamentId, "live", "current");
}

export async function getActiveTournament() {
  const snap = await getDoc(doc(db, ...ACTIVE_TOURNAMENT_DOC));
  if (!snap.exists() || !snap.data().tournamentId) return null;
  const id = snap.data().tournamentId;
  const tournament = await getDoc(tournamentDoc(id));
  return tournament.exists() ? { id: tournament.id, ...tournament.data() } : null;
}

export function subscribeActiveTournament(onChange, onError) {
  let sequence = 0;
  const unsubscribe = onSnapshot(doc(db, ...ACTIVE_TOURNAMENT_DOC), async (snap) => {
    const currentSequence = ++sequence;
    const id = snap.data()?.tournamentId;
    if (!id) return onChange(null);
    try {
      const tournament = await getDoc(tournamentDoc(id));
      if (currentSequence !== sequence) return;
      onChange(tournament.exists() ? { id: tournament.id, ...tournament.data() } : null);
    } catch (error) { onError?.(error); }
  }, onError);
  return () => {
    sequence += 1;
    unsubscribe();
  };
}

export async function listTournaments() {
  const snap = await getDocs(collection(db, "tournaments"));
  return snap.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function createTournament(input) {
  const id = input.id || `tournament_${Date.now()}`;
  const data = {
    name: input.name?.trim() || "Untitled Tournament",
    edition: input.edition?.trim() || "",
    venue: input.venue?.trim() || "",
    date: input.date || "",
    teamCount: Number(input.teamCount) || 8,
    firstRound: input.firstRound || "QF",
    gameFormat: Number(input.gameFormat) === 21 ? 21 : 15,
    status: input.status || "draft",
    createdAt: input.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(tournamentDoc(id), data);
  return { id, ...data };
}

export async function updateTournament(tournamentId, input) {
  await setDoc(tournamentDoc(tournamentId), { ...input, updatedAt: serverTimestamp() }, { merge: true });
}

export async function setActiveTournament(tournamentId, { canSwitch = true } = {}) {
  if (!canSwitch) throw new Error("Tournament switching is not allowed on this device");
  if (!tournamentId) throw new Error("A target tournament is required");
  const activeRef = doc(db, ...ACTIVE_TOURNAMENT_DOC);
  await runTransaction(db, async (transaction) => {
    const activeSnap = await transaction.get(activeRef);
    const targetSnap = await transaction.get(tournamentDoc(tournamentId));
    if (!targetSnap.exists()) throw new Error("The selected tournament no longer exists");
    if (activeSnap.data()?.tournamentId === tournamentId) return;
    const currentId = activeSnap.data()?.tournamentId;
    const liveSnap = currentId ? await transaction.get(tournamentLiveDoc(currentId)) : null;
    const reason = getTournamentSwitchBlockReason({
      liveData: liveSnap?.data(),
      activeData: activeSnap.data(),
    });
    if (reason) throw new Error(reason);
    if (liveSnap?.data()?.audioAssignment?.deviceId) {
      transaction.set(tournamentLiveDoc(currentId), {
        audioAssignment: { ...revokeAudio(liveSnap.data().audioAssignment, currentId, liveSnap.data().gameState), updatedAt: serverTimestamp() },
      }, { merge: true });
    }
    transaction.set(activeRef, { tournamentId, updatedAt: serverTimestamp() }, { merge: true });
  });
}

export function useTournamentCollection(tournamentId, name) {
  return tournamentId ? tournamentCollection(tournamentId, name) : null;
}

export function useActiveTournament() {
  return useContext(ActiveTournamentContext);
}

export const ActiveTournamentContext = createContext(null);

export function ActiveTournamentProvider({ children }) {
  const [tournament, setTournament] = useState(undefined);
  useEffect(() => {
    const unsubscribe = subscribeActiveTournament((nextTournament) => {
      setTournament(nextTournament);
    }, () => setTournament(null));
    return () => {
      unsubscribe();
    };
  }, []);
  return createElement(ActiveTournamentContext.Provider, { value: tournament }, children);
}

