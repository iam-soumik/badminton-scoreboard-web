
export default function LeftTeamPanel({
  game,
  score,
  canScore,
  canSwap = false,
  servingSlot,
  onSwap           
}) {

  // 🔁 Resolve logical team from visual left side
  const leftTeam = game.courtSides.left;
  const leftPlayers = game.players[leftTeam];
  const teamId = game.prematch?.[leftTeam + "Id"] ?? leftTeam;

  return (
    <div className="team left">
      <div className="players-section">
        {/* Player 1 */}
        {leftPlayers[0] && (
          <div
            key={teamId + ":0"}
            className={`
              player-badge
              court-${leftPlayers[0].court.toLowerCase()}
              ${servingSlot === 0
                ? "serving-player"
                : "partner-player"}
            `}
          >
            {leftPlayers[0].name}
          </div>
        )}

        {/* 🔄 Swap Button Between Players */}
        {canSwap && !game.matchFinished && (
          <button
            className="swap-btn"
            onClick={() => onSwap(leftTeam)}
          >
            🔄 Swap
          </button>
        )}

        {/* Player 2 */}
        {leftPlayers[1] && (
          <div
            key={teamId + ":1"}
            className={`
              player-badge
              court-${leftPlayers[1].court.toLowerCase()}
              ${servingSlot === 1
                ? "serving-player"
                : "partner-player"}
            `}
          >
            {leftPlayers[1].name}
          </div>
        )}
      </div>
      <div className="team-footer">
        <div
          key={game.score[leftTeam]}
          className="team-score score-animate"
        >
          {game.score[leftTeam]}
        </div>

        <button
          className="score-btn"
          onClick={() => score("left")}
          disabled={
            game.matchFinished ||
            !canScore ||
            game.matchStatus !== "live" 
          }
        >
          +1
        </button>
      </div>

    </div>
  );
}
