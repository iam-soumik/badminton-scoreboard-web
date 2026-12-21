import Message, { feedback, fieldAttributes, focusField, pristineValidation, validationEvent, visibleFieldError, nativeValidationReason } from "../components/Message.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useEffect, useRef, useState } from "react";
import { createTournament, useActiveTournament, listTournaments, setActiveTournament, updateTournament } from "../utils/tournament";

import { inspectRecoveryForUpdate, listRecoveryRecords, unresolved } from "../utils/durableRecovery";
import { getStartingRound, getStartingRoundIssue, SUPPORTED_TEAM_COUNTS } from "../utils/utility.js";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { sortTournaments } from "../utils/adminSorting.js";
const initial = { name: "", edition: "", venue: "", date: "", teamCount: 8, gameFormat: 15 };

export default function TournamentManagementScreen({ device, permissions, recoveryScope, tabGranted }) {
  const [tournaments, setTournaments] = useState([]);
  const activeId = useActiveTournament()?.id || null;
  const [form, setForm] = useState(initial);
  const [editingId, setEditingId] = useState(null);
  const [edits, setEdits] = useState({});
  const lock = useRef(false);
  const admin = permissions ? permissions.admin : device?.permissions ? device.permissions.includes("admin") : device?.role === "admin";
  const [repairStartingRound, setRepairStartingRound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [validation, setValidation] = useState(pristineValidation);
  const [dateIssue, setDateIssue] = useState("");
  const resetValidation = () => { setValidation(pristineValidation()); setDateIssue(""); };
  const dateError = visibleFieldError(validation, "date", dateIssue);
  const inspectDate = event => setDateIssue(nativeValidationReason(event.target));
  const invalid = event => { event.preventDefault(); setValidation(current => validationEvent(current, "submit")); inspectDate(event); if (event.currentTarget.querySelector(":invalid") === event.target) event.target.focus(); };
  useNavigationRisk("draft", () => (Object.keys(edits).length || repairStartingRound) ? "Unsaved form changes may be lost if you leave." : "");

  const refresh = async () => {
    const items = await listTournaments({serverOnly:true});
    setTournaments(items);
  };
  useEffect(() => { refresh().catch((error) => setMessage(feedback(error.message, "error", "list"))); }, []);

  const editingTournament = tournaments.find(t => t.id === editingId);
  const configurationIssue = getStartingRoundIssue(editingTournament);
  const nameError = visibleFieldError(validation, "name", (!editingId || Object.hasOwn(edits,"name")) && !form.name?.trim() ? "Tournament name is required" : "") || (message?.field === "name" ? message.text : "");
  const change = (key, value) => { setValidation(current => validationEvent(current, "change", key)); setForm(current => ({ ...current, [key]: value })); setEdits(current => ({ ...current, [key]: value })); setMessage(current => current?.target === "form" && (!current.field || (current.field === key && String(value).trim())) ? null : current); };
  const edit = (t) => { resetValidation(); setEditingId(t.id); setForm({ ...initial, ...t }); setEdits({}); setRepairStartingRound(false); setMessage(null); };
  const reset = () => { resetValidation(); setEditingId(null); setForm(initial); setEdits({}); setRepairStartingRound(false); setMessage(current => current?.target === "form" ? null : current); };

  async function save(event) {
    return protectUpdateOperation("tournament configuration", async () => {
    event.preventDefault();
    if (lock.current) return;
    setValidation(current => validationEvent(current, "submit"));
    if (!admin) return setMessage(feedback("Approved Admin authorization required.", "error", "form"));
    if ((!editingId || Object.hasOwn(edits,"name")) && !form.name?.trim()) { setMessage(feedback("Tournament name is required", "error", "form", "name")); focusField(event.currentTarget, "name"); return; }
    lock.current=true; setBusy(true); setMessage(null);
    try {
      const payload = editingId ? { ...edits } : { ...form, firstRound: getStartingRound(form.teamCount) };
      if (editingId) await updateTournament(editingId, payload, { repairStartingRound, assertLocalSafe: async () => {
        if (!tabGranted || !recoveryScope) throw new Error("Use the authorized tab before changing tournament configuration.");
        if ((await listRecoveryRecords(recoveryScope, { includePreviousDevices: true })).some(r => r.scope?.tournamentId === editingId && (unresolved(r) || r.inFlight))) throw new Error("Resolve local recovery for this tournament before changing its configuration.");
      } });
      else await createTournament(payload);
      reset(); await refresh(); setMessage(feedback("Tournament saved", "success", "form"));
    } catch (error) { setMessage(feedback(operationErrorMessage(error,"save tournament"), "error", "form")); }
    finally { lock.current=false; setBusy(false); }

    });
  }

  async function makeActive(id) {
    return protectUpdateOperation("tournament switching", async () => {
    if (lock.current) return;
    if (!admin) {
      setMessage(feedback("Tournament switching requires an authorized Admin device.", "error", id));
      return;
    }
    lock.current=true; setBusy(true); setMessage(null);
    try {
      if (!tabGranted) throw new Error("Tournament switching is unavailable in this tab.");
      if (!recoveryScope) throw new Error("Local recovery scope is not verified. Reopen the authorized tab.");
      await setActiveTournament(id, { canSwitch: true, assertLocalSafe: async () => {
        const reason = await inspectRecoveryForUpdate();
        if (reason) throw new Error("Tournament switching is blocked: " + reason.replace("before updating", "before switching"));
      } });
      setMessage(feedback("Active tournament updated", "success", id));
    } catch (error) {
      setMessage(feedback(operationErrorMessage(error,"switch tournament"), "error", id));
    }
    finally { lock.current=false; setBusy(false); }

    });
  }

  return <div className="tournament-screen">
    <div className="tournament-card">
      <h2>Tournament Management</h2>
      <p>Metadata (name, edition, venue, date) can be edited without changing scoring. Structural changes require a safe, unused configuration.</p>
      <form onSubmit={save} onInvalid={invalid}>
        <label>Tournament name<input aria-label="Tournament name" name="name" onBlur={() => setValidation(current => validationEvent(current, "blur", "name"))} {...fieldAttributes("tournament-name-error", Boolean(nameError))} placeholder="e.g. Nasibpur Brahminpara Open" value={form.name} onChange={(e) => change("name", e.target.value)} />{nameError && <Message id="tournament-name-error" className="ui-message-field">{nameError}</Message>}</label>
        <label>Edition<input placeholder="e.g. 15" value={form.edition} onChange={(e) => change("edition", e.target.value)} /></label>
        <label>Venue<input placeholder="Venue name" value={form.venue} onChange={(e) => change("venue", e.target.value)} /></label>
        <label>Date<input type="date" name="date" aria-label="Date" {...fieldAttributes("tournament-date-error", Boolean(dateError))} value={form.date || ""} onBlur={e => { setValidation(current => validationEvent(current, "blur", "date")); inspectDate(e); }} onChange={e => { change("date", e.target.value); inspectDate(e); }} />{dateError && <Message id="tournament-date-error" className="ui-message-field">{dateError}</Message>}</label>
        <label>Number of teams<select value={form.teamCount} onChange={(e) => change("teamCount", Number(e.target.value))}>
          {SUPPORTED_TEAM_COUNTS.map((n) => <option key={n} value={n}>{n} Teams</option>)}
        </select></label>
        <label>Game format<select value={form.gameFormat} onChange={(e) => change("gameFormat", Number(e.target.value))}>
          <option value={15}>15-point game</option><option value={21}>21-point game</option>
        </select></label>
        <div className="round-info">First Round: <b>{editingTournament && !repairStartingRound && Number(editingTournament.teamCount) === Number(form.teamCount) ? editingTournament.firstRound || "Missing" : getStartingRound(form.teamCount) || "Unsupported"}</b></div>
        {configurationIssue && <div className="round-info" role="alert">{configurationIssue}<label><input type="checkbox" checked={repairStartingRound} onChange={e => setRepairStartingRound(e.target.checked)} /> Correct starting round explicitly (only before bracket activity)</label></div>}
        <div className="form-buttons"><button type="submit" disabled={busy || !admin}>{editingId ? "Update Tournament" : "Create Tournament"}</button>{editingId && <button type="button" onClick={reset}>Cancel</button>}</div>
        {!admin && <Message>Approved Admin authorization required.</Message>}
        {message?.target === "form" && !message.field && <Message severity={message.severity}>{message.text}</Message>}
      </form>
    </div>
    <div className="tournament-card">
      <h2>Created Tournaments</h2>
      {message?.target === "list" && <Message>{message.text}</Message>}
      {tournaments.length === 0 && <p>No tournaments created yet.</p>}
      {sortTournaments(tournaments, activeId).map((t) => <div className="team-card" key={t.id}>
        <div className="team-name-registration">{t.name} {activeId === t.id && <strong>(ACTIVE)</strong>}</div>
        <div className="tournament-meta">{t.edition || ""} {t.venue ? `• ${t.venue}` : ""} {t.date ? `• ${t.date}` : ""}</div>
        {getStartingRoundIssue(t) && <div className="round-info" role="alert">{getStartingRoundIssue(t)}</div>}
        <div className="team-actions"><button className="edit-btn" onClick={() => edit(t)}>Edit</button>{activeId !== t.id && <button onClick={() => makeActive(t.id)} disabled={busy || !admin || !tabGranted}>Make Active</button>}</div>
        {activeId !== t.id && !admin && <Message>Approved Admin authorization required.</Message>}
        {activeId !== t.id && admin && !tabGranted && <Message>Tournament switching requires the authorized tab.</Message>}
        {message?.target === t.id && (message.severity !== "error" || activeId !== t.id) && <Message severity={message.severity}>{message.text}</Message>}
      </div>)}
    </div>
  </div>;
}
