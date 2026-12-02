import PrematchPanel from "./PrematchPanel";

export default function CenterPanel({
  game,
  canScore,
  undo,
  announceScore,
  manualSync,
  pause,
  resume,
  deviceMode,
  onStartNewMatch,
  onStartGame,
  canStartGame = false,
  canUndo = false,
  readOnly = false,
  setShowHistory
}) {

  /* 🧮 Build Set Grid */
  const MAX_SETS = 3;
  const setGrid = Array.from({ length: MAX_SETS }, (_, i) => {
    const completed = game.setResults[i];

    if (completed) {
      return {
        teamA: completed.teamA,
        teamB: completed.teamB,
        status: "completed"
      };
    }

    if (i + 1 === game.gameNumber) {
      return {
        teamA: game.score.teamA,
        teamB: game.score.teamB,
        status: "current"
      };
    }

    return { teamA: "", teamB: "", status: "future" };
  });

  return (
    <div className="center-panel">

      {/* 🔧 PREMATCH SECTION */}
      { game.matchStatus === "idle" && (
        <PrematchPanel game={game} canManageMatch={canStartGame} />
      )}

      {/* 🏆 SET GRID */}
      <div className="set-grid">

        <div className="cell header"></div>
        {setGrid.map((_, i) => (
          <div key={i} className="cell header">
            Set {i + 1}
          </div>
        ))}

        <div className="cell team-name">
          {game.players.teamA.map(p => p.name).join(" / ")}
        </div>
        {setGrid.map((s, i) => (
          <div key={i} className={`cell score ${s.status}`}>
            {s.teamA}
          </div>
        ))}

        <div className="cell team-name">
          {game.players.teamB.map(p => p.name).join(" / ")}
        </div>
        {setGrid.map((s, i) => (
          <div key={i} className={`cell score ${s.status}`}>
            {s.teamB}
          </div>
        ))}
      </div>

      {/* 🎛 UTILITY CONTROLS */}
      {!readOnly && (
        <div className="utility-div">

            {canStartGame && game.matchStatus === "live" && !game.started && !game.matchFinished && (
              <button
                className="utility-btn start-match-btn"
                onClick={onStartGame}
                aria-label={`Start game ${game.gameNumber}`}
              >
                <span className="start-game-play-icon" aria-hidden="true">▶</span>
                <span>Start Game {game.gameNumber}</span>
              </button>
            )}

            <button className="utility-btn" disabled={!canUndo} onClick={undo} >
              Undo
            </button>

            <button className="utility-btn" disabled={!canScore} onClick={announceScore} >
              Score
            </button>

            <button className="utility-btn"
              disabled={
                  deviceMode === "standby" ||
                  game.matchStatus !== "live"
              }
              onClick={manualSync}
            >
            🔄 Manual Sync
            </button>

            {game.matchStatus === "live" && game.started && (
            <button
                className="utility-btn"
                onClick={pause}
            >
                ⏸ Pause
            </button>
            )}

            {game.matchStatus === "paused" && (
            <button
                className="utility-btn"
                onClick={resume}
            >
                ▶ Resume
            </button>
            )}

            {game.matchFinished && (
              <button
                className="utility-btn"
                onClick={onStartNewMatch}
              >
                🆕 New Match
              </button>
            )}

            {game.history && game.history.length > 0 && (
              <button
                className="utility-btn history-btn"
                onClick={() => setShowHistory(true)}
              >
                📜 {game.matchFinished ? "Match History" : "History"}
              </button>
            )}

        </div>
      )}

    </div>
  );
}
