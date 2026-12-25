import Message from "./Message.js";
import PrematchPanel from "./PrematchPanel";

export default function CenterPanel({
  game,
  canControl = false,
  undo,
  announceScore,
  canAnnounce = false,
  manualSync,
  operatorMessage,
  pause,
  resume,
  deviceMode,
  onStartNewMatch,
  canStartNewMatch = false,
  onStartGame,
  canStartGame = false,
  canPrepareMatch = false,
  tournamentData,
  canUndo = false,
  readOnly = false,
  setShowHistory,
  syncStatus = "synced",
  resultSyncStatus = "none",
  onRetrySync,
  onRetryResult,
  onRetryResultDelete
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
      { !readOnly && deviceMode === "primary" && tournamentData && game.matchStatus === "idle" && (
        <PrematchPanel onStartGame={onStartGame} game={game} canManageMatch={canPrepareMatch} tournamentData={tournamentData} />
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

            {syncStatus !== "synced" && (
              <div className="sync-status" role={syncStatus === "failed" ? "alert" : "status"}>
                {syncStatus === "syncing" && "Syncing…"}
                {syncStatus === "failed" && (
                  <>
                    Sync failed. Local scoring continues.
                    <button className="utility-btn" onClick={onRetrySync}>Retry Sync</button>
                  </>
                )}
              </div>
            )}

            {resultSyncStatus === "delete-failed" && (
              <div className="sync-status" role="alert">
                Match result removal failed.
                <button className="utility-btn" onClick={onRetryResultDelete}>Retry Result Removal</button>
              </div>
            )}

            {game.matchFinished && resultSyncStatus !== "saved" && (
              <div className="sync-status" role={["failed", "pending"].includes(resultSyncStatus) ? "alert" : "status"}>
                {resultSyncStatus === "syncing" && "Saving match result…"}
                {resultSyncStatus === "pending" && "Match result save is waiting for Pull confirmation on Scoreboard."}
                {resultSyncStatus === "failed" && (
                  <>
                    Match result not saved.
                    <button className="utility-btn" onClick={onRetryResult}>Retry Result Save</button>
                  </>
                )}
              </div>
            )}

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

            <button className="utility-btn" disabled={!canAnnounce} onClick={announceScore} >
              Score
            </button>

            <button className="utility-btn"
              disabled={
                  !canControl ||
                  game.matchStatus !== "live"
              }
              onClick={manualSync}
            >
            🔄 Manual Sync
            </button>

            {operatorMessage?.target === "pull" && <Message severity={operatorMessage.severity} className="ui-action-feedback">{operatorMessage.text}</Message>}
            {game.matchStatus === "live" && game.started && (
            <button
                className="utility-btn"
                disabled={!canControl}
                onClick={pause}
            >
                ⏸ Pause
            </button>
            )}

            {game.matchStatus === "paused" && (
            <button
                className="utility-btn"
                disabled={!canControl}
                onClick={resume}
            >
                ▶ Resume
            </button>
            )}

            {game.matchFinished && (
              <button
                className="utility-btn"
                disabled={!canStartNewMatch}
                onClick={onStartNewMatch}
              >
                🆕 New Match
              </button>
            )}

            {game.matchFinished && operatorMessage?.target === "new" && <Message severity={operatorMessage.severity} className="ui-action-feedback">{operatorMessage.text}</Message>}
            {game.matchFinished && !canStartNewMatch && resultSyncStatus === "saved" && !operatorMessage && <Message className="ui-action-feedback">Verify Primary authority, Pull confirmation on Scoreboard and local recovery before preparing another match.</Message>}
            {(game.gameInitialStates?.length > 0 || game.rallyHistory?.length > 0 || game.history?.length > 0 || game.started) && (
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
