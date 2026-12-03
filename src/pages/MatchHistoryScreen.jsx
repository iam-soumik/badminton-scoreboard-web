import { getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";


import MatchHistoryView from "../components/MatchHistoryView";
import { tournamentLiveDoc, useActiveTournament } from "../utils/tournament";

export default function MatchHistoryScreen() {

  const [game,setGame] = useState(null);
  const activeTournament = useActiveTournament();

  useEffect(()=>{

    const loadHistory = async () => {
      if (!activeTournament?.id) return;

      const snap = await getDoc(tournamentLiveDoc(activeTournament.id));

      if(snap.exists()){
        const data = snap.data();

        if(data.gameState){
          setGame(data.gameState);
        }
      }

    }

    loadHistory();

  },[activeTournament?.id]);

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  if(!game){
    return <div>No match history available</div>
  }

  return (
    <MatchHistoryView
        game={game}
        isPopup={false}
    />
  )
}



