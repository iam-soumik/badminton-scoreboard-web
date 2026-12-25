import Message, { feedback } from "../components/Message.js";
import { useEffect, useRef, useState } from "react";
import GuideHelp from "../components/GuideHelp.js";
import { listRecoveryRecords, getRecoveryJournal, unresolved } from "../utils/durableRecovery";
import MatchHistoryView from "../components/MatchHistoryView";
import { protectUpdateOperation } from "../utils/useUpdateGate";

export default function OfflineRecoveryScreen({ scope, canDiscard = false, online = false }) {
  const [records, setRecords] = useState([]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const lock=useRef(false);
  const { projectId, userId, deviceId } = scope;
  useEffect(() => {
    let closed = false;
    listRecoveryRecords({ projectId, userId, deviceId }, { includePreviousDevices: true }).then(items => {
      if (!closed) { setRecords(items); setLoading(false); }
    }).catch(e => { if (!closed) { setError(e.message || "Local recovery storage could not be read."); setLoading(false); } });
    return () => { closed = true; };
  }, [projectId, userId, deviceId]);
  return <div className="app-root">
    <h2>Local recovery — read only</h2>
    <GuideHelp sectionId="local-recovery" label="Local recovery help" />
    <p>Local records are not confirmed cloud scores. Open the active scoreboard while connected to validate recovery before scoring.</p>
    {error && <p role="alert">{error}</p>}{notice && !notice.target && <Message severity={notice.severity || "success"}>{notice.text || notice}</Message>}{loading && <p role="status">Reading local recovery records...</p>}{!loading && !error && !records.length && <p>No local recovery records found for this account.</p>}
    {navigator.storage?.persist && <button onClick={async () => {
      try { setNotice(""); const granted = await navigator.storage.persist(); setNotice(feedback(granted ? "Persistent browser storage granted." : "Persistent storage not granted; browser eviction remains possible.", granted ? "success" : "warning", "storage")); }
      catch (e) { setNotice(feedback(e.message, "error", "storage")); }
    }}>Request persistent local storage</button>}
    {notice?.target === "storage" && <Message severity={notice.severity}>{notice.text}</Message>}
    {records.map(record => <button key={record.key} onClick={() => { setSelected(record); setNotice(""); }}>
      Inspect local match: {record.game?.prematch?.matchLabel || record.scope.tournamentId} — revision {record.game?.revision}
    </button>)}
    {selected && <><p>Tournament: {selected.scope.tournamentId} · Authority epoch: {selected.epoch} · {unresolved(selected) ? "Unresolved" : "Acknowledged"}</p>
      {selected.resultOperation && <p>Pending result: {selected.resultOperation.type} ({selected.resultOperation.id})</p>}
      {selected.scope.deviceId !== deviceId && <p role="alert">Previous browser identity: read-only recovery record. It cannot be automatically restored or discarded from this identity.</p>}
      {(!online || !canDiscard) && <p role="alert">Discard is unavailable until this browser is connected and holds the authorized recovery lock.</p>}
      {selected.pendingCancellation && <p role="alert">Reconnect and check the cancellation on Scoreboard before continuing.</p>}
      {online && canDiscard && !selected.pendingCancellation && selected.scope.deviceId === deviceId && <button disabled={busy} onClick={() => protectUpdateOperation("local recovery resolution", async () => {
        if (lock.current || !window.confirm("Permanently discard this local copy, including any pending points or result operations?")) return;
        lock.current=true; setBusy(true); setError(""); setNotice("");
        try {
          const journal = getRecoveryJournal(selected.scope, () => {});
          await journal.load();
          await journal.discard();
          setRecords(items => items.filter(item => item.key !== selected.key));
          setSelected(null); setNotice("Local copy discarded after confirmation.");
        } catch (e) { setNotice(feedback(e.message || "Unable to discard local recovery.", "error", "discard")); } finally { lock.current=false; setBusy(false); }
      })}>Discard local copy</button>}
      {notice?.target === "discard" && <Message>{notice.text}</Message>}
      <h3>{selected.game?.teamInfo?.teamA} {selected.game?.score?.teamA} – {selected.game?.score?.teamB} {selected.game?.teamInfo?.teamB}</h3>
      <p>Game {selected.game?.gameNumber} · Status {selected.game?.matchStatus} · Games won {selected.game?.gamesWon?.teamA}–{selected.game?.gamesWon?.teamB}</p>
      {["teamA", "teamB"].map(team => <div key={team}>
        <strong>{selected.game?.teamInfo?.[team] || team}</strong>
        <span> — {selected.game?.players?.[team]?.map(player => player.name + " (" + player.court + ")").join(" / ")}</span>
      </div>)}
      <p>Serving: {selected.game?.players?.[selected.game?.server?.team]?.[selected.game?.server?.playerIndex]?.name || "Unavailable"} · Left side: {selected.game?.teamInfo?.[selected.game?.courtSides?.left] || "Unavailable"}</p>
      <p>Undo entries: {selected.game?.history?.length || 0}. Recorded timing: {selected.game?.matchTiming?.startTime ? new Date(selected.game.matchTiming.startTime).toLocaleString() : "Not started"}</p>
      <p>Timer uses stored start/end timestamps; time spent closed is included unless the scoring engine had already ended the match.</p>
      {selected.game && <MatchHistoryView game={selected.game} />}</>}
  </div>;
}
