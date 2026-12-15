import { protectUpdateOperation } from "../utils/useUpdateGate";
import { useState } from "react";

import { addDoc, serverTimestamp, deleteDoc, updateDoc } from "firebase/firestore";
import { tournamentCollection, tournamentSubDoc, useActiveTournament } from "../utils/tournament";
import { useTournamentData } from "../utils/useTournamentData";
import { TEAM_DATA, tournamentDataReady } from "../utils/tournamentDataCache";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function TeamRegistrationScreen({ navigate }) {
  const tournament = useActiveTournament();
  if (tournament === undefined) return <div>Loading active tournament...</div>;
  if (!tournament?.id || !(Number(tournament.teamCount) > 0)) return <div className="round-info">Create and activate a valid tournament before registering teams. <button onClick={() => navigate?.("tournaments")}>Tournament Management</button></div>;
  return <TournamentTeams key={tournament.id} tournament={tournament} />;
}

function TournamentTeams({ tournament }) {

  const [teamName, setTeamName] = useState("");
  const [player1, setPlayer1] = useState("");
  const [player2, setPlayer2] = useState("");
  const [ageGroup, setAgeGroup] = useState("Open");
  const [address, setAddress] = useState("");

  const { cache, data } = useTournamentData(tournament.id, TEAM_DATA);
  const teams = data.teams.records;
  const ready = tournament._serverVerified && tournamentDataReady(data, TEAM_DATA);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editingId,setEditingId] = useState(null);


  function clearForm() {
    setTeamName(""); setPlayer1(""); setPlayer2(""); setAgeGroup("Open"); setAddress(""); setEditingId(null);
  }

  function editTeam(t){
    setTeamName(t.teamName);
    setPlayer1(t.players?.[0] || "");
    setPlayer2(t.players?.[1] || "");
    setAgeGroup(t.ageGroup || "Open");
    setAddress(t.address || "");

    setEditingId(t.id);
  }

  function cancelEdit(){
    clearForm();
  }
  async function saveTeam() {
    return protectUpdateOperation("team registration", async () => {

    if (!ready || busy || !tournamentDataReady(cache.read(tournament.id), TEAM_DATA)) return;

    if (!player1 || !player2) {
        alert("Player names required");
        return;
    }

    const p1 = player1.trim().toUpperCase();
    const p2 = player2.trim().toUpperCase();

    // check duplicate
    const duplicate = cache.read(tournament.id).teams.records.find(t => {

        // ignore the same team when editing
        if (editingId && t.id === editingId) return false;

        const tp1 = t.players?.[0]?.toUpperCase();
        const tp2 = t.players?.[1]?.toUpperCase();

        return (
            (tp1 === p1 && tp2 === p2) ||
            (tp1 === p2 && tp2 === p1)
        );

    });

    if (duplicate) {
        alert("This team already exists.");
        return;
    }

    let finalTeamName = teamName?.trim();

    if (!finalTeamName) {
        finalTeamName = `Team ${player1.trim()} & ${player2.trim()}`;
    }

    const payload = { teamName: finalTeamName, players: [player1, player2], ageGroup, address };
    setBusy(true); setError("");
    try {
      const id = editingId;
      if (id) {
        await updateDoc(tournamentSubDoc(tournament.id, "teams", id), payload);
        cache.expect(tournament.id, "teams", id, payload);
      } else {
        const ref = await addDoc(tournamentCollection(tournament.id, "teams"), { ...payload, createdAt: serverTimestamp() });
        cache.expect(tournament.id, "teams", ref.id, payload);
      }
      clearForm();
    } catch (err) { setError(err.message || "Unable to save team."); }
    finally { setBusy(false); }

    });
  }

  async function deleteTeam(id) {
    return protectUpdateOperation("team deletion", async () => {
    if (!ready || busy || !tournamentDataReady(cache.read(tournament.id), TEAM_DATA)) return;
    if (!window.confirm("Delete this team?")) return;
    setBusy(true); setError("");
    try {
      await deleteDoc(tournamentSubDoc(tournament.id, "teams", id));
      cache.expect(tournament.id, "teams", id, null);
      if (editingId === id) clearForm();
    } catch (err) { setError(err.message || "Unable to delete team."); }
    finally { setBusy(false); }

    });
  }

  return (
    <div className="team-screen">
        <ActiveTournamentBanner />
        <h1 className="team-title">TEAM REGISTRATION</h1>
        {!ready && <div className="round-info" role="status">{data.teams.error || "Waiting for verified team data..."}</div>}
        {error && <div role="alert">{error}</div>}
        <button className="utility-btn" onClick={() => cache.refresh(tournament.id, TEAM_DATA)}>Refresh Teams</button>
        <div className="team-layout">
            {/* LEFT SIDE FORM */}
            <div className="team-form-panel">
                <h2>Add Team</h2>
                <div className="team-form">
                    <input
                        placeholder="Team Name (optional)"
                        value={teamName}
                        onChange={(e)=>setTeamName(e.target.value)}
                    />
                    <input
                        placeholder="Player 1"
                        value={player1}
                        onChange={(e)=>setPlayer1(e.target.value)}
                    />
                    <input
                        placeholder="Player 2"
                        value={player2}
                        onChange={(e)=>setPlayer2(e.target.value)}
                    />
                    <select
                        value={ageGroup}
                        onChange={(e)=>setAgeGroup(e.target.value)}
                    >
                        <option>Open</option>
                        <option>Under 18</option>
                        <option>Under 21</option>
                        <option>35+</option>
                    </select>
                    <input
                        placeholder="Address"
                        value={address}
                        onChange={(e)=>setAddress(e.target.value)}
                    />
                    <div className="form-buttons">
                        <button className="save-btn" disabled={!ready || busy} onClick={saveTeam}>
                            {editingId ? "Update Team" : "Save Team"}
                        </button>
                        {editingId && (
                            <button className="cancel-btn" onClick={cancelEdit}>
                            Cancel
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* RIGHT SIDE TEAM LIST */}
            <div className="team-list-panel">
                <h2>Registered Teams — {tournament.name}</h2>
                <div className="team-count">{teams.length} / {Number(tournament.teamCount) || 0} teams</div>
                <div className="team-list">
                    {teams.length === 0 && <div className="round-info">No teams are registered for this tournament yet.</div>}
                    {teams.map(t => (
                        <div key={t.id} className="team-card">
                            <div className="team-name-registration">
                                {t.teamName.toUpperCase()}
                            </div>
                            <div className="players">
                                {t.players?.join(" / ").toUpperCase()}
                            </div>
                            <div className="team-actions">
                                <button className="edit-btn" disabled={!ready || busy} onClick={()=>editTeam(t)} > Edit </button>
                                <button className="delete-btn" disabled={!ready || busy} onClick={()=>deleteTeam(t.id)} > Delete </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    </div>
  )
}

