import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { useActiveTournament } from "../utils/tournament";
import { useTournamentData } from "../utils/useTournamentData";
import { tournamentDataReady } from "../utils/tournamentDataCache";
import { ROUND_ORDER, getStartingRoundIssue, getSuper32PriorWinners, getMatchLabels, getRoundWinnerTeams, isMatchCompleted, getMatchDisplayLabel, getTournamentMatchRound, getTournamentMatchSequence, getFinalConflict, getFinalParticipants, normalizeRound, sortTournamentMatches } from "../utils/utility";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { saveTournamentMatch } from "../firebase/tournamentMatchManagement";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import UiIcon from "../components/UiIcon";
import RoundDisclosure from "../components/RoundDisclosure";

const roundName = round => round === "F" ? "Final" : round === "PREQF" ? "PQF" : round;
const emptyForm = round => ({ round, label: "", teamAId: "", teamBId: "", editingId: null });

export default function MatchCreatorScreen({ canDelete = false } = {}) {
  const tournament = useActiveTournament();
  if (tournament === undefined) return <div>Loading active tournament...</div>;
  if (!tournament) return <div className="round-info">Create and activate a tournament before creating matches.</div>;
  // A tournament switch discards the old form and outstanding display callbacks.
  return <TournamentMatchCreator key={`${tournament.id}:${tournament.firstRound}`} tournament={tournament} canDelete={canDelete} />;
}

function TournamentMatchCreator({ tournament, canDelete }) {
  const firstRound = normalizeRound(tournament.firstRound);
  const configurationIssue = getStartingRoundIssue(tournament);
  const availableRounds = ROUND_ORDER.slice(Math.max(0, ROUND_ORDER.indexOf(firstRound)));
  const [form, setForm] = useState(() => emptyForm(availableRounds[0]));
  const { cache, data } = useTournamentData(tournament.id);
  const ready = Boolean(tournament._serverVerified && tournamentDataReady(data));
  const refreshing = Object.values(data).some(item => ["not-loaded", "loading", "refreshing"].includes(item.status));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const operationLock = useRef(false);
  const [openRound, setOpenRound] = useState(form.round);
  useNavigationRisk("draft", () => (form.editingId || form.label || form.teamAId || form.teamBId || form.gameFormat) ? "Unsaved form changes may be lost if you leave." : "");
  const { round, editingId } = form;
  const final = round === "F";
  const matches = data.matches.records, results = data.results.records, teams = data.teams.records;
  const conflict = getFinalConflict(matches, results);
  const finalExists = matches.some(m => getTournamentMatchRound(m) === "F" && m.id !== editingId) || results.some(r => getTournamentMatchRound(r) === "F");
  const slots = getFinalParticipants(matches, results, teams);
  const automaticFinal = final && firstRound !== "F";
  const previousRound = ROUND_ORDER[ROUND_ORDER.indexOf(round) - 1];
  const priorWinners = firstRound === "SUPER32" && round !== firstRound ? getSuper32PriorWinners(round, matches, results, teams) : null;
  const priorReady = firstRound !== "SUPER32" || round === firstRound || Boolean(priorWinners);
  const winnerEntries = round === firstRound ? [] : getRoundWinnerTeams(previousRound, results, matches, teams);
  const roundTeams = round === firstRound ? teams : winnerEntries.filter(entry => entry.team).map(entry => entry.team);
  const teamOptions = [...roundTeams].sort((a, b) => a.teamName.localeCompare(b.teamName));
  const label = final ? "Final" : form.label;
  const teamAId = automaticFinal ? slots.teamA?.id || "" : form.teamAId;
  const teamBId = automaticFinal ? slots.teamB?.id || "" : form.teamBId;
  const usedLabels = matches.filter(m => getTournamentMatchRound(m) === round && m.id !== editingId);
  const teamUsed = id => usedLabels.some(m => m.teamAId === id || m.teamBId === id);
  const duplicate = final ? finalExists : usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label }));
  const saveBlocks = [
    configurationIssue,
    !priorReady && "Complete the previous round before creating this match.",
    priorWinners && (!priorWinners.includes(teamAId) || !priorWinners.includes(teamBId)) && "Select confirmed winners from the previous round.",
    !availableRounds.includes(round) && "Select a supported round.",
    !ready && "Refresh tournament data and wait for server confirmation.",
    busy && "A match operation is in progress.",
    duplicate && "This match number is already used.",
    final && conflict,
    !label && "Select a match number.",
    (!teamAId || !teamBId) && "Select both teams.",
    teamAId && teamAId === teamBId && "Select two distinct teams.",
    automaticFinal && !slots.ready && "Confirm both Semi Final winners."
  ].filter(Boolean);
  const canSave = saveBlocks.length === 0;
  const update = patch => setForm(current => ({ ...current, ...patch }));
  const changeRound = next => { setForm(emptyForm(next)); setOpenRound(next); setError(""); };

  async function mutate(operation, matchId) {
    return protectUpdateOperation("match management", async () => {
    if (operationLock.current) return;
    if (operation === "delete" && !canDelete) return setError("Only an Admin can delete a scheduled match.");
    if (configurationIssue || !ready || !tournamentDataReady(cache.read(tournament.id)) || (operation !== "delete" && !canSave)) return setError(configurationIssue || saveBlocks.join(" ") || "Refresh verified tournament data before making changes.");
    operationLock.current = true; setBusy(true); setError(""); setSuccess("");
    try {
      const changed = await saveTournamentMatch(tournament.id, { operation, matchId, input: { round, label, teamAId, teamBId, gameFormat: form.gameFormat || tournament.gameFormat } });
      cache.expect(tournament.id, "matches", changed.id, changed.expected);
      setForm(emptyForm(round));
      setSuccess(operation === "delete" ? "Match deletion acknowledged." : "Match saved successfully.");
    } catch (err) { setError(operationErrorMessage(err, "save the match")); }
    finally { operationLock.current = false; setBusy(false); }

    });
  }

  function startEdit(match) {
    const next = getTournamentMatchRound(match);
    setForm({ round: next, label: getMatchDisplayLabel(match), teamAId: match.teamAId, teamBId: match.teamBId, editingId: match.id, gameFormat: match.gameFormat });
    setOpenRound(next); setError("");
  }

  const name = id => teams.find(t => t.id === id)?.teamName || "Unassigned";
  const teamSelect = (value, field, title) => <label className="management-field">{title}<select aria-label={title} value={value} disabled={busy || automaticFinal} onChange={e => update({ [field]: e.target.value })}>
    <option value="">{title}</option>
    {teamOptions.map(t => <option key={t.id} value={t.id} className={teamUsed(t.id) ? "team-used" : ""}>{t.teamName}</option>)}
    {value && !teamOptions.some(t => t.id === value) && <option value={value}>{name(value)}</option>}
  </select></label>;
  const teamDetails = id => {
    const team = teams.find(t => t.id === id);
    const players = Array.isArray(team?.players) ? team.players.join(" / ") : "";
    return <div className="match-participant"><strong>{name(id)}</strong>{players && players !== team.teamName && <span>{players}</span>}</div>;
  };

  return <div className="match-screen">
    <ActiveTournamentBanner compact />
    <div className="match-form">
      <div className="match-form-heading">
        <h2>{editingId ? "Edit Match" : "Create Match"}</h2>
        <button type="button" className="match-refresh" disabled={refreshing || busy} onClick={() => cache.refresh(tournament.id)}><UiIcon name="refresh" />{refreshing ? "Refreshing…" : "Refresh Tournament Data"}</button>
      </div>
      {error && <div className="round-info" role="alert">{error}</div>}{success && <div className="round-info" role="status">{success}</div>}
      {configurationIssue && <div className="round-info" role="alert">{configurationIssue} Match changes are disabled until configuration is resolved.</div>}
      {!priorReady && <div className="round-info">Complete every earlier round slot (including recorded byes) before configuring this round.</div>}
      {conflict && <div className="round-info" role="alert">{conflict}</div>}
      {!ready && <div className="round-info">{Object.values(data).find(item => item.error)?.error || "Waiting for verified tournament data..."}</div>}
      <label className="management-field">Round<select aria-label="Round" value={round} disabled={busy || Boolean(editingId)} onChange={e => changeRound(e.target.value)}>
        {availableRounds.map(r => <option key={r} value={r}>{roundName(r)}</option>)}
      </select></label>
      {final ? <div className="round-info">Match: Final (one per tournament)</div> : <label className="management-field">Match number<select aria-label="Match number" value={label} disabled={busy || Boolean(editingId)} onChange={e => update({ label: e.target.value })}>
        <option value="">Select Match</option>
        {getMatchLabels(round).map(item => <option key={item} value={item} disabled={usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label: item }))}>{item}</option>)}
        {editingId && !getMatchLabels(round).includes(label) && <option value={label}>{label}</option>}
      </select></label>}
      {final && finalExists && !conflict && <div className="round-info" role="alert">A Final already exists in this tournament.</div>}
      {automaticFinal && !slots.ready && <div className="round-info">Both Semi Final winners must be confirmed before creating the Final.</div>}
      {!final && winnerEntries.some(entry => !entry.team) && <div className="round-info">A previous-round winner could not be resolved to a unique team.</div>}
      {teamSelect(teamAId, "teamAId", automaticFinal ? "SF1 winner" : "Select Team A")}
      {teamSelect(teamBId, "teamBId", automaticFinal ? "SF2 winner" : "Select Team B")}
      {saveBlocks.length > 0 && <ul className="round-info" role="status">{saveBlocks.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      <div className="form-buttons">
        <button className="save-btn" disabled={!canSave} onClick={() => mutate(editingId ? "update" : "create", editingId)}>{busy ? "Saving..." : editingId ? "Update Match" : "Add Match"}</button>
        {editingId && <button className="cancel-btn" disabled={busy} onClick={() => changeRound(round)}>Cancel</button>}
      </div>
    </div>
    <div className="match-list">
      <h2>Created Matches</h2>
      {availableRounds.map(r => {
        const roundMatches = sortTournamentMatches(matches.filter(m => getTournamentMatchRound(m) === r));
        return <RoundDisclosure key={r} id={`created-round-${r}`} title={roundName(r)} count={roundMatches.length} expanded={openRound === r} onToggle={() => setOpenRound(openRound === r ? null : r)}>
            {roundMatches.map(m => {
              const completed = isMatchCompleted(m, results);
              const resolvedFinal = r === "F" && !completed && !conflict && firstRound !== "F";
              return <div key={m.id} className="match-card">
                <div className="match-label">{getMatchDisplayLabel(m)}{r === "F" && conflict ? ` (${m.label} / ${m.id})` : ""}</div>
                <div className="match-teams">{teamDetails(resolvedFinal ? slots.teamA?.id : m.teamAId)} <span className="match-versus">vs</span> {teamDetails(resolvedFinal ? slots.teamB?.id : m.teamBId)}</div>
                {completed && <small>Completed match: its historical record is protected.</small>}
                <div className="team-actions">
                  <button className="edit-btn" disabled={Boolean(configurationIssue) || !ready || busy || completed || (r === "F" && Boolean(conflict))} onClick={() => startEdit(m)}>Edit</button>
                  {canDelete && <button className="delete-btn" disabled={Boolean(configurationIssue) || !ready || busy || completed} onClick={() => { if (window.confirm("Delete this match?")) mutate("delete", m.id); }}>Delete</button>}
                </div>
              </div>;
            })}
        </RoundDisclosure>;
      })}
    </div>
  </div>;
}
