import Message, { feedback, fieldAttributes, focusField, pristineValidation, validationEvent, visibleFieldError, waitingDataSeverity } from "../components/Message.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { db } from "../firebase/firebase";
import { useActiveTournament, useActiveTournamentError } from "../utils/tournament";
import { useTournamentData } from "../utils/useTournamentData";
import { TEAM_DATA, tournamentDataReady } from "../utils/tournamentDataCache";
import { canOpenScreen } from "../utils/rolePolicy.js";
import { AGE_GROUPS, operationErrorMessage, prepareTeamRegistration, registrationTournamentBlock, teamRegistrationFieldIssues } from "../utils/teamRegistration.js";
import { saveRegisteredTeam } from "../firebase/teamRegistration.js";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import GuideHelp from "../components/GuideHelp.js";

const initial = { teamName: "", player1: "", player2: "", ageGroup: "Open", address: "" };

export default function TeamRegistrationScreen({ navigate, permissions }) {
  const tournament = useActiveTournament(), tournamentError = useActiveTournamentError();
  if (!permissions || !canOpenScreen("teams", permissions)) return <div role="alert">Player registration requires an approved Admin or Referee account.</div>;
  if (tournamentError) return <div role="alert">Unable to verify the active tournament. Check your connection and reopen Player & Team Registration.</div>;
  if (tournament === undefined) return <div role="status">Loading active tournament...</div>;
  if (!tournament?.id) return <div className="round-info ui-message--info" role="status">An Admin must activate a valid tournament before registering players. {permissions.admin && <button onClick={() => navigate?.("tournaments")}>Tournament Management</button>}</div>;
  return <TournamentTeams key={tournament.id} tournament={tournament} canManage={permissions.admin} />;
}

function TournamentTeams({ tournament, canManage }) {
  const [form, setForm] = useState(initial);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [validation, setValidation] = useState(pristineValidation);
  const touch = key => setValidation(current => validationEvent(current, "blur", key));
  const lock = useRef(false);
  useNavigationRisk("draft", () => (editingId || Object.keys(initial).some(key => form[key] !== initial[key])) ? "Unsaved form changes may be lost if you leave." : "");
  const { cache, data } = useTournamentData(tournament.id, TEAM_DATA);
  const teams = data.teams.records;
  const configBlock = registrationTournamentBlock(tournament);
  const ready = tournament._serverVerified && tournamentDataReady(data, TEAM_DATA) && !configBlock;
  const atCapacity = teams.length >= Number(tournament.teamCount);
  const issues = teamRegistrationFieldIssues(form, teams, editingId);
  const validationField = (text, input) => teamRegistrationFieldIssues(input, teams, editingId).find(issue => issue.text === text)?.field || null;
  const change = (key, value) => {
    setForm(current => ({ ...current, [key]: value }));
    setValidation(current => validationEvent(current, "change", key));
    setMessage(current => current?.target === "form" ? null : current);
  };
  const reason = key => visibleFieldError(validation, key, issues.find(issue => issue.field === key)?.text || "") || (message?.field === key ? message.text : "");
  const field = key => fieldAttributes("team-error-" + key, Boolean(reason(key)));
  const fieldMessage = key => reason(key) && <Message id={"team-error-" + key} className="ui-message-field">{reason(key)}</Message>;
  const clear = () => { setForm(initial); setEditingId(null); setValidation(pristineValidation()); setMessage(current => current?.target === "form" ? null : current); };
  const notify = (text, error = false, target = "form", field = null) => setMessage(feedback(text, error ? "error" : "success", target, field));

  function editTeam(team) {
    if (!canManage || lock.current || !ready) return;
    setEditingId(team.id);
    setValidation(pristineValidation());
    setForm({ teamName: team.teamName || "", player1: team.players?.[0] || "", player2: team.players?.[1] || "", ageGroup: team.ageGroup || "Open", address: team.address || "" });
    setMessage(null);
  }
  async function perform(action, teamId, submittedForm) {
    if (lock.current) return;
    const target = action === "delete" ? teamId : "form";
    if (action !== "delete") setValidation(current => validationEvent(current, "submit"));
    setMessage(null);
    if (action !== "create" && !canManage) return notify("Only an Admin can edit or delete existing teams.", true, target);
    if (!ready || !tournamentDataReady(cache.read(tournament.id), TEAM_DATA)) return notify(configBlock || "Wait for server-confirmed team and tournament data; select Refresh Teams to retry.", true, target);
    if (typeof navigator !== "undefined" && !navigator.onLine) return notify("Registration requires a connection. Reconnect and refresh before retrying.", true, target);
    try {
      if (action !== "delete") prepareTeamRegistration(form, cache.read(tournament.id).teams.records, tournament, teamId);
    } catch (error) { const name = validationField(error.message, form); if (name) focusField(submittedForm, name); return notify(error.message, true, target, name); }
    if (action === "delete" && !window.confirm("Delete this team?")) return;
    lock.current = true; setBusy(true); setMessage(null);
    try {
      const result = await protectUpdateOperation("player registration", () => saveRegisteredTeam(db, tournament.id, { action, teamId, input: form }));
      cache.expect(tournament.id, "teams", result.id, result.expected);
      if (action !== "delete" || editingId === teamId) clear();
      notify(result.unchanged ? "No changes were necessary." : action === "create" ? "Players registered successfully. The team is available in Create Match after confirmation." : action === "update" ? "Team updated successfully." : "Team deleted successfully.", false, target);
    } catch (error) { notify(operationErrorMessage(error, "save the team registration"), true, target); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="team-screen">
    <ActiveTournamentBanner />
    <h1 className="team-title">PLAYER & TEAM REGISTRATION</h1>
    <GuideHelp sectionId="teams" />
    {canManage && <GuideHelp sectionId="team-management" />}
    {!ready && <Message id="team-verification-restriction" severity={configBlock ? "error" : waitingDataSeverity([data.teams], tournament._serverVerified)}>{configBlock || data.teams.error || "Waiting for verified tournament and team data. Use Refresh Teams to retry."}</Message>}
    {busy && <p role="status">Saving registration. Waiting for server confirmation…</p>}
    <button className="utility-btn" disabled={busy} onClick={() => { setMessage(null); cache.refresh(tournament.id, TEAM_DATA); }}>Refresh Teams</button>
    <div className="team-layout">
      <div className="team-form-panel">
        <h2>{editingId ? "Edit Team" : "Add Team"}</h2>
        <form className="team-form" onSubmit={e => { e.preventDefault(); void perform(editingId ? "update" : "create", editingId, e.currentTarget); }}>
          <div className="ui-field"><input aria-label="Team Name (optional)" placeholder="Team Name (optional)" name="teamName" {...field("teamName")} onBlur={() => touch("teamName")} value={form.teamName} onChange={e => change("teamName", e.target.value)} maxLength={250} disabled={busy} />{fieldMessage("teamName")}</div>
          <div className="ui-field"><input aria-label="Player 1" placeholder="Player 1" name="player1" {...field("player1")} onBlur={() => touch("player1")} value={form.player1} onChange={e => change("player1", e.target.value)} maxLength={100} disabled={busy} />{fieldMessage("player1")}</div>
          <div className="ui-field"><input aria-label="Player 2" placeholder="Player 2" name="player2" {...field("player2")} onBlur={() => touch("player2")} value={form.player2} onChange={e => change("player2", e.target.value)} maxLength={100} disabled={busy} />{fieldMessage("player2")}</div>
          <div className="ui-field"><select aria-label="Age Group" name="ageGroup" {...field("ageGroup")} onBlur={() => touch("ageGroup")} value={form.ageGroup} onChange={e => change("ageGroup", e.target.value)} disabled={busy}>{AGE_GROUPS.map(group => <option key={group}>{group}</option>)}</select>{fieldMessage("ageGroup")}</div>
          <div className="ui-field"><input aria-label="Address" placeholder="Address" name="address" {...field("address")} onBlur={() => touch("address")} value={form.address} onChange={e => change("address", e.target.value)} maxLength={250} disabled={busy} />{fieldMessage("address")}</div>
          <div className="form-buttons">
            <button type="submit" className="save-btn" aria-describedby={!ready ? "team-verification-restriction" : atCapacity && !editingId ? "team-capacity-restriction" : undefined} disabled={!ready || busy || (!editingId && atCapacity)}>{editingId ? "Update Team" : "Save Team"}</button>
            {editingId && <button type="button" className="cancel-btn" disabled={busy} onClick={clear}>Cancel</button>}
          </div>
          {atCapacity && !editingId && <Message id="team-capacity-restriction" severity="info">Tournament capacity reached ({tournament.teamCount} teams).</Message>}
          {message?.target === "form" && !message.field && <Message severity={message.severity}>{message.text}</Message>}
        </form>
      </div>
      <div className="team-list-panel">
        <h2>Registered Teams — {tournament.name}</h2>
        {message?.severity === "success" && message.target !== "form" && !teams.some(t => t.id === message.target) && <Message severity="success">{message.text}</Message>}
        <div className="team-count">{teams.length} / {Number(tournament.teamCount) || 0} teams</div>
        <div className="team-list">
          {!teams.length && <div className="round-info">No teams are registered for this tournament yet.</div>}
          {teams.map(team => <div key={team.id} className="team-card">
            <div className="team-name-registration">{String(team.teamName || "").toUpperCase()}</div>
            <div className="players">{team.players?.join(" / ").toUpperCase()}</div>
            {canManage && <div className="team-actions">
              <button className="edit-btn" aria-describedby={!ready ? "team-verification-restriction" : undefined} disabled={!ready || busy} onClick={() => editTeam(team)}>Edit</button>
              <button className="delete-btn" aria-describedby={!ready ? "team-verification-restriction" : undefined} disabled={!ready || busy} onClick={() => perform("delete", team.id)}>Delete</button>
            </div>}
            {message?.target === team.id && <Message severity={message.severity}>{message.text}</Message>}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}
