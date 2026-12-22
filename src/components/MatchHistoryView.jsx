import { useState } from "react";
import MiniCourt from "./MiniCourt";
import { getHistoryRows, getHistoryRowDisplay, getHistoryScoreDisplay } from "../utils/rallyHistory";

import { getMatchDisplayLabel } from "../utils/utility";

const playerLabel = player => player ? `${player.name} (${player.court === "RIGHT" ? "R" : "L"})` : "Unavailable";

export default function MatchHistoryView({ game, onClose, isPopup }) {
  const [selectedSet, setSelectedSet] = useState("all");
  const { history, rallies, rows } = getHistoryRows(game);
  const games = [...new Set(rows.map(row => row.gameNumber))];
  const activeSet = games.some(number => String(number) === selectedSet) ? selectedSet : "all";
  const visible = activeSet === "all" ? rows : rows.filter(row => String(row.gameNumber) === activeSet);
  // Completed legacy games without any recoverable entry must also be reported.
  const startedGames = (game.setResults?.length || 0) + (game.started && !game.matchFinished ? 1 : 0);
  const missingInitial = Array.from({ length: startedGames }, (_, i) => i + 1).filter(number => !rows.some(row => row.initial && row.gameNumber === number));
  const matchLabel = getMatchDisplayLabel(game.prematch) || "Match";
  return (
    <div className={isPopup ? "history-popup-wrapper" : "history-screen-wrapper"}>
      <div className="history-container">
        {onClose && <button className="history-close" onClick={onClose} aria-label="Close match history">x</button>}
        <div className="history-title-body">
          <h2 className="history-title">Match History</h2>
          <span>{matchLabel} — {game.teamInfo?.teamA} vs {game.teamInfo?.teamB}</span>
        </div>
        <p>{rallies.length} recorded rallies of {history.rallyCount ?? rallies.length} · {rows.length} state entries ({rows.filter(row => row.initial).length} initial)</p>
        {Boolean(game.setResults?.length) && <p>Game scores: {game.setResults.map(score => `${score.teamA}-${score.teamB}`).join(" | ")}</p>}
        {!history.historyComplete && <p className="ui-message--warning" role="status">Complete rally history is unavailable for this older or partially recorded match. Available records are shown below.</p>}
        {missingInitial.length > 0 && <p className="ui-message--warning" role="status">Initial state unavailable for game(s) {missingInitial.join(", ")}.</p>}
        {rows.some(row => row.reconstructed || row.legacy) && <p>* Reconstructed from available historical data; original start timestamps or post-rally court records may be unavailable.</p>}
        {rows.some(row => !row.courtState) && <p className="ui-message--warning" role="status">Some historical court states cannot be reliably reconstructed. Those scores are shown in Team A – Team B order instead.</p>}
        <div className="set-filter">
          <button className={activeSet === "all" ? "active" : ""} onClick={() => setSelectedSet("all")}>All Games</button>
          {games.map(number => <button key={number} className={activeSet === String(number) ? "active" : ""} onClick={() => setSelectedSet(String(number))}>Game {number}</button>)}
        </div>
        {visible.length ? <div className="history-table">
          <div className="history-header">
            <span># / Game</span><span>Score (Left – Right)</span><span>Next Server</span><span>Next Receiver</span><span>Rally Winner / Status</span><span>Court State</span>
          </div>
          <div className="history-body">
            {visible.map(row => {
              const display = getHistoryRowDisplay(row, history.rallyRoster);
              const score = getHistoryScoreDisplay(row, game.teamInfo);
              const completion = row.matchTerminal ? "Match completed" : row.terminal ? "Game completed" : null;
              return <div className="history-row" key={row.eventId}>
                <span>{row.initial ? "Start" : row.rallyNumber} / G{row.gameNumber}{row.reconstructed || row.legacy ? " *" : ""}</span>
                <span className="score-history" title={score.description}>
                  <span aria-hidden="true">{score.text}</span>
                  {!score.courtOrdered && <small className="history-score-fallback" aria-hidden="true">Team A – Team B</small>}
                  <span className="history-score-description">{score.description}</span>
                </span>
                <span className="server">{completion ? "—" : playerLabel(display?.server)}</span>
                <span className="receiver">{completion ? "—" : playerLabel(display?.receiver)}</span>
                <span className={`winner ${row.winnerTeam || ""}`}>{row.initial ? "Game started" : game.teamInfo?.[row.winnerTeam]}{completion && <small className="history-completion">{completion}</small>}</span>
                <span>{display ? <MiniCourt snapshot={display.snapshot} serverSide={display.server?.court} serverTeam={display.server?.court ? display.serverTeam : null} receiverTeam={display.receiver?.court ? display.receiverTeam : null} /> : "Unavailable"}</span>
              </div>;
            })}
          </div>
        </div> : <p>No recorded game states are available.</p>}
      </div>
    </div>
  );
}
