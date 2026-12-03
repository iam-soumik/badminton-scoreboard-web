import { useState, useEffect, useRef } from "react";

import { addDoc, getDocs, serverTimestamp, deleteDoc, updateDoc } from "firebase/firestore";
import { tournamentCollection, tournamentSubDoc, useActiveTournament } from "../utils/tournament";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function TeamRegistrationScreen({ navigate }) {

  const [teamName, setTeamName] = useState("");
  const [player1, setPlayer1] = useState("");
  const [player2, setPlayer2] = useState("");
  const [ageGroup, setAgeGroup] = useState("Open");
  const [address, setAddress] = useState("");

  const [teams, setTeams] = useState([]);
  const [editingId,setEditingId] = useState(null);
  const tournament = useActiveTournament();
  const requestTournamentRef = useRef(null);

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

    if (!tournament?.id) return;

    if (!player1 || !player2) {
        alert("Player names required");
        return;
    }

    const p1 = player1.trim().toUpperCase();
    const p2 = player2.trim().toUpperCase();

    // check duplicate
    const duplicate = teams.find(t => {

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

    if(editingId){
        await updateDoc(tournamentSubDoc(tournament.id,"teams",editingId),{
            teamName: finalTeamName,
            players:[player1,player2],
            ageGroup,
            address
        });
        setEditingId(null);
    }else{
        await addDoc(tournamentCollection(tournament.id,"teams"),{
            teamName: finalTeamName,
            players:[player1,player2],
            ageGroup,
            address,
            createdAt: serverTimestamp()
        });
    }

    setTeamName("");
    setPlayer1("");
    setPlayer2("");
    setAddress("");

    loadTeams(tournament.id);
  }

  async function deleteTeam(id) {

    if (!tournament?.id) return;

    if(!window.confirm("Delete this team?")) return;

    await deleteDoc(tournamentSubDoc(tournament.id,"teams",id));

    loadTeams(tournament.id);
  }

  async function loadTeams(requestedTournamentId = tournament?.id) {

    if (!requestedTournamentId) return;
    const tournamentId = requestedTournamentId;
    requestTournamentRef.current = tournamentId;
    const snap = await getDocs(tournamentCollection(tournamentId,"teams"));
    if (requestTournamentRef.current !== tournamentId) return;

    const list = snap.docs.map(d => ({
      id:d.id,
      ...d.data()
    }));

    setTeams(list);
  }

  // The reset is intentional. A tournament switch must synchronously remove
  // the previous list and unsaved form values before the new query resolves.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(()=>{
    setTeams([]);
    clearForm();
    loadTeams();
  },[tournament?.id]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (tournament === undefined) return <div>Loading active tournament...</div>;
  const validTournament = Boolean(tournament?.id && Number(tournament.teamCount) > 0);
  if (!validTournament) return <div className="round-info">Create and activate a valid tournament before registering teams. <button onClick={() => navigate?.("tournaments")}>Tournament Management</button></div>;

  return (
    <div className="team-screen">
        <ActiveTournamentBanner />
        <h1 className="team-title">TEAM REGISTRATION</h1>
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
                        <button className="save-btn" onClick={saveTeam}>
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
                                <button className="edit-btn" onClick={()=>editTeam(t)} > Edit </button>
                                <button className="delete-btn" onClick={()=>deleteTeam(t.id)} > Delete </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    </div>
  )
}

