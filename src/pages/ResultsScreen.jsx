import { useEffect, useState } from "react";

import { getDocs } from "firebase/firestore";
import { getMatchDisplayLabel, getTournamentMatchRound, resultMatchesTournamentMatch, sortMatchResultsNewestFirst } from "../utils/utility";
import { listTournaments, tournamentCollection, useActiveTournament } from "../utils/tournament";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function ResultsScreen({ publicView = false }) {

  const [loadedResults, setLoadedResults] = useState(null);
  const [listError, setListError] = useState("");
  const [resultError, setResultError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const activeTournament = useActiveTournament();
  const [availableTournaments, setAvailableTournaments] = useState([]);
  const [selection, setSelectedTournamentId] = useState(null);
  const selectedTournamentId = selection || activeTournament?.id || (activeTournament === null ? availableTournaments[0]?.id : null) || null;
  const results = loadedResults && loadedResults.tournamentId === selectedTournamentId ? loadedResults.items : [];
  const selectedTournament = availableTournaments.find((t) => t.id === selectedTournamentId) || null;

  useEffect(() => {
    let cancelled = false;
    listTournaments().then(items => { if (!cancelled) { setAvailableTournaments(items); setListError(""); } }).catch(error => { if (!cancelled) setListError(operationErrorMessage(error, "load tournaments")); });
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => {

    let cancelled = false;
    async function loadResults() {
        if (!selectedTournamentId) return;

        const [resultSnap, matchSnap, teamSnap] = await Promise.all([
            getDocs(tournamentCollection(selectedTournamentId, publicView ? "resultSummaries" : "matchResults")),
            getDocs(tournamentCollection(selectedTournamentId, "tournamentMatches")),
            publicView ? Promise.resolve({ docs: [] }) : getDocs(tournamentCollection(selectedTournamentId, "teams")),
        ]);
        const matchList = matchSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const teamMap = {};
        teamSnap.docs.forEach(d => {
            teamMap[d.id] = { id: d.id, ...d.data() };
        });
        const list = [];
        for (const d of resultSnap.docs) {
            const result = d.data();
            const match = matchList.find(m => resultMatchesTournamentMatch(result, m));
            const teamAId = result.teamAId || match?.teamAId;
            const teamBId = result.teamBId || match?.teamBId;
            const winnerTeamId = result.winnerTeamId;
            const teamAData = teamMap[teamAId];
            const teamBData = teamMap[teamBId];
            const winnerTeamData = teamMap[winnerTeamId];
            const teamA = teamAData?.players?.join(" / ") || result.teamAName || "Team A";
            const teamB = teamBData?.players?.join(" / ") || result.teamBName || "Team B";
            const winnerDisplay = winnerTeamData?.players?.join(" / ") || result.winnerTeamName || result.winner;

            list.push({
                id: d.id,
                ...result,
                match,
                teamA,
                teamB,
                winnerDisplay
            });
        }
        const uniqueResults = new Map();
        list.forEach(result => uniqueResults.set(result.matchId || result.tournamentMatchId || result.id, result));
        if (!cancelled) { setLoadedResults({ tournamentId: selectedTournamentId, items: sortMatchResultsNewestFirst([...uniqueResults.values()]) }); setResultError(null); }
    }

    loadResults().catch(error => { if (!cancelled) setResultError({ tournamentId: selectedTournamentId, message: operationErrorMessage(error, "load match results") }); });
    return () => { cancelled = true; };

  }, [selectedTournamentId, publicView, attempt]);

    const conflictingFinals = results.filter(r => getTournamentMatchRound(r.match || r) === "F");
    const groupedResults = {};

    results.forEach(r => {

        const roundCode = getTournamentMatchRound(r.match || r); // QF

        let roundName = "";

        if (roundCode === "QF") roundName = "QUARTER FINAL";
        else if (roundCode === "SF") roundName = "SEMI FINAL";
        else if (roundCode === "F") roundName = "FINAL";
        else roundName = roundCode;

        if (!groupedResults[roundName]) {
            groupedResults[roundName] = [];
        }

        groupedResults[roundName].push(r);

    });

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  return (
    <div className="results-screen">

        <ActiveTournamentBanner tournament={selectedTournament} viewed />

        <h1 className="results-title">TOURNAMENT RESULTS</h1>
        {selectedTournamentId && loadedResults?.tournamentId !== selectedTournamentId && resultError?.tournamentId !== selectedTournamentId && <p role="status">Loading match results...</p>}
        {!selectedTournamentId && !listError && <p role="status">Select an available tournament to view results.</p>}
        {loadedResults?.tournamentId === selectedTournamentId && selectedTournamentId && !results.length && !resultError && <p>No completed match results recorded.</p>}
        {availableTournaments.length > 0 && <select value={selectedTournamentId || ""} onChange={(e) => { setSelectedTournamentId(e.target.value); setResultError(null); }} aria-label="Tournament history">
          {availableTournaments.map((t) => <option key={t.id} value={t.id}>{t.name}{t.id === activeTournament?.id ? " (Active)" : ""}</option>)}
        </select>}
        {listError && <p role="alert">{listError}</p>}
        {resultError?.tournamentId === selectedTournamentId && <p role="alert">{resultError.message} {results.length > 0 && "Showing previously loaded results, not a fresh confirmation."}</p>}
        {(listError || resultError?.tournamentId === selectedTournamentId) && <button onClick={() => { setListError(""); setResultError(null); setAttempt(n => n + 1); }}>Retry</button>}

        {conflictingFinals.length > 1 && <div className="round-info ui-message--warning" role="status">Multiple historical Final results exist. Their original identities are shown for review.</div>}
        {Object.entries(groupedResults).map(([round, matches]) => (
            <div key={round} className="round-section">
                <h2 className="round-title">{round}</h2>
                <div className="results-table-scroll" role="region" aria-label={`${round} results`} tabIndex={0}>
                <table className="results-table">
                    <thead>
                        <tr>
                        <th>Match</th>
                        <th>Team 1</th>
                        <th>Team 2</th>
                        <th>Sets</th>
                        <th>Winner</th>
                        </tr>
                    </thead>

                    <tbody>

                        {matches.map(r => {
                            const setScores = (r.setResults || [])
                                .map(s => `${s.teamA}-${s.teamB}`)
                                .join(" ");
  return (
                                <tr key={r.id}>
                                    <td>{getMatchDisplayLabel(r.match || r)}{conflictingFinals.length > 1 && getTournamentMatchRound(r.match || r) === "F" ? ` (${r.matchLabel || r.id} / ${r.matchId || r.id})` : ""}</td>
                                    <td>{r.teamA?.toUpperCase()}</td>
                                    <td>{r.teamB?.toUpperCase()}</td>
                                    <td>{setScores}</td>
                                    <td className="winner-cell">
                                        {r.winnerDisplay?.toUpperCase()}
                                    </td>
                                </tr>
                            );
                        })}

                    </tbody>

                </table>
                </div>

            </div>

        ))}

    </div>
    );
}



