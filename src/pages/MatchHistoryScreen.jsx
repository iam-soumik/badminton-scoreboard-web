import { getDoc, getDocs } from "firebase/firestore";
import { useEffect, useState } from "react";


import MatchHistoryView from "../components/MatchHistoryView";
import { tournamentCollection, tournamentLiveDoc, useActiveTournament } from "../utils/tournament";

export default function MatchHistoryScreen() {

  const [game,setGame] = useState(null);
  const [results, setResults] = useState([]);
  const activeTournament = useActiveTournament();

  useEffect(()=>{

    let cancelled = false;
    const loadHistory = async () => {
      const tournamentId = activeTournament?.id;
      if (!tournamentId) return;

      const [snap, resultSnap] = await Promise.all([
        getDoc(tournamentLiveDoc(tournamentId)),
        getDocs(tournamentCollection(tournamentId, "matchResults")),
      ]);
      if (cancelled) return;
      const uniqueResults = new Map();
      resultSnap.docs.forEach(d => {
        const result = { id: d.id, ...d.data() };
        uniqueResults.set(result.matchId || result.tournamentMatchId || d.id, result);
      });
      setResults([...uniqueResults.values()]);

      if(snap.exists()){
        const data = snap.data();

        if(data.gameState && !cancelled){
          setGame(data.gameState);
        }
      }

    }

    loadHistory();
    return () => { cancelled = true; };

  },[activeTournament?.id]);

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  if(!game && results.length === 0){
    return <div>No match history available</div>
  }

  return (
    <div className="history-screen-wrapper history-results-wrapper">
      {results.length > 0 && (
        <section className="completed-results-history">
          <h2>Completed Matches</h2>
          <div className="completed-results-list">
            {results.map(result => (
              <div className="completed-result-card" key={result.id}>
                <strong>{result.matchLabel || result.matchId || result.id}</strong>
                <span>{result.teamAName || "Team A"} vs {result.teamBName || "Team B"}</span>
                <span>Winner: {result.winnerTeamName || result.winner || "—"}</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {game && <MatchHistoryView game={game} isPopup={false} />}
    </div>
  )
}



