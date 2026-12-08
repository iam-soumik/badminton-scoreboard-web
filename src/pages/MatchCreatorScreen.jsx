import { useState } from "react";
import { useActiveTournament } from "../utils/tournament";
import { useTournamentData } from "../utils/useTournamentData";
import { tournamentDataReady } from "../utils/tournamentDataCache";
import { getMatchLabels, getRoundWinnerTeams, isMatchCompleted, getMatchDisplayLabel, getTournamentMatchRound, getTournamentMatchSequence, getFinalConflict, getFinalParticipants, normalizeRound, sortTournamentMatches } from "../utils/utility";
import { saveTournamentMatch } from "../firebase/tournamentMatchManagement";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

const ROUND_ORDER = ["SUPER32", "PREQF", "QF", "SF", "F"];
const roundName = round => round === "F" ? "Final" : round === "PREQF" ? "PQF" : round;
const emptyForm = round => ({ round, label: "", teamAId: "", teamBId: "", editingId: null });

export default function MatchCreatorScreen({ canDelete = false } = {}) {
  const tournament = useActiveTournament();
  if (tournament === undefined) return <div>Loading active tournament...</div>;
  if (!tournament) return <div className="round-info">Create and activate a tournament before creating matches.</div>;
  // A tournament switch discards the old form and outstanding display callbacks.
  return <TournamentMatchCreator key={tournament.id} tournament={tournament} canDelete={canDelete} />;
}

function TournamentMatchCreator({ tournament, canDelete }) {
  const firstRound = normalizeRound(tournament.firstRound);
  const availableRounds = ROUND_ORDER.slice(Math.max(0, ROUND_ORDER.indexOf(firstRound)));
  const [form, setForm] = useState(() => emptyForm(availableRounds[0]));
  const { cache, data } = useTournamentData(tournament.id);
  const ready = Boolean(tournament._serverVerified && tournamentDataReady(data));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [openRound, setOpenRound] = useState(form.round);
  const { round, editingId } = form;
  const final = round === "F";
  const matches = data.matches.records, results = data.results.records, teams = data.teams.records;
  const conflict = getFinalConflict(matches, results);
  const finalExists = matches.some(m => getTournamentMatchRound(m) === "F" && m.id !== editingId) || results.some(r => getTournamentMatchRound(r) === "F");
  const slots = getFinalParticipants(matches, results, teams);
  const automaticFinal = final && firstRound !== "F";
  const previousRound = ROUND_ORDER[ROUND_ORDER.indexOf(round) - 1];
  const winnerEntries = round === firstRound ? [] : getRoundWinnerTeams(previousRound, results, matches, teams);
  const roundTeams = round === firstRound ? teams : winnerEntries.filter(entry => entry.team).map(entry => entry.team);
  const teamOptions = [...roundTeams].sort((a, b) => a.teamName.localeCompare(b.teamName));
  const label = final ? "Final" : form.label;
  const teamAId = automaticFinal ? slots.teamA?.id || "" : form.teamAId;
  const teamBId = automaticFinal ? slots.teamB?.id || "" : form.teamBId;
  const usedLabels = matches.filter(m => getTournamentMatchRound(m) === round && m.id !== editingId);
  const teamUsed = id => usedLabels.some(m => m.teamAId === id || m.teamBId === id);
  const duplicate = final ? finalExists : usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label }));
  const canSave = availableRounds.includes(round) && ready && !busy && !duplicate && !(final && conflict) && label && teamAId && teamBId && teamAId !== teamBId && (!automaticFinal || slots.ready);
  const update = patch => setForm(current => ({ ...current, ...patch }));
  const changeRound = next => { setForm(emptyForm(next)); setOpenRound(next); setError(""); };

  async function mutate(operation, matchId) {
    if ((operation === "delete" && !canDelete) || busy || !ready || !tournamentDataReady(cache.read(tournament.id)) || (operation !== "delete" && !canSave)) return;
    setBusy(true); setError("");
    try {
      const changed = await saveTournamentMatch(tournament.id, { operation, matchId, input: { round, label, teamAId, teamBId, gameFormat: form.gameFormat || tournament.gameFormat } });
      cache.expect(tournament.id, "matches", changed.id, changed.expected);
      setForm(emptyForm(round));
    } catch (err) { setError(err.message || "Unable to save match."); }
    finally { setBusy(false); }
  }

  function startEdit(match) {
    const next = getTournamentMatchRound(match);
    setForm({ round: next, label: getMatchDisplayLabel(match), teamAId: match.teamAId, teamBId: match.teamBId, editingId: match.id, gameFormat: match.gameFormat });
    setOpenRound(next); setError("");
  }

  const name = id => teams.find(t => t.id === id)?.teamName || "Unassigned";
  const teamSelect = (value, field, title) => <select aria-label={title} value={value} disabled={busy || automaticFinal} onChange={e => update({ [field]: e.target.value })}>
    <option value="">{title}</option>
    {teamOptions.map(t => <option key={t.id} value={t.id} className={teamUsed(t.id) ? "team-used" : ""}>{t.teamName}</option>)}
    {value && !teamOptions.some(t => t.id === value) && <option value={value}>{name(value)}</option>}
  </select>;

  return <div className="match-screen">
    <ActiveTournamentBanner compact />
    <div className="match-form">
      <h2>{editingId ? "Edit Match" : "Create Match"}</h2>
      {error && <div className="round-info" role="alert">{error}</div>}
      {conflict && <div className="round-info" role="alert">{conflict}</div>}
      {!ready && <div className="round-info">{Object.values(data).find(item => item.error)?.error || "Waiting for verified tournament data..."}</div>}
      <button className="utility-btn" onClick={() => cache.refresh(tournament.id)}>Refresh Tournament Data</button>
      <select aria-label="Round" value={round} disabled={busy || Boolean(editingId)} onChange={e => changeRound(e.target.value)}>
        {availableRounds.map(r => <option key={r} value={r}>{roundName(r)}</option>)}
      </select>
      {final ? <div className="round-info">Match: Final (one per tournament)</div> : <select aria-label="Match number" value={label} disabled={busy || Boolean(editingId)} onChange={e => update({ label: e.target.value })}>
        <option value="">Select Match</option>
        {getMatchLabels(round).map(item => <option key={item} value={item} disabled={usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label: item }))}>{item}</option>)}
        {editingId && !getMatchLabels(round).includes(label) && <option value={label}>{label}</option>}
      </select>}
      {final && finalExists && !conflict && <div className="round-info" role="alert">A Final already exists in this tournament.</div>}
      {automaticFinal && !slots.ready && <div className="round-info">Both Semi Final winners must be confirmed before creating the Final.</div>}
      {!final && winnerEntries.some(entry => !entry.team) && <div className="round-info">A previous-round winner could not be resolved to a unique team.</div>}
      {teamSelect(teamAId, "teamAId", automaticFinal ? "SF1 winner" : "Select Team A")}
      {teamSelect(teamBId, "teamBId", automaticFinal ? "SF2 winner" : "Select Team B")}
      <div className="form-buttons">
        <button className="save-btn" disabled={!canSave} onClick={() => mutate(editingId ? "update" : "create", editingId)}>{busy ? "Saving..." : editingId ? "Update Match" : "Add Match"}</button>
        {editingId && <button className="cancel-btn" disabled={busy} onClick={() => changeRound(round)}>Cancel</button>}
      </div>
    </div>
    <div className="match-list">
      <h2>Created Matches</h2>
      {availableRounds.map(r => {
        const roundMatches = sortTournamentMatches(matches.filter(m => getTournamentMatchRound(m) === r));
        return <div key={r} className="round-group">
          <h3 className="round-header" onClick={() => setOpenRound(openRound === r ? null : r)}><span className={`round-arrow ${openRound === r ? "open" : ""}`}>â–¸</span>{roundName(r)} ({roundMatches.length})</h3>
          <div className={`match-grid-wrapper ${openRound === r ? "open" : ""}`}><div className="match-grid">
            {roundMatches.map(m => {
              const completed = isMatchCompleted(m, results);
              const resolvedFinal = r === "F" && !completed && !conflict && firstRound !== "F";
              return <div key={m.id} className="match-card">
                <div className="match-label">{getMatchDisplayLabel(m)}{r === "F" && conflict ? ` (${m.label} / ${m.id})` : ""}</div>
                <div className="match-teams">{name(resolvedFinal ? slots.teamA?.id : m.teamAId)} <span>vs</span> {name(resolvedFinal ? slots.teamB?.id : m.teamBId)}</div>
                <div className="team-actions">
                  <button className="edit-btn" disabled={!ready || busy || completed || (r === "F" && Boolean(conflict))} onClick={() => startEdit(m)}>Edit</button>
                  {canDelete && <button className="delete-btn" disabled={!ready || busy || completed} onClick={() => { if (window.confirm("Delete this match?")) mutate("delete", m.id); }}>Delete</button>}
                </div>
              </div>;
            })}
          </div></div>
        </div>;
      })}
    </div>
  </div>;
}
