import { useEffect, useRef, useState } from "react";
import "./MatchReview.css";

export default function MatchReview({ details, onBack, onConfirm }) {
  const dialog = useRef(null);
  const submitted = useRef(false);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const short = details?.points === 15;
  return <dialog className="match-review" ref={dialog} aria-labelledby="match-review-title"
    onCancel={onBack} onClick={event => { if (event.target === dialog.current) onBack(); }}>
    <div>
      <h2 id="match-review-title">{details ? "Review Game " + details.number : "Cancel current match?"}</h2>
      {details ? <>
        <p>{details.tournament} · {details.round} · {details.label}</p>
        <div className="review-court">
          {details.court.map(({ side, team, role, players }) => <section key={side}>
            <strong>{side === "left" ? "Left" : "Right"} · {team}</strong>
            {players.map(player => <div key={player.court}>
              <small>{player.court} {player.court === "RIGHT" && <b> · {role}</b>}</small>
              <span>{player.name}</span>
            </div>)}
          </section>)}
        </div>
        <p><strong>{details.points} points</strong> · Tournament {details.format}{details.scheduled && ` · Scheduled ${details.scheduled}`}
          {details.points !== details.format && " · Match override"}</p>
        <p>Best of three. Win by two, capped at {short ? 21 : 30}. Change ends after each game and at {short ? 8 : 11} in Game 3.</p>
        <label><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /> I verified the players, positions, service and scoring format.</label>
      </> : <p>The current scoring progress will be discarded. The scheduled match will remain available so you can correct the setup and start again.</p>}
      <footer>
        <button type="button" onClick={onBack}>{details ? "Back to Edit" : "Keep Match"}</button>
        <button type="button" className={details ? "confirm-start" : "cancel-match"} disabled={Boolean(details && !checked)}
          onClick={() => {
            if (submitted.current || (details && !checked)) return;
            submitted.current = true;
            onConfirm();
          }}>{details ? "Confirm & Start" : "Cancel Match"}</button>
      </footer>
    </div>
  </dialog>;
}
