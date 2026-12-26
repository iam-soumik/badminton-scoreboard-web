import LeftTeamPanel from "./LeftTeamPanel";
import RightTeamPanel from "./RightTeamPanel";
import CenterPanel from "./CenterPanel";
import SetPopup from "./SetPopup";
import { useEffect, useState } from "react";
import { formatDuration, getMatchDisplayLabel } from "../utils/utility";
import { matchClock, durationSeconds } from "../utils/matchClock.js";


export default function ScoreboardLayout({
  game,
  device,
  canScore,
  score,
  undo,
  announceScore,
  canAnnounce = false,
  pause,
  resume,
  manualSync,
  operatorMessage,
  setPopup,
  announceMatchResult,
  onSwap,   
  onSetPopupClose,
  onStartNewMatch,
  canStartNewMatch = false,
  onStartGame,
  canPrepareMatch = false,
  tournamentData,
  syncStatus = "synced",
  resultSyncStatus = "none",
  onRetrySync,
  onRetryResult,
  onRetryResultDelete,
  readOnly = false,
  // Scoreboard navigation is independent of account/device scoring authority.
  // The dedicated Projector route keeps its original display presentation.
  scoreboardRoute = false,
  setShowHistory,
}) {
  const [time, setTime] = useState(null);
  const { startTime, endTime } = game.matchTiming;
  const attempt = game.preparationSessionId;
  const running = game.matchStatus === "live" || game.matchStatus === "paused";

  useEffect(() => {
    if (!running || startTime == null) return;
    const read = matchClock(startTime);
    const interval = setInterval(() => setTime({ startTime, attempt, now: read() }), 1000);
    return () => clearInterval(interval);
  }, [running, startTime, attempt]);

  const current = time?.startTime === startTime && time?.attempt === attempt ? time?.now : null;
  const elapsed = formatDuration(durationSeconds(startTime, running ? current : endTime));

  // Preparation selects the right-court player. During play the server slot
  // stays with the player even as the court and the visual side change.
  const openingTeam = game.matchStatus === "idle" && game.matchConfig?.firstServerTeam;
  const servingTeam = openingTeam || game.server.team;
  const servingSlot = openingTeam
    ? game.players[servingTeam].findIndex(player => player.court === "RIGHT")
    : game.server.playerIndex;
  const serverName = game.teamInfo[servingTeam];
  const slotFor = team => !game.matchFinished && team === servingTeam ? servingSlot : null;
  const canControl = !readOnly && canScore;
  const scoringEnabled = canControl &&
    game.matchStatus === "live" &&
    game.started &&
    !game.matchFinished;
  const undoEnabled = canControl &&
    game.history?.length > 0 &&
    (game.matchStatus === "live" || game.matchStatus === "finished");
  const canSwap = canControl &&
    !game.matchFinished &&
    (game.matchStatus === "idle" ||
      (game.matchStatus === "live" && !game.started));

  return (
    <main className={`court ${game.matchFinished ? 'match-finished' : ''}`}>
        {
            game.matchStatus === "live" && (
            <div className="live-indicator">
                ● LIVE
            </div>
        )}

      <div className={`scoreboard-main-grid${scoreboardRoute ? " scoreboard-control-grid" : ""}`}>
        <LeftTeamPanel
          game={game}
          score={readOnly ? () => {} : score}
          canScore={scoringEnabled}
          canSwap={canSwap}
          servingSlot={slotFor(game.courtSides.left)}
          onSwap={onSwap}
        />

        <CenterPanel
          game={game}
          canControl={canControl}
          canUndo={undoEnabled}
          undo={undo}
          announceScore={announceScore}
          canAnnounce={canAnnounce}
          manualSync={manualSync}
          operatorMessage={operatorMessage}
          pause={pause}
          resume={resume}
          deviceMode={device?.mode}
          readOnly={readOnly}
          canStartGame={canControl}
          canPrepareMatch={canPrepareMatch}
          tournamentData={tournamentData}
          onStartGame={onStartGame}
          onStartNewMatch={onStartNewMatch}
          canStartNewMatch={canStartNewMatch}
          syncStatus={syncStatus}
          resultSyncStatus={resultSyncStatus}
          onRetrySync={onRetrySync}
          onRetryResult={onRetryResult}
          onRetryResultDelete={onRetryResultDelete}
          setShowHistory={setShowHistory}
        />

        <RightTeamPanel
          game={game}
          score={readOnly ? () => {} : score}
          canScore={scoringEnabled}
          canSwap={canSwap}
          servingSlot={slotFor(game.courtSides.right)}
          onSwap={onSwap}
        />
      </div>

      <section className="scoreboard-info-strip" aria-label="Match information">
        <div className="info-strip-section game-server-section">
          {getMatchDisplayLabel(game.prematch) && <strong>{getMatchDisplayLabel(game.prematch)}</strong>}
          <strong>Game {game.gameNumber}</strong>
          <span>Server: {serverName}</span>
        </div>
        <div className="info-strip-section duration-section">
          <strong>Match Duration</strong>
          <span>{elapsed}</span>
        </div>
        <div className="info-strip-section tip-section">
          <strong>Tip:</strong>
          <span>
            Use +1 buttons to add points. Match is played in Best of 3 games.
            Each game is first to {game.gameFormat || 21}, win by 2, capped at {game.gameFormat === 15 ? 21 : 30}.
          </span>
        </div>
      </section>

      {/* Popup only for scoring screen */}
      {!readOnly && setPopup && (
        <SetPopup
          result={setPopup}
          game={game}
          canScore={canScore}
          canUndo={undoEnabled}
          deviceMode={device?.mode}
          onUndo={undo}
          onAnnounce={announceMatchResult}
          canAnnounce={canAnnounce}
          onClose={onSetPopupClose}
        />
      )}

    </main>
  );
}
