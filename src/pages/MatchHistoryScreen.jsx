import { getDoc, getDocs } from "firebase/firestore";
import { useEffect, useState } from "react";
import MatchHistoryView from "../components/MatchHistoryView";
import { listTournaments, tournamentCollection, tournamentLiveDoc, useActiveTournament } from "../utils/tournament";
import { getMatchDisplayLabel, getTournamentMatchRound, sortMatchResultsNewestFirst } from "../utils/utility";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { getResultHistoryGame } from "../utils/rallyHistory";

export default function MatchHistoryScreen() {
  const activeTournament = useActiveTournament();
  const [tournaments, setTournaments] = useState([]);
  const [selection, setSelection] = useState(null);
  const tournamentId = selection || activeTournament?.id;
  const [loaded, setLoaded] = useState(null);
  const [selectedMatch, setSelectedMatch] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listTournaments().then(items => { if (!cancelled) setTournaments(items); })
      .catch(error => { if (!cancelled) setError({ message: operationErrorMessage(error, "load tournaments"), list: true }); });
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => {
    if (!tournamentId) return;
    let cancelled = false;
    async function loadHistory() {
      try {
        const [snap, resultSnap] = await Promise.all([
          getDoc(tournamentLiveDoc(tournamentId)),
          getDocs(tournamentCollection(tournamentId, "matchResults")),
        ]);
        if (cancelled) return;
        const unique = new Map();
        for (const item of resultSnap.docs) {
          const result = { ...item.data(), id: item.id };
          const key = result.tournamentMatchId || result.matchId || item.id;
          const previous = unique.get(key);
          if (!previous || (!previous.historyComplete && result.historyComplete) || (!previous.historyComplete && !result.historyComplete && item.id === key)) unique.set(key, result);
        }
        setLoaded({ tournamentId, game: snap.data()?.gameState || null, results: sortMatchResultsNewestFirst([...unique.values()]) });
      } catch (err) {
        if (!cancelled) setError({ message: operationErrorMessage(err, "load match history"), tournamentId });
      }
    }
    loadHistory();
    return () => { cancelled = true; };
  }, [tournamentId, attempt]);

  const visibleError = error?.list || error?.tournamentId === tournamentId ? error.message : "";
  const data = loaded?.tournamentId === tournamentId ? loaded : null;
  const results = data?.results || [];
  const conflictingFinals = results.filter(item => getTournamentMatchRound(item) === "F").length > 1;
  const labelFor = item => `${getMatchDisplayLabel(item) || item.id}${conflictingFinals && getTournamentMatchRound(item) === "F" ? ` (${item.matchLabel || item.id} / ${item.matchId || item.id})` : ""}`;
  const result = results.find(item => item.id === selectedMatch);
  const game = result ? getResultHistoryGame(result) : data?.game;
  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  return <div className="history-screen-wrapper history-results-wrapper">
    <section className="completed-results-history">
      <h2>Match History</h2>
      <label>Tournament <select aria-label="Tournament history" value={tournamentId || ""} onChange={e => { setSelection(e.target.value); setSelectedMatch(""); setError(""); }}>
        {!tournamentId && <option value="">Choose tournament</option>}
        {tournaments.map(item => <option key={item.id} value={item.id}>{item.name}{item.id === activeTournament?.id ? " (Active)" : ""}</option>)}
      </select></label>
      {visibleError && <p role="alert">{visibleError} {data && "Showing previously loaded history."} <button onClick={() => { setError(""); setAttempt(n => n + 1); }}>Retry</button></p>}
      {tournamentId && !data && !visibleError && <p>Loading match history…</p>}
      {data && <>
        {conflictingFinals && <p className="ui-message--warning" role="status">Multiple historical Final results exist. Original identities are shown for review.</p>}
        <label>Match <select aria-label="Match history" value={result?.id || ""} onChange={e => setSelectedMatch(e.target.value)}>
          <option value="">Current / most recent live state</option>
          {results.map(item => <option key={item.id} value={item.id}>{labelFor(item)} · {item.teamAName || "Team A"} vs {item.teamBName || "Team B"}</option>)}
        </select></label>
        {results.length > 0 && <div className="completed-results-list">
          {results.map(item => <button type="button" className="completed-result-card" key={item.id} onClick={() => setSelectedMatch(item.id)} aria-pressed={selectedMatch === item.id}>
            <strong>{labelFor(item)}</strong>
            <span>{item.teamAName || "Team A"} vs {item.teamBName || "Team B"}</span>
            <span>Winner: {item.winnerTeamName || item.winner || "—"}</span>
            <span>{item.historyComplete ? `${item.rallyCount} rallies` : "Legacy / partial history"}</span>
          </button>)}
        </div>}
      </>}
    </section>
    {game ? <MatchHistoryView key={`${tournamentId}:${result?.id || "live"}`} game={game} isPopup={false} /> : data && <p>No match history available.</p>}
  </div>;
}
