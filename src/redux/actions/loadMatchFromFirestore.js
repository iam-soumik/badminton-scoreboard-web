import { db } from "../../firebase";
import { doc, getDoc } from "firebase/firestore";
import { setFullState } from "../gameSlice";
import { tournamentLiveDoc } from "../../utils/tournament";

export async function fetchMatchState(dispatch, tournamentId) {
  const ref = tournamentId ? tournamentLiveDoc(tournamentId) : doc(db, "matches", "live");

  const snap = await getDoc(ref);

  if (snap.exists()) {
    const serverGame = snap.data().gameState;
    dispatch(setFullState(serverGame));
  }
}
