import { protectUpdateOperation } from "../utils/useUpdateGate";
import { useEffect, useState } from "react";
import { createTournament, useActiveTournament, listTournaments, setActiveTournament, updateTournament } from "../utils/tournament";

import { listRecoveryRecords, unresolved } from "../utils/durableRecovery";
const initial = { name: "", edition: "", venue: "", date: "", teamCount: 8, gameFormat: 15 };

export default function TournamentManagementScreen({ device, recoveryScope, tabGranted }) {
  const [tournaments, setTournaments] = useState([]);
  const activeId = useActiveTournament()?.id || null;
  const [form, setForm] = useState(initial);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = async () => {
    const items = await listTournaments();
    setTournaments(items.sort((a, b) => String(a.name).localeCompare(String(b.name))));
  };
  useEffect(() => { refresh().catch((error) => setMessage(error.message)); }, []);

  const firstRound = (count) => Number(count) >= 16 ? "PREQF" : Number(count) >= 8 ? "QF" : Number(count) >= 4 ? "SF" : "F";
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const edit = (t) => { setEditingId(t.id); setForm({ ...initial, ...t }); setMessage(""); };
  const reset = () => { setEditingId(null); setForm(initial); };

  async function save(event) {
    return protectUpdateOperation("tournament configuration", async () => {
    event.preventDefault();
    if (!form.name.trim()) return setMessage("Tournament name is required");
    setBusy(true); setMessage("");
    try {
      const payload = { ...form, firstRound: firstRound(form.teamCount) };
      if (editingId) await updateTournament(editingId, payload);
      else await createTournament(payload);
      reset(); await refresh(); setMessage("Tournament saved");
    } catch (error) { setMessage(error.message || "Unable to save tournament"); }
    finally { setBusy(false); }

    });
  }

  async function makeActive(id) {
    return protectUpdateOperation("tournament switching", async () => {
    if (device?.role !== "admin") {
      setMessage("Tournament switching requires an authorized Admin device.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      if (!tabGranted) throw new Error("Tournament switching is unavailable in this tab.");
      if ((await listRecoveryRecords(recoveryScope)).some(unresolved)) throw new Error("Unresolved local recovery data exists. Resolve it on the scoreboard before switching tournaments.");
      await setActiveTournament(id, { canSwitch: true });
      setMessage("Active tournament updated");
    } catch (error) {
      setMessage(error.message || "Unable to switch tournament");
    }
    finally { setBusy(false); }

    });
  }

  return <div className="tournament-screen">
    <div className="tournament-card">
      <h2>Tournament Management</h2>
      {message && <div className="round-info" role="status">{message}</div>}
      <form onSubmit={save}>
        <label>Tournament name<input placeholder="e.g. Nasibpur Brahminpara Open" value={form.name} onChange={(e) => change("name", e.target.value)} /></label>
        <label>Edition<input placeholder="e.g. 15" value={form.edition} onChange={(e) => change("edition", e.target.value)} /></label>
        <label>Venue<input placeholder="Venue name" value={form.venue} onChange={(e) => change("venue", e.target.value)} /></label>
        <label>Date<input type="date" value={form.date} onChange={(e) => change("date", e.target.value)} /></label>
        <label>Number of teams<select value={form.teamCount} onChange={(e) => change("teamCount", Number(e.target.value))}>
          {[4, 8, 16, 32].map((n) => <option key={n} value={n}>{n} Teams</option>)}
        </select></label>
        <label>Game format<select value={form.gameFormat} onChange={(e) => change("gameFormat", Number(e.target.value))}>
          <option value={15}>15-point game</option><option value={21}>21-point game</option>
        </select></label>        <div className="form-buttons"><button type="submit" disabled={busy}>{editingId ? "Update Tournament" : "Create Tournament"}</button>{editingId && <button type="button" onClick={reset}>Cancel</button>}</div>
      </form>
    </div>
    <div className="tournament-card">
      <h2>Created Tournaments</h2>
      {tournaments.length === 0 && <p>No tournaments created yet.</p>}
      {tournaments.map((t) => <div className="team-card" key={t.id}>
        <div className="team-name-registration">{t.name} {activeId === t.id && <strong>(ACTIVE)</strong>}</div>
        <div className="tournament-meta">{t.edition || ""} {t.venue ? `• ${t.venue}` : ""} {t.date ? `• ${t.date}` : ""}</div>
        <div className="team-actions"><button className="edit-btn" onClick={() => edit(t)}>Edit</button>{activeId !== t.id && <button onClick={() => makeActive(t.id)} disabled={busy || device?.role !== "admin"}>Make Active</button>}</div>
      </div>)}
    </div>
  </div>;
}
