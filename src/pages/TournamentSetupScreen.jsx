import Message, { feedback, fieldAttributes, focusField, pristineValidation, validationEvent, visibleFieldError, nativeValidationReason } from "../components/Message.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useRef, useState } from "react";
import { updateTournament, useActiveTournament } from "../utils/tournament";
import { getStartingRound, getStartingRoundIssue, SUPPORTED_TEAM_COUNTS } from "../utils/utility.js";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { listRecoveryRecords, unresolved } from "../utils/durableRecovery.js";

export default function TournamentSetupScreen({ recoveryScope, tabGranted } = {}) {
  const active = useActiveTournament();
  if (active === undefined) return <div>Loading active tournament...</div>;
  if (!active) return <div className="round-info">Create and activate a tournament first.</div>;
  return <SetupForm key={active.id} active={active} recoveryScope={recoveryScope} tabGranted={tabGranted} />;
}

function SetupForm({ active, recoveryScope, tabGranted }) {
  const [edits, setEdits] = useState({});
  const form = { name: active.name || "", edition: active.edition || "", venue: active.venue || "", date: active.date || "", teamCount: active.teamCount || 8, gameFormat: active.gameFormat || 15, ...edits };
  const [message, setMessage] = useState(null);
  const [validation, setValidation] = useState(pristineValidation);
  const [dateIssue, setDateIssue] = useState("");
  const resetValidation = () => { setValidation(pristineValidation()); setDateIssue(""); };
  const dateError = visibleFieldError(validation, "date", dateIssue);
  const inspectDate = event => setDateIssue(nativeValidationReason(event.target));
  const invalid = event => { event.preventDefault(); setValidation(current => validationEvent(current, "submit")); inspectDate(event); if (event.currentTarget.querySelector(":invalid") === event.target) event.target.focus(); };
  const [busy,setBusy]=useState(false), lock=useRef(false);
  const [repairStartingRound, setRepairStartingRound] = useState(false);
  useNavigationRisk("draft", () => (Object.keys(edits).length || repairStartingRound) ? "Unsaved form changes may be lost if you leave." : "");
  const configurationIssue = getStartingRoundIssue(active);
  const firstRound = !repairStartingRound && Number(form.teamCount) === Number(active.teamCount) ? active.firstRound : getStartingRound(form.teamCount);
  const nameError = visibleFieldError(validation, "name", Object.hasOwn(edits,"name") && !form.name.trim() ? "Tournament name is required." : "") || (message?.field === "name" ? message.text : "");
  const change = (key, value) => { setValidation(current => validationEvent(current, "change", key)); setEdits(current => ({ ...current, [key]: value })); setMessage(current => !current?.field || (key === "name" && value.trim()) ? null : current); };
  async function save(event) {
    return protectUpdateOperation("tournament setup", async () => { event.preventDefault(); if (lock.current) return; setValidation(current => validationEvent(current, "submit")); if (!active._serverVerified) return setMessage(feedback("Wait for server-confirmed tournament data.")); if (Object.hasOwn(edits,"name") && !edits.name.trim()) { setMessage(feedback("Tournament name is required.", "error", null, "name")); focusField(event.currentTarget, "name"); return; } lock.current=true;setBusy(true);setMessage(null); try { await updateTournament(active.id, { ...edits }, { repairStartingRound, assertLocalSafe: async () => {
      if (!tabGranted || !recoveryScope || (await listRecoveryRecords(recoveryScope, { includePreviousDevices: true })).some(unresolved)) throw new Error("Resolve local recovery and use the authorized tab before changing tournament configuration.");
    } }); setRepairStartingRound(false); setEdits({}); resetValidation(); setMessage(feedback("Tournament configuration saved", "success")); } catch (error) { setMessage(feedback(operationErrorMessage(error, "save tournament setup"))); } finally {lock.current=false;setBusy(false);}
    });
  }
  return <div className="tournament-screen"><div className="tournament-card"><h2>Tournament Setup</h2><form onSubmit={save} onInvalid={invalid}>
    <input name="name" onBlur={() => setValidation(current => validationEvent(current, "blur", "name"))} aria-label="Tournament Name" {...fieldAttributes("setup-name-error", Boolean(nameError))} placeholder="Tournament Name" value={form.name || ""} onChange={(e) => change("name", e.target.value)} />{nameError && <Message id="setup-name-error" className="ui-message-field">{nameError}</Message>}<input placeholder="Edition" value={form.edition || ""} onChange={(e) => change("edition", e.target.value)} /><input placeholder="Venue" value={form.venue || ""} onChange={(e) => change("venue", e.target.value)} /><label>Date<input type="date" name="date" aria-label="Date" {...fieldAttributes("setup-date-error", Boolean(dateError))} value={form.date || ""} onBlur={e => { setValidation(current => validationEvent(current, "blur", "date")); inspectDate(e); }} onChange={e => { change("date", e.target.value); inspectDate(e); }} />{dateError && <Message id="setup-date-error" className="ui-message-field">{dateError}</Message>}</label>
    <label>Number of Teams</label><select value={form.teamCount} onChange={(e) => change("teamCount", Number(e.target.value))}>{SUPPORTED_TEAM_COUNTS.map((n) => <option key={n} value={n}>{n} Teams</option>)}</select><label>Game Format</label><select value={form.gameFormat} onChange={(e) => change("gameFormat", Number(e.target.value))}><option value={15}>15-point game</option><option value={21}>21-point game</option></select><div className="round-info">First Round: <b>{firstRound || "Missing"}</b></div>{configurationIssue && <div className="round-info" role="alert">{configurationIssue}<label><input type="checkbox" checked={repairStartingRound} onChange={e => setRepairStartingRound(e.target.checked)} /> Correct starting round explicitly (only before bracket activity)</label></div>}<button type="submit" disabled={!active._serverVerified || busy}>Save Tournament</button>{!active._serverVerified && <Message>Wait for server-confirmed tournament information before saving.</Message>}{message && !message.field && <Message severity={message.severity}>{message.text}</Message>}
  </form></div></div>;
}
