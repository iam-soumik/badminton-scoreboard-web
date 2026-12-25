import Message, { fieldAttributes } from "./Message.js";
import { useState } from "react";
import GuideHelp from "./GuideHelp.js";
import { useDispatch, useStore } from "react-redux";
import { useActiveTournament } from "../utils/tournament";
import { loadPrematch, setFirstServerTeam, swapTeams } from "../redux/gameSlice";
import { getStartingRoundIssue, getActiveTournamentRound, getFinalConflict, getMatchDisplayLabel, getSelectableMatches, getTournamentMatchRound, isMatchCompleted, isMatchReady } from "../utils/utility";
import { tournamentDataReady } from "../utils/tournamentDataCache";
import { getConfirmedPrematchOptions, getPrematchPayload, isPreparedMatchEligible } from "../utils/prematchData";

export default function PrematchPanel(props) {
  const tournament = useActiveTournament();
  return tournament?.id ? <TournamentPrematchPanel key={tournament.id} activeTournament={tournament} {...props} /> : null;
}

function TournamentPrematchPanel({ game, canManageMatch = true, activeTournament, tournamentData, onStartGame }) {
  const dispatch = useDispatch();
  const store = useStore();
  const [selectionError, setSelectionError] = useState("");
  const { cache, data } = tournamentData;
  const matches = data.matches.records, results = data.results.records, teams = data.teams.records;
  const loadingTournamentData = Object.values(data).some(item => ["not-loaded", "loading", "refreshing"].includes(item.status));
  const failed = Object.values(data).find(item => item.status === "failed");
  const ready = tournamentDataReady(data) && activeTournament._serverVerified;
  const selectableMatches = getConfirmedPrematchOptions(data, activeTournament);
  // Stale options are visible for reference only; they cannot be selected.
  const displayMatches = ready ? selectableMatches : getSelectableMatches(matches, results, teams, activeTournament.firstRound, false);
  const activeRound = ready ? getActiveTournamentRound(matches, results, activeTournament.firstRound, teams) : null;
  const configurationIssue = getStartingRoundIssue(activeTournament);
  const activeRoundHasMissingTeams = ready && matches.some(match => getTournamentMatchRound(match) === activeRound && !isMatchCompleted(match, results) && !isMatchReady(match, teams));
  const finalConflict = getFinalConflict(matches, results);
  const selectedMatchIsSelectable = isPreparedMatchEligible(data, activeTournament, game);
  const tournamentCompleted = ready && !activeRound && !finalConflict && matches.some(match => getTournamentMatchRound(match) === "F" && isMatchCompleted(match, results));
  const activeRoundBlocked = ready && Boolean(activeRound) && selectableMatches.length === 0;
  const tournamentFormat = activeTournament.gameFormat === 21 ? 21 : 15;

  function handleSelect(matchId) {
    setSelectionError("");
    if (globalThis.navigator?.onLine === false || !matchId || tournamentData.restartLocked || !canManageMatch || !ready || store.getState().game.matchStatus !== "idle") return;
    const payload = getPrematchPayload(cache.read(activeTournament.id), activeTournament, matchId);
    if (!payload) { setSelectionError("Match data changed. Select an eligible match again."); return; }
    if (!window.confirm("Load this match? Current setup will be replaced.")) return;
    if (payload.gameFormat !== tournamentFormat && !window.confirm(`This match uses ${payload.gameFormat}-point format while the tournament uses ${tournamentFormat}-point format. Continue with ${payload.gameFormat}-point format for this match?`)) return;
    dispatch(loadPrematch(payload));
    setSelectionError("");
  }

  function handleStart() {
    setSelectionError("");
    const current = store.getState().game;
    if (globalThis.navigator?.onLine === false || !canManageMatch || current.matchStatus !== "idle" || !isPreparedMatchEligible(cache.read(activeTournament.id), activeTournament, current)) {
      setSelectionError("Match data is not current or the selected match is no longer eligible. Refresh or select the match again.");
      return;
    }
    onStartGame();
  }

  return (
    <>
      <div className="prematch-panel">
        <h2 className="prematch-title">Prematch Setup</h2>
        <GuideHelp sectionId="prematch" label="Prematch setup help" />
        {game.matchStatus === "idle" && (
          <div className="prematch-controls">
            <div className="prematch-field prematch-match-field">
              <label>Select Match</label>
              <select
                aria-label="Select Match" {...fieldAttributes("prematch-selection-error", Boolean(selectionError))}
                value={selectedMatchIsSelectable ? game.prematch.matchId : ""}
                onChange={(e) => handleSelect(e.target.value)}
                disabled={tournamentData.restartLocked || !canManageMatch || !ready || selectableMatches.length === 0}
              >
                <option value="">
                  {loadingTournamentData ? "Loading matches..." : !ready ? "Waiting for verified tournament data" : "-- Select Match --"}
                </option>
                {displayMatches.map(m => (
                  <option key={m.id} value={m.id}>
                    {getMatchDisplayLabel(m)}
                  </option>
                ))}
              </select>
              {selectionError && <Message id="prematch-selection-error" className="ui-message-field">{selectionError}</Message>}
            </div>

            {!ready && <div className="round-info" role={loadingTournamentData && !failed ? "status" : "alert"}>{failed ? failed.error : loadingTournamentData ? "Loading tournament data..." : "Tournament data is stale or not yet server-confirmed. Match selection and Start Match are disabled."}</div>}
            {configurationIssue && <div className="round-info" role="alert">{configurationIssue} Starting a new match is disabled.</div>}
            <button className="utility-btn" disabled={loadingTournamentData} onClick={() => { setSelectionError(""); cache.refresh(activeTournament.id); }}>Refresh Tournament Data</button>
            {ready && game.prematch.matchId && !selectedMatchIsSelectable && <div className="round-info" role="alert">The prepared match or its teams have changed. Select an eligible match again before starting.</div>}

            {finalConflict && <div className="round-info" role="alert">{finalConflict}</div>}
            {activeRound === "F" && ready && !finalConflict && !selectableMatches.length && <Message severity="info">The Final requires both resolved Semi Final winners.</Message>}

            <div className="prematch-field">
              <label>Match Game Format</label>
              <select disabled={!canManageMatch || !selectedMatchIsSelectable} value={game.prematch.matchId ? game.gameFormat : tournamentFormat} onChange={(e) => {
                const next = Number(e.target.value);
                if (next !== tournamentFormat && !window.confirm(`This differs from the tournament ${tournamentFormat}-point format. Apply it only to this match?`)) return;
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
                onClick={handleStart}
              >
                Start Match
              </button>
            )}

            {ready && matches.length === 0 && (
              <div className="round-info">No tournament matches generated.</div>
            )}
            {ready && matches.length > 0 && !activeRound && !tournamentCompleted && <div className="round-info">No pending scheduled matches. Create the next round when ready.</div>}
            {tournamentCompleted && (
              <div className="round-info">Tournament completed - no pending matches.</div>
            )}
            {activeRoundHasMissingTeams && (
              <div className="round-info" role="alert">
                Current round has pending matches with missing or unresolved team assignments.
              </div>
            )}
            {activeRoundBlocked && !activeRoundHasMissingTeams && (
              <Message severity="info">Current round has no ready matches.</Message>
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












