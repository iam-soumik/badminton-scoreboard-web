import { useEffect, useRef, useState } from "react";

import { getDoc, onSnapshot } from "firebase/firestore";
import { useDispatch } from "react-redux";
import { tournamentCollection, tournamentDoc, tournamentSubDoc, useActiveTournament } from "../utils/tournament";
import { loadPrematch, reset, setFirstServerTeam, startMatch, swapTeams } from "../redux/gameSlice";
import {
  getActiveTournamentRound,
  getFinalConflict,
  getMatchDisplayLabel,
  getSelectableMatches,
  getTournamentMatchRound,
  isMatchCompleted,
  isMatchReady,
} from "../utils/utility";

export default function PrematchPanel(props) {
  const tournament = useActiveTournament();
  return tournament?.id ? <TournamentPrematchPanel key={tournament.id} activeTournament={tournament} {...props} /> : null;
}

function TournamentPrematchPanel({ game, canManageMatch = true, activeTournament }) {
  const dispatch = useDispatch();
  const [matches, setMatches] = useState([]);
  const [results, setResults] = useState([]);
  const [resultsConfirmed, setResultsConfirmed] = useState(false);
  const [teams, setTeams] = useState([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [loadingResults, setLoadingResults] = useState(true);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [dataErrors, setDataErrors] = useState({
    matches: null,
    results: null,
    teams: null,
  });
  const [selectionError, setSelectionError] = useState("");
  const [tournamentFormat, setTournamentFormat] = useState(15);
  const [matchFormat, setMatchFormat] = useState(15);
  const selectionRequest = useRef(0);
  const latestSelection = useRef([]);

  const setDataError = (source, error) => {
    setDataErrors(current => ({
      ...current,
      [source]: error ? `Unable to load ${source}. Please try again.` : null,
    }));
  };

  useEffect(() => {
    getDoc(tournamentDoc(activeTournament.id))
      .then(snap => {
        if (snap.exists()) setTournamentFormat(snap.data().gameFormat === 21 ? 21 : 15);
      })
      .catch(error => {
        console.error("Failed to load tournament configuration:", error);
      });

    const unsubscribeMatches = onSnapshot(tournamentCollection(activeTournament.id, "tournamentMatches"), matchSnap => {
      setMatches(matchSnap.docs.map(d => ({
        id: d.id,
        ...d.data()
      })));
      setDataError("matches", null);
      setLoadingMatches(false);
    }, error => {
      console.error("Failed to load tournament matches:", error);
      setDataError("matches", error);
      setLoadingMatches(false);
    });

    const unsubscribeResults = onSnapshot(tournamentCollection(activeTournament.id, "matchResults"), { includeMetadataChanges: true }, resultSnap => {
      setResults(resultSnap.docs.filter(d => !d.metadata.hasPendingWrites).map(d => ({
        id: d.id,
        ...d.data()
      })));
      setResultsConfirmed(!resultSnap.metadata.fromCache && !resultSnap.metadata.hasPendingWrites);
      setDataError("results", null);
      setLoadingResults(false);
    }, error => {
      console.error("Failed to load match results:", error);
      setDataError("results", error);
      setLoadingResults(false);
    });

    const unsubscribeTeams = onSnapshot(tournamentCollection(activeTournament.id, "teams"), teamSnap => {
      setTeams(teamSnap.docs.map(d => ({
        id: d.id,
        ...d.data()
      })));
      setDataError("teams", null);
      setLoadingTeams(false);
    }, error => {
      console.error("Failed to load teams:", error);
      setDataError("teams", error);
      setLoadingTeams(false);
    });

    return () => {
      selectionRequest.current += 1;
      unsubscribeMatches();
      unsubscribeResults();
      unsubscribeTeams();
    };
  }, [activeTournament?.id]);

  const loadingTournamentData = loadingMatches || loadingResults || loadingTeams;
  const dataError = Object.values(dataErrors).find(Boolean) || "";
  const tournamentDataReady = !loadingTournamentData && !dataError;
  const selectableMatches = tournamentDataReady
    ? getSelectableMatches(matches, results, teams, activeTournament.firstRound, resultsConfirmed)
    : [];
  const activeRound = tournamentDataReady
    ? getActiveTournamentRound(matches, results)
    : null;
  const activeRoundMatches = activeRound
    ? matches.filter(match => getTournamentMatchRound(match) === activeRound)
    : [];
  const activeRoundHasMissingTeams = tournamentDataReady && activeRoundMatches.some(match =>
    !isMatchCompleted(match, results) && !isMatchReady(match, teams)
  );
  const finalConflict = getFinalConflict(matches, results);
  const selectedMatchIsSelectable = selectableMatches.some(match => {
    if (match.id !== game.prematch.matchId) return false;
    if (getTournamentMatchRound(match) !== "F") return true;
    // Side swaps are permitted; changed semifinal winners are not.
    return [match.teamAId, match.teamBId].sort().join("|") === [game.prematch.teamAId, game.prematch.teamBId].sort().join("|");
  });
  const tournamentCompleted = tournamentDataReady && matches.length > 0 && !activeRound && !finalConflict;
  const activeRoundBlocked = tournamentDataReady && Boolean(activeRound) && selectableMatches.length === 0;

  useEffect(() => {
    latestSelection.current = canManageMatch ? selectableMatches : [];
  });

  useEffect(() => {
    if (!canManageMatch || game.matchStatus !== "idle") return;
    if (!game.prematch.matchId) return;
    if (!tournamentDataReady) return;
    if (selectedMatchIsSelectable) return;

    dispatch(reset());
  }, [
    dispatch,
    game.matchStatus,
    game.prematch.matchId,
    tournamentDataReady,
    selectedMatchIsSelectable,
    canManageMatch,
  ]);

  const handleSelect = async (matchId) => {
    if (!matchId || !canManageMatch) return;
    const request = ++selectionRequest.current;
    const match = selectableMatches.find(m => m.id === matchId);
    if (!match) return;

    const confirmLoad = window.confirm(
      "Load this match? Current setup will be replaced."
    );
    if (!confirmLoad) return;

    try {
      const snap = await getDoc(tournamentSubDoc(activeTournament.id, "tournamentMatches", matchId));
      if (!snap.exists()) {
        setSelectionError("The selected match is no longer available.");
        return;
      }
      // Use resolved semifinal slots, not stale legacy participant fields.
      const data = getTournamentMatchRound(match) === "F" ? { ...snap.data(), teamAId: match.teamAId, teamBId: match.teamBId } : snap.data();
      const configuredFormat = data.gameFormat === 15 ? 15 : tournamentFormat;
      setTournamentFormat(configuredFormat);
      const selectedFormat = match.gameFormat === 15 || match.gameFormat === 21 ? match.gameFormat : configuredFormat;
      if (selectedFormat !== configuredFormat) {
        const override = window.confirm(`This match uses ${selectedFormat}-point format while the tournament uses ${configuredFormat}-point format. Continue with ${selectedFormat}-point format for this match?`);
        if (!override) { setMatchFormat(configuredFormat); return; }
      }
      setMatchFormat(selectedFormat);

      const teamASnap = await getDoc(tournamentSubDoc(activeTournament.id, "teams", data.teamAId));
      const teamBSnap = await getDoc(tournamentSubDoc(activeTournament.id, "teams", data.teamBId));
      if (!teamASnap.exists() || !teamBSnap.exists()) {
        setSelectionError("The selected match does not have two valid team records.");
        return;
      }

      const teamAData = teamASnap.data();
      const teamBData = teamBSnap.data();

      if (request !== selectionRequest.current) return;
      const current = latestSelection.current.find(item => item.id === matchId);
      if (!current || (getTournamentMatchRound(match) === "F" && (current.teamAId !== data.teamAId || current.teamBId !== data.teamBId))) {
        setSelectionError("Match eligibility or team assignments changed. Select the match again.");
        return;
      }
      dispatch(loadPrematch({
        matchId,
        tournamentMatchId: matchId,
        matchLabel: data.label,
        round: getTournamentMatchRound(match),
        teamAId: data.teamAId,
        teamBId: data.teamBId,

        teamA: {
          name: teamAData.teamName,
          players: teamAData.players
        },
        teamB: {
          name: teamBData.teamName,
          players: teamBData.players
        },
        gameFormat: selectedFormat
      }));
      setSelectionError("");
    } catch (error) {
      console.error("Failed to load selected match:", error);
      setSelectionError("Unable to load the selected match. Please try again.");
    }
  };

  return (
    <>
      <div className="prematch-panel">
        <h2 className="prematch-title">Prematch Setup</h2>
        {game.matchStatus === "idle" && (
          <div className="prematch-controls">
            <div className="prematch-field prematch-match-field">
              <label>Select Match</label>
              <select
                value={selectedMatchIsSelectable ? game.prematch.matchId : ""}
                onChange={(e) => handleSelect(e.target.value)}
                disabled={!canManageMatch || !tournamentDataReady || selectableMatches.length === 0}
              >
                <option value="">
                  {loadingTournamentData ? "Loading matches..." : dataError ? "Match data unavailable" : "-- Select Match --"}
                </option>
                {selectableMatches.map(m => (
                  <option key={m.id} value={m.id}>
                    {getMatchDisplayLabel(m)}
                  </option>
                ))}
              </select>
            </div>

            {dataError && (
              <div className="round-info">{dataError} Select Match is disabled until the data is available.</div>
            )}
            {selectionError && (
              <div className="round-info">{selectionError}</div>
            )}

            {finalConflict && <div className="round-info" role="alert">{finalConflict}</div>}
            {activeRound === "F" && !resultsConfirmed && <div className="round-info">Waiting for server-confirmed tournament results before selecting the Final.</div>}
            {activeRound === "F" && resultsConfirmed && !finalConflict && !selectableMatches.length && <div className="round-info">The Final requires both resolved Semi Final winners.</div>}

            <div className="prematch-field">
              <label>Match Game Format</label>
              <select disabled={!canManageMatch} value={matchFormat} onChange={(e) => {
                const next = Number(e.target.value);
                if (next !== tournamentFormat && !window.confirm(`This differs from the tournament ${tournamentFormat}-point format. Apply it only to this match?`)) return;
                setMatchFormat(next);
                dispatch({ type: "game/setGameFormat", payload: next });
              }}>
                <option value={21}>21 points</option>
                <option value={15}>15 points</option>
              </select>
            </div>

            <div className="service-selection prematch-field">
              <h4>First Serve</h4>
              <label>Serving Team</label>
              <select
                disabled={!canManageMatch}
                value={game.matchConfig.firstServerTeam}
                onChange={(e) =>
                  dispatch(setFirstServerTeam(e.target.value))
                }
              >
                <option value="teamA">
                  {game.players.teamA.map(p => p.name).join(" / ")}
                </option>
                <option value="teamB">
                  {game.players.teamB.map(p => p.name).join(" / ")}
                </option>
              </select>
            </div>

            {selectedMatchIsSelectable && (
              <button
                className="start-match-btn"
                disabled={!canManageMatch}
                onClick={() => dispatch(startMatch())}
              >
                Start Match
              </button>
            )}

            {tournamentDataReady && matches.length === 0 && (
              <div className="round-info">No tournament matches generated.</div>
            )}
            {tournamentCompleted && (
              <div className="round-info">Tournament completed - no pending matches.</div>
            )}
            {activeRoundHasMissingTeams && (
              <div className="round-info">
                Current round has pending matches with missing or unresolved team assignments.
              </div>
            )}
            {activeRoundBlocked && !activeRoundHasMissingTeams && (
              <div className="round-info">Current round has no ready matches.</div>
            )}
          </div>
        )}
      </div>
      {game.matchStatus === "idle" && (
        <button
          className="swapTeams-btn"
          disabled={!canManageMatch}
          onClick={() => dispatch(swapTeams())}
        >
          Swap Teams
        </button>
      )}
    </>
  );
}












