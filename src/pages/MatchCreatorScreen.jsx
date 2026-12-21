import Message, { fieldAttributes, pristineValidation, validationEvent, visibleFieldError, waitingDataSeverity } from "../components/Message.js";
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
  const [validation, setValidation] = useState(pristineValidation);
  const touch = field => setValidation(current => validationEvent(current, "blur", field));
  const resetValidation = () => setValidation(pristineValidation());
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
  const label = final ? "Final" : form.label;
  const teamAId = automaticFinal ? slots.teamA?.id || "" : form.teamAId;
  const teamBId = automaticFinal ? slots.teamB?.id || "" : form.teamBId;
  const usedLabels = matches.filter(m => getTournamentMatchRound(m) === round && m.id !== editingId);
  // This cache is already scoped to the active tournament. Reserve participants
  // by immutable ID for this round only, including completed matches and byes.
  // The match being edited is excluded from usedLabels above.
  const occupiedTeamIds = new Set(usedLabels.flatMap(m => [m.teamAId, m.teamBId]).filter(Boolean));
  const selectionPool = automaticFinal ? [slots.teamA, slots.teamB].filter(Boolean) : roundTeams;
  const teamOptions = [...new Map(selectionPool.filter(t => t?.id && !occupiedTeamIds.has(t.id)).map(t => [t.id, t])).values()]
    .sort((a, b) => a.teamName.localeCompare(b.teamName));
  const eligibleIds = new Set(teamOptions.map(t => t.id));
  const unavailable = id => Boolean(id && !eligibleIds.has(id));
  const selectionRestriction = id => occupiedTeamIds.has(id) ? "Team already used in this round. Select another team." :
    "Selected team is no longer eligible for this round. Select another team.";
  const availabilityIssue = ready && !automaticFinal && teamOptions.length < 2
    ? teamOptions.length === 1 ? "Only one eligible team remains in this round. Two distinct teams are required."
      : roundTeams.length ? "No eligible teams remain. All available teams are already assigned to matches in this round."
        : round === firstRound ? "No eligible teams are registered for this tournament." : "No eligible previous-round winners are available yet."
    : "";
  const duplicate = final ? finalExists : usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label }));
  const allSlotsCreated = !editingId && (final ? finalExists : getMatchLabels(round).every(item => usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label: item }))));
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
    unavailable(teamAId) && selectionRestriction(teamAId),
    unavailable(teamBId) && selectionRestriction(teamBId),
    automaticFinal && !slots.ready && "Confirm both Semi Final winners."
  ].filter(Boolean);
  const canSave = saveBlocks.length === 0;
  const update = patch => { setForm(current => ({ ...current, ...patch })); setValidation(current => validationEvent(current, "change", Object.keys(patch)[0])); setError(""); setSuccess(""); };
  const changeRound = next => { setForm(emptyForm(next)); resetValidation(); setOpenRound(next); setError(""); setSuccess(""); };

  async function mutate(operation, matchId) {
    return protectUpdateOperation("match management", async () => {
    if (operationLock.current) return;
    const target = operation === "delete" ? matchId : "form";
    setError(""); setSuccess("");
    if (operation !== "delete") setValidation(current => validationEvent(current, "submit"));
    if (operation === "delete" && !canDelete) return setError({ target, text: "Only an Admin can delete a scheduled match." });
    if (configurationIssue || !ready || !tournamentDataReady(cache.read(tournament.id))) return setError({ target, text: configurationIssue || "Refresh verified tournament data before making changes." });
    // Field errors and the separate safety/availability messages already describe invalid drafts.
    if (operation !== "delete" && !canSave) return;
    operationLock.current = true; setBusy(true); setError(""); setSuccess("");
    try {
      const changed = await saveTournamentMatch(tournament.id, { operation, matchId, input: { round, label, teamAId, teamBId, gameFormat: form.gameFormat || tournament.gameFormat } });
      cache.expect(tournament.id, "matches", changed.id, changed.expected);
      setForm(emptyForm(round)); resetValidation();
      setSuccess({ target, text: operation === "delete" ? "Match deletion acknowledged." : "Match saved successfully." });
    } catch (err) { setError({ target, text: operationErrorMessage(err, "save the match") }); }
    finally { operationLock.current = false; setBusy(false); }

    });
  }

  function startEdit(match) {
    const next = getTournamentMatchRound(match);
    setForm({ round: next, label: getMatchDisplayLabel(match), teamAId: match.teamAId, teamBId: match.teamBId, editingId: match.id, gameFormat: match.gameFormat });
    resetValidation(); setOpenRound(next); setError(""); setSuccess("");
  }

  // Empty required fields are invalid internally, but only shown after interaction
  // or attempted submission. A reserved selection is a real cache conflict.
  const labelConflict = !final && label && duplicate ? "This match number is already used." : "";
  const labelError = !final && (labelConflict && validation.dirty.label ? labelConflict : visibleFieldError(validation, "label", labelConflict || (!allSlotsCreated && !label ? "Select a match number." : "")));
  const unavailableReason = id => !automaticFinal && unavailable(id) ? selectionRestriction(id) : "";
  const teamReason = (field, id, missing) => {
    const conflict = unavailableReason(id);
    if (conflict && validation.dirty[field]) return conflict;
    return !automaticFinal && visibleFieldError(validation, field, conflict || (!availabilityIssue && !allSlotsCreated ? missing : ""));
  };
  const teamErrors = {
    teamAId: teamReason("teamAId", teamAId, !teamAId ? "Select Team A." : ""),
    teamBId: teamReason("teamBId", teamBId, teamBId && teamAId === teamBId ? "Select two distinct teams." : !teamBId ? "Select Team B." : ""),
  };
  const roundInfo = ready ? [
    allSlotsCreated && (final ? "A Final already exists in this tournament." : "All match slots in this round have already been created."),
    !priorReady && "Complete every earlier round slot (including recorded byes) before configuring this round.",
    automaticFinal && !slots.ready && !allSlotsCreated && "Confirm both Semi Final winners before creating the Final.",
  ].filter(Boolean) : [];
  const inlineBlocks = [...new Set([
    labelConflict && !labelError && labelConflict,
    unavailableReason(teamAId) && !teamErrors.teamAId && unavailableReason(teamAId),
    unavailableReason(teamBId) && !teamErrors.teamBId && unavailableReason(teamBId),
    !availableRounds.includes(round) && "Select a supported round.",
    priorWinners && [teamAId, teamBId].some(id => id && !priorWinners.includes(id) && !unavailable(id)) && "Select confirmed winners from the previous round.",
  ].filter(Boolean))];
  const name = id => teams.find(t => t.id === id)?.teamName || "Unassigned";
  const teamSelect = (value, field, title) => {
    const opposite = field === "teamAId" ? teamBId : teamAId;
    const options = teamOptions.filter(t => t.id !== opposite && (!automaticFinal || t.id === value));
    // A realtime participant change may invalidate a draft selection. Never
    // inject the stale ID as a selectable fallback; show the reason and require
    // a new selection. Transaction validation still reads fresh server data.
    const selected = options.some(t => t.id === value) ? value : "";
    const reason = teamErrors[field];
    const describedBy = [reason && "match-error-" + field, availabilityIssue && "match-team-availability"].filter(Boolean).join(" ");
    return <label className="management-field">{title}<select
      {...fieldAttributes("match-error-" + field, Boolean(reason))}
      aria-describedby={describedBy || undefined} aria-label={title}
      value={selected} disabled={busy || automaticFinal || !ready || !options.length} onBlur={() => touch(field)} onChange={e => update({ [field]: e.target.value })}>
      <option value="">{title}</option>
      {options.map(t => <option key={t.id} value={t.id}>{t.teamName}</option>)}
    </select>{reason && <Message id={"match-error-" + field} className="ui-message-field">{reason}</Message>}</label>;
  };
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
        <button type="button" className="match-refresh" disabled={refreshing || busy} onClick={() => { setError(""); setSuccess(""); cache.refresh(tournament.id); }}><UiIcon name="refresh" />{refreshing ? "Refreshing…" : "Refresh Tournament Data"}</button>
      </div>
      {configurationIssue && <div className="round-info" role="alert">{configurationIssue} Match changes are disabled until configuration is resolved.</div>}

      {conflict && <div className="round-info" role="alert">{conflict}</div>}
      {!ready && <Message severity={waitingDataSeverity(Object.values(data), tournament._serverVerified)}>{Object.values(data).find(item => item.error)?.error || "Waiting for verified tournament data..."}</Message>}
      <label className="management-field">Round<select aria-label="Round" value={round} disabled={busy || Boolean(editingId)} onChange={e => changeRound(e.target.value)}>
        {availableRounds.map(r => <option key={r} value={r}>{roundName(r)}</option>)}
      </select></label>
      {final ? <div className="round-info">Match: Final (one per tournament)</div> : <label className="management-field">Match number<select {...fieldAttributes("match-label-error", Boolean(labelError))} aria-label="Match number" value={label} disabled={busy || Boolean(editingId)} onBlur={() => touch("label")} onChange={e => update({ label: e.target.value })}>
        <option value="">Select Match</option>
        {getMatchLabels(round).map(item => <option key={item} value={item} disabled={usedLabels.some(m => getTournamentMatchSequence(m) === getTournamentMatchSequence({ label: item }))}>{item}</option>)}
        {editingId && !getMatchLabels(round).includes(label) && <option value={label}>{label}</option>}
      </select>{labelError && <Message id="match-label-error" className="ui-message-field">{labelError}</Message>}</label>}
      {roundInfo.length > 0 && !conflict && <Message id="match-round-information" severity="info"><ul>{roundInfo.map(reason => <li key={reason}>{reason}</li>)}</ul></Message>}
      {!final && winnerEntries.some(entry => !entry.team) && <div className="round-info" role="alert">A previous-round winner could not be resolved to a unique team.</div>}
      {teamSelect(teamAId, "teamAId", automaticFinal ? "SF1 winner" : "Select Team A")}
      {teamSelect(teamBId, "teamBId", automaticFinal ? "SF2 winner" : "Select Team B")}
      {availabilityIssue && <Message id="match-team-availability" severity="info">{availabilityIssue}</Message>}
      <div className="form-buttons">
        <button className="save-btn" aria-describedby={[availabilityIssue && "match-team-availability", roundInfo.length && !conflict && "match-round-information", inlineBlocks.length && "match-action-restrictions"].filter(Boolean).join(" ") || undefined} disabled={!canSave} onClick={() => mutate(editingId ? "update" : "create", editingId)}>{busy ? "Saving..." : editingId ? "Update Match" : "Add Match"}</button>
        {editingId && <button className="cancel-btn" disabled={busy} onClick={() => changeRound(round)}>Cancel</button>}
      </div>
      {inlineBlocks.length > 0 && <Message id="match-action-restrictions"><ul>{inlineBlocks.map(reason => <li key={reason}>{reason === "Complete the previous round before creating this match." ? "Complete every earlier round slot (including recorded byes) before configuring this round." : reason}</li>)}</ul></Message>}
      {error?.target === "form" && <Message>{error.text}</Message>}{success?.target === "form" && <Message severity="success">{success.text}</Message>}
    </div>
    <div className="match-list">
      <h2>Created Matches</h2>
      {success?.target && success.target !== "form" && !matches.some(m => m.id === success.target) && <Message severity="success">{success.text}</Message>}
      {availableRounds.map(r => {
        const roundMatches = sortTournamentMatches(matches.filter(m => getTournamentMatchRound(m) === r));
        return <RoundDisclosure key={r} id={`created-round-${r}`} title={roundName(r)} count={roundMatches.length} expanded={openRound === r} onToggle={() => setOpenRound(openRound === r ? null : r)}>
            {roundMatches.map(m => {
              const completed = isMatchCompleted(m, results);
              const resolvedFinal = r === "F" && !completed && !conflict && firstRound !== "F";
              return <div key={m.id} className="match-card">
                <div className="match-label">{getMatchDisplayLabel(m)}{r === "F" && conflict ? ` (${m.label} / ${m.id})` : ""}</div>
                <div className="match-teams">{teamDetails(resolvedFinal ? slots.teamA?.id : m.teamAId)} <span className="match-versus">vs</span> {teamDetails(resolvedFinal ? slots.teamB?.id : m.teamBId)}</div>
                {completed && <Message>Completed match: its historical record is protected.</Message>}
                <div className="team-actions">
                  <button className="edit-btn" disabled={Boolean(configurationIssue) || !ready || busy || completed || (r === "F" && Boolean(conflict))} onClick={() => startEdit(m)}>Edit</button>
                  {canDelete && <button className="delete-btn" disabled={Boolean(configurationIssue) || !ready || busy || completed} onClick={() => { if (window.confirm("Delete this match?")) mutate("delete", m.id); }}>Delete</button>}
                </div>
                {error?.target === m.id && <Message>{error.text}</Message>}{success?.target === m.id && <Message severity="success">{success.text}</Message>}
                {!completed && (configurationIssue || !ready) && <Message severity={configurationIssue ? "error" : waitingDataSeverity(Object.values(data), tournament._serverVerified)}>{configurationIssue || "Refresh tournament data and wait for server confirmation."}</Message>}
              </div>;
            })}
        </RoundDisclosure>;
      })}
    </div>
  </div>;
}
