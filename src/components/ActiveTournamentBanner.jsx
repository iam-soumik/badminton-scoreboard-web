import { useActiveTournament } from "../utils/tournament";
import { getTournamentDisplay } from "../utils/tournamentDisplay";

export default function ActiveTournamentBanner({ tournament: suppliedTournament, compact = false, viewed = false }) {
  const contextTournament = useActiveTournament();
  const rawTournament = suppliedTournament === undefined ? contextTournament : suppliedTournament;
  if (rawTournament === undefined) return <div className={`active-tournament-banner ${compact ? "compact" : ""}`} role="status">Loading tournament…</div>;
  const tournament = getTournamentDisplay(rawTournament);
  if (!tournament) return <div className={`active-tournament-banner empty ${compact ? "compact" : ""}`} role="status">No active tournament selected.</div>;
  return (
    <section className={`active-tournament-banner ${compact ? "compact" : ""}`} aria-label={`${viewed ? "Viewed" : "Active"} tournament`}>
      <div className="active-tournament-heading">
        <span className="active-tournament-status"><span className="active-tournament-dot" />{viewed ? "VIEWING" : "ACTIVE"}</span>
        <strong>{tournament.name || "Unnamed tournament"}</strong>
        {tournament.edition && <span>Edition {tournament.edition}</span>}
      </div>
      <div className="active-tournament-details"><span>{Number(tournament.teamCount) || 0} teams</span><span>{Number(tournament.gameFormat) === 21 ? "21-point" : "15-point"} games</span></div>
    </section>
  );
}
