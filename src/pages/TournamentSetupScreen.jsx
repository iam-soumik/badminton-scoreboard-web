import { useEffect, useState } from "react";
import { tournamentDoc, updateTournament, useActiveTournament } from "../utils/tournament";
import { getDoc } from "firebase/firestore";

export default function TournamentSetupScreen() {
  const active = useActiveTournament();
  const [form, setForm] = useState({ name: "", edition: "", venue: "", date: "", teamCount: 8, gameFormat: 15 });
  const [message, setMessage] = useState("");
  useEffect(() => { if (!active?.id) return; getDoc(tournamentDoc(active.id)).then((snap) => snap.exists() && setForm((current) => ({ ...current, ...snap.data() }))); }, [active?.id]);
  const firstRound = Number(form.teamCount) >= 16 ? "PREQF" : Number(form.teamCount) >= 8 ? "QF" : Number(form.teamCount) >= 4 ? "SF" : "F";
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  async function save(event) { event.preventDefault(); await updateTournament(active.id, { ...form, firstRound }); setMessage("Tournament configuration saved"); }
  if (active === undefined) return <div>Loading active tournament...</div>;
  if (!active) return <div className="round-info">Create and activate a tournament first.</div>;
  return <div className="tournament-screen"><div className="tournament-card"><h2>Tournament Setup</h2>{message && <div className="round-info">{message}</div>}<form onSubmit={save}>
    <input placeholder="Tournament Name" value={form.name || ""} onChange={(e) => change("name", e.target.value)} /><input placeholder="Edition" value={form.edition || ""} onChange={(e) => change("edition", e.target.value)} /><input placeholder="Venue" value={form.venue || ""} onChange={(e) => change("venue", e.target.value)} /><input type="date" value={form.date || ""} onChange={(e) => change("date", e.target.value)} />
    <label>Number of Teams</label><select value={form.teamCount} onChange={(e) => change("teamCount", Number(e.target.value))}>{[4, 8, 16, 32].map((n) => <option key={n} value={n}>{n} Teams</option>)}</select><label>Game Format</label><select value={form.gameFormat} onChange={(e) => change("gameFormat", Number(e.target.value))}><option value={15}>15-point game</option><option value={21}>21-point game</option></select><div className="round-info">First Round: <b>{firstRound}</b></div><button type="submit">Save Tournament</button>
  </form></div></div>;
}
