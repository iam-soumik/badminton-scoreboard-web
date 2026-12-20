import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { db } from "../firebase/firebase";
import { useActiveTournament, useActiveTournamentError } from "../utils/tournament";
import { useTournamentData } from "../utils/useTournamentData";
import { TEAM_DATA, tournamentDataReady } from "../utils/tournamentDataCache";
import { canOpenScreen } from "../utils/rolePolicy.js";
import { AGE_GROUPS, operationErrorMessage, prepareTeamRegistration, registrationTournamentBlock } from "../utils/teamRegistration.js";
import { saveRegisteredTeam } from "../firebase/teamRegistration.js";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import GuideHelp from "../components/GuideHelp.js";

const initial = { teamName: "", player1: "", player2: "", ageGroup: "Open", address: "" };

export default function TeamRegistrationScreen({ navigate, permissions }) {
  const tournament = useActiveTournament(), tournamentError = useActiveTournamentError();
  if (!permissions || !canOpenScreen("teams", permissions)) return <div role="alert">Player registration requires an approved Admin or Referee account.</div>;
  if (tournamentError) return <div role="alert">Unable to verify the active tournament. Check your connection and reopen Player & Team Registration.</div>;
  if (tournament === undefined) return <div role="status">Loading active tournament...</div>;
  if (!tournament?.id) return <div className="round-info" role="status">An Admin must activate a valid tournament before registering players. {permissions.admin && <button onClick={() => navigate?.("tournaments")}>Tournament Management</button>}</div>;
  return <TournamentTeams key={tournament.id} tournament={tournament} canManage={permissions.admin} />;
}

function TournamentTeams({ tournament, canManage }) {
  const [form, setForm] = useState(initial);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const lock = useRef(false);
  useNavigationRisk("draft", () => (editingId || Object.keys(initial).some(key => form[key] !== initial[key])) ? "Unsaved form changes may be lost if you leave." : "");
  const { cache, data } = useTournamentData(tournament.id, TEAM_DATA);
  const teams = data.teams.records;
  const configBlock = registrationTournamentBlock(tournament);
  const ready = tournament._serverVerified && tournamentDataReady(data, TEAM_DATA) && !configBlock;
  const atCapacity = teams.length >= Number(tournament.teamCount);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const clear = () => { setForm(initial); setEditingId(null); };
  const notify = (text, error = false) => setMessage({ text, error });

  function editTeam(team) {
    if (!canManage || lock.current || !ready) return;
    setEditingId(team.id);
    setForm({ teamName: team.teamName || "", player1: team.players?.[0] || "", player2: team.players?.[1] || "", ageGroup: team.ageGroup || "Open", address: team.address || "" });
    setMessage(null);
  }
  async function perform(action, teamId) {
    if (lock.current) return;
    if (action !== "create" && !canManage) return notify("Only an Admin can edit or delete existing teams.", true);
    if (!ready || !tournamentDataReady(cache.read(tournament.id), TEAM_DATA)) return notify(configBlock || "Wait for server-confirmed team and tournament data; select Refresh Teams to retry.", true);
    if (typeof navigator !== "undefined" && !navigator.onLine) return notify("Registration requires a connection. Reconnect and refresh before retrying.", true);
    try {
      if (action !== "delete") prepareTeamRegistration(form, cache.read(tournament.id).teams.records, tournament, teamId);
    } catch (error) { return notify(error.message, true); }
    if (action === "delete" && !window.confirm("Delete this team?")) return;
    lock.current = true; setBusy(true); setMessage(null);
    try {
      const result = await protectUpdateOperation("player registration", () => saveRegisteredTeam(db, tournament.id, { action, teamId, input: form }));
      cache.expect(tournament.id, "teams", result.id, result.expected);
      if (action !== "delete" || editingId === teamId) clear();
      notify(result.unchanged ? "No changes were necessary." : action === "create" ? "Players registered successfully. The team is available in Create Match after confirmation." : action === "update" ? "Team updated successfully." : "Team deleted successfully.");
    } catch (error) { notify(operationErrorMessage(error, "save the team registration"), true); }
    finally { lock.current = false; setBusy(false); }
  }
  return <div className="team-screen">
    <ActiveTournamentBanner />
    <h1 className="team-title">PLAYER & TEAM REGISTRATION</h1>
    <GuideHelp sectionId="teams" />
    {canManage && <GuideHelp sectionId="team-management" />}
    {!ready && <div className="round-info" role="status">{configBlock || data.teams.error || "Waiting for verified tournament and team data. Use Refresh Teams to retry."}</div>}
    {atCapacity && !editingId && <div className="round-info" role="status">Tournament capacity reached ({tournament.teamCount} teams).</div>}
    {message && <div className="round-info" role={message.error ? "alert" : "status"}>{message.text}</div>}
    {busy && <p role="status">Saving registration. Waiting for server confirmation…</p>}
    <button className="utility-btn" disabled={busy} onClick={() => cache.refresh(tournament.id, TEAM_DATA)}>Refresh Teams</button>
    <div className="team-layout">
      <div className="team-form-panel">
        <h2>{editingId ? "Edit Team" : "Add Team"}</h2>
        <form className="team-form" onSubmit={e => { e.preventDefault(); void perform(editingId ? "update" : "create", editingId); }}>
          <input aria-label="Team Name (optional)" placeholder="Team Name (optional)" value={form.teamName} onChange={e => change("teamName", e.target.value)} maxLength={250} disabled={busy} />
          <input aria-label="Player 1" placeholder="Player 1" value={form.player1} onChange={e => change("player1", e.target.value)} maxLength={100} disabled={busy} />
          <input aria-label="Player 2" placeholder="Player 2" value={form.player2} onChange={e => change("player2", e.target.value)} maxLength={100} disabled={busy} />
          <select aria-label="Age Group" value={form.ageGroup} onChange={e => change("ageGroup", e.target.value)} disabled={busy}>{AGE_GROUPS.map(group => <option key={group}>{group}</option>)}</select>
          <input aria-label="Address" placeholder="Address" value={form.address} onChange={e => change("address", e.target.value)} maxLength={250} disabled={busy} />
          <div className="form-buttons">
            <button type="submit" className="save-btn" disabled={!ready || busy || (!editingId && atCapacity)}>{editingId ? "Update Team" : "Save Team"}</button>
            {editingId && <button type="button" className="cancel-btn" disabled={busy} onClick={clear}>Cancel</button>}
          </div>
        </form>
      </div>
      <div className="team-list-panel">
        <h2>Registered Teams — {tournament.name}</h2>
        <div className="team-count">{teams.length} / {Number(tournament.teamCount) || 0} teams</div>
        <div className="team-list">
          {!teams.length && <div className="round-info">No teams are registered for this tournament yet.</div>}
          {teams.map(team => <div key={team.id} className="team-card">
            <div className="team-name-registration">{String(team.teamName || "").toUpperCase()}</div>
            <div className="players">{team.players?.join(" / ").toUpperCase()}</div>
            {canManage && <div className="team-actions">
              <button className="edit-btn" disabled={!ready || busy} onClick={() => editTeam(team)}>Edit</button>
              <button className="delete-btn" disabled={!ready || busy} onClick={() => perform("delete", team.id)}>Delete</button>
            </div>}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}
