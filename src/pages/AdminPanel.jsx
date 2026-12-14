import { writeProjectedLive } from "../utils/publicProjections";
import "./AdminPanel.css";
import UserManagement from "./UserManagement";
import { useEffect, useState } from "react";
import { db } from "../firebase/firebase";
import { collection, doc, onSnapshot, updateDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc, useActiveTournament, ACTIVE_TOURNAMENT_DOC } from "../utils/tournament";
import { assignmentAfterRevocation } from "../utils/accountPolicy";
import { nextAuthorityEpoch } from "../utils/deviceAuthority";
import { getPrimaryHandoverWarning } from "../utils/primaryHandover";
import { audioEligible, audioScope, authorizedAdmin, revokeAudio, revokeOnModeChange, revokeOnPrimaryHandover, verifiedTournamentLiveData } from "../utils/audioManagement";
import { assignMatchAudio } from "../firebase/audioAssignment";
import { getDeviceId } from "../utils/device";
import { auth } from "../firebase/auth";

const HEARTBEAT_TIMEOUT_MS = 120000;

function getTimestampMillis(value) {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.toDate === "function") return value.toDate().getTime();
  if (typeof value.seconds === "number") {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000);
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return null;
}

function AdminPanel({ device: localDevice, navigate, tabGranted }) {
  const [tab, setTab] = useState("Devices");
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("all");
  const [onlineFilter, setOnlineFilter] = useState("all");
  const [operationMessage, setOperationMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const [editingId, setEditingId] = useState(null);
  const [tempNick, setTempNick] = useState("");
  const [syncStatus, setSyncStatus] = useState("connecting");
  const activeTournament = useActiveTournament();
  const [live, setLive] = useState(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioMessage, setAudioMessage] = useState("");
  const adminAllowed = tabGranted === true && authorizedAdmin(localDevice, auth.currentUser?.uid) && localDevice?._serverVerified;
  const liveData = verifiedTournamentLiveData(live, activeTournament?.id);
  const assignment = liveData?.audioAssignment;
  const audioDevice = devices.find(device => device.id === assignment?.deviceId);
  const assigned = Boolean(audioDevice && assignment?.scope === audioScope(liveData?.gameState) &&
    assignment.mode === audioDevice.mode && audioEligible(audioDevice, liveData?.authority, activeTournament?.id) &&
    (audioDevice.mode !== "primary" || Number(assignment.authorityEpoch) === Number(liveData?.authority?.epoch)));
  const audioControlsReady = adminAllowed && syncStatus === "connected" && Boolean(liveData) && !audioBusy;

  useEffect(() => {
    if (!activeTournament?.id) return;
    return onSnapshot(tournamentLiveDoc(activeTournament.id), { includeMetadataChanges: true }, snap => {
      setLive({ tournamentId: activeTournament.id, data: snap.data() || {}, verified: !snap.metadata.fromCache && !snap.metadata.hasPendingWrites });
    }, () => setLive(null));
  }, [activeTournament?.id]);

  async function changeAudio(targetId) {
    if (!audioControlsReady) return;
    if (targetId && assignment?.deviceId && assignment.deviceId !== targetId &&
        !window.confirm("Transfer audio? Previous playback may continue briefly if the device is disconnected. Verify that the previous speaker has stopped before relying on exclusive playback.")) return;
    setAudioBusy(true); setAudioMessage("");
    try {
      await assignMatchAudio({ tournamentId: activeTournament.id, actorId: getDeviceId(), targetId, expectedScope: audioScope(liveData.gameState) });
      setAudioMessage(targetId ? "Audio assignment acknowledged. Initialize playback on the selected device." : "All audio disabled on the server.");
    } catch (error) { setAudioMessage(error.message || "Audio assignment failed."); }
    finally { setAudioBusy(false); }
  }

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "devices"),
      { includeMetadataChanges: true },
      (snap) => {
        const list = snap.docs.map(docSnap => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        setDevices(list);
        setSyncStatus(snap.metadata.fromCache || snap.metadata.hasPendingWrites ? "cached" : "connected");
      },
      (error) => {
        console.error("Admin device listener failed:", error);
        // Preserve the last successful list while Firestore reconnects.
        setSyncStatus("error");
      },
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  const isOnline = (lastHeartbeat) => {
    if (!lastHeartbeat) return false; // treat pending write as online

    const last = getTimestampMillis(lastHeartbeat);
    if (last === null) return false;
    return now - last < HEARTBEAT_TIMEOUT_MS; // 2 minutes
  };

  const setPrimary = async (deviceId) => {
    if (!adminAllowed || !activeTournament?.id) throw new Error("Activate a tournament before assigning Primary.");
    const currentPrimaries = devices.filter(device => device.mode === "primary" && device.id !== deviceId);
    if (!currentPrimaries.length && !window.confirm("Assign Primary? The new Primary must Pull Latest Match State and confirm before scoring.")) return;
    if (currentPrimaries.length) {
      const message = getPrimaryHandoverWarning({
        hasCurrentPrimary: true,
        currentPrimaryOnline: currentPrimaries.every(device => isOnline(device.lastHeartbeat)),
      });
      if (!window.confirm(message)) return;
    }
    await runTransaction(db, async transaction => {
      const actorSnap = await transaction.get(doc(db, "devices", getDeviceId()));
      if (!actorSnap.data()?.permissions?.includes("admin") || !authorizedAdmin(actorSnap.data(), auth.currentUser?.uid)) throw new Error("Admin authorization changed.");
      const activeSnap = await transaction.get(doc(db, ...ACTIVE_TOURNAMENT_DOC));
      if ((activeSnap.data()?.tournamentId || null) !== (activeTournament?.id || null)) throw new Error("Active tournament changed.");
      const refs = devices.map(device => doc(db, "devices", device.id));
      const snapshots = [];
      for (const ref of refs) snapshots.push(await transaction.get(ref));
      const currentPrimaries = snapshots
        .map((snap, index) => ({ snap, device: devices[index] }))
        .filter(item => item.snap.exists() && item.snap.data().mode === "primary" && item.device.id !== deviceId);
      const targetIndex = devices.findIndex(device => device.id === deviceId);
      const targetSnap = snapshots[targetIndex];
      if (!targetSnap?.exists()) throw new Error("Target device is no longer registered");
      const targetRoles = await transaction.get(doc(db, "appUsers", targetSnap.data().userId));
      if (targetRoles.data()?.disabled || !targetRoles.data()?.roles?.includes("referee")) throw new Error("Only an approved Referee can become Primary.");
      const liveRef = activeTournament?.id ? tournamentLiveDoc(activeTournament.id) : null;
      const liveSnap = liveRef ? await transaction.get(liveRef) : null;
      const currentAuthority = liveSnap?.data()?.authority;
      const audio = liveSnap?.data()?.audioAssignment;
      const targetIsPrimary = targetSnap.data().mode === "primary";
      if (targetIsPrimary && assignmentAfterRevocation(targetSnap.data().authorityClaimedAt, targetRoles.data()?.refereeRevokedAt) && currentPrimaries.length === 0 && currentAuthority?.deviceId === deviceId && targetSnap.data().authorityEpoch === currentAuthority.epoch && targetSnap.data().authorityTournamentId === activeTournament.id) return;
      const nextEpoch = nextAuthorityEpoch({ epoch: Math.max(Number(currentAuthority?.epoch) || 0, Number(targetSnap.data().authorityEpoch) || 0, ...devices.map(device => Number(device.authorityEpoch) || 0)) });
      const revoke = revokeOnPrimaryHandover(audio, deviceId, nextEpoch);

      for (const currentPrimary of currentPrimaries) {
        transaction.update(doc(db, "devices", currentPrimary.device.id), {
          mode: "standby",
          authorityReleasedAt: serverTimestamp(),
          authorityRevokedAt: serverTimestamp(),
          manualPullConfirmedEpoch: null,
        });
      }
      transaction.update(doc(db, "devices", deviceId), {
        mode: "primary",
        authorityClaimedAt: serverTimestamp(),
        authorityEpoch: nextEpoch,
        primaryAssignmentEpoch: nextEpoch,
        authorityTournamentId: activeTournament?.id || null,
        requiresManualPull: true,
        manualPullConfirmedEpoch: null,
      });
      if (liveRef) {
        writeProjectedLive(transaction, liveRef, tournamentLiveDoc(activeTournament.id, true), liveSnap.data(), {
          tournamentId: activeTournament.id,
          ...(revoke ? { audioAssignment: { ...revokeAudio(audio, activeTournament.id, liveSnap.data()?.gameState, getDeviceId()), updatedAt: serverTimestamp() } } : {}),
          authority: {
            deviceId,
            epoch: nextEpoch,
            tournamentId: activeTournament.id,
            assignedAt: serverTimestamp(),
          },
        });
      }
    });
  };

  const changeMode = async (deviceId, mode) => {
    if (!adminAllowed) return;
    await runTransaction(db, async tx => {
      const actorSnap = await tx.get(doc(db, "devices", getDeviceId()));
      if (!actorSnap.data()?.permissions?.includes("admin") || !authorizedAdmin(actorSnap.data(), auth.currentUser?.uid)) throw new Error("Admin authorization changed.");
      const activeSnap = await tx.get(doc(db, ...ACTIVE_TOURNAMENT_DOC));
      if ((activeSnap.data()?.tournamentId || null) !== (activeTournament?.id || null)) throw new Error("Active tournament changed.");
      const ref = doc(db, "devices", deviceId);
      const snap = await tx.get(ref);
      const liveRef = activeTournament?.id ? tournamentLiveDoc(activeTournament.id) : null;
      const liveSnap = liveRef ? await tx.get(liveRef) : null;
      if (!snap.exists()) throw new Error("Device no longer registered.");
      if (snap.data().mode === "primary") throw new Error("Transfer Primary authority before changing its mode.");
      const audio = liveSnap?.data()?.audioAssignment;
      if (revokeOnModeChange(audio, deviceId, mode)) {
        writeProjectedLive(tx, liveRef, tournamentLiveDoc(activeTournament.id, true), liveSnap.data(), { audioAssignment: { ...revokeAudio(audio, activeTournament.id, liveSnap.data()?.gameState, getDeviceId()), updatedAt: serverTimestamp() } });
      }
      tx.update(ref, { mode });
    });
  };
  const setActive = async deviceId => {
    if (devices.filter(device => device.mode === "active" || device.mode === "primary").length >= 2) {
      alert("Maximum 2 active devices allowed.");
      return;
    }
    await changeMode(deviceId, "active");
  };
  const setStandby = deviceId => changeMode(deviceId, "standby");
  const setProjector = deviceId => changeMode(deviceId, "projector");
  const startEditNick = (device) => {
    setEditingId(device.id);
    setTempNick(device.nickName || "");
  };

  const cancelEditNick = () => {
    setEditingId(null);
    setTempNick("");
  };

  const saveNickName = async (deviceId) => {
    if (!adminAllowed) return;
    await updateDoc(doc(db, "devices", deviceId), {
      nickName: tempNick,
    });

    setEditingId(null);
    setTempNick("");
  };

  async function run(action) {
    if (busy || !adminAllowed) return;
    setBusy(true); setOperationMessage("");
    try { await action(); setOperationMessage("Operation finished. Device state follows server confirmation."); }
    catch (error) { setOperationMessage(error.message || "Operation failed."); }
    finally { setBusy(false); }
  }
  const filtered = devices.filter(d => (modeFilter === "all" || d.mode === modeFilter) &&
    (onlineFilter === "all" || isOnline(d.lastHeartbeat) === (onlineFilter === "online")) &&
    [d.nickName, d.systemName, d.id, d.userId].join(" ").toLowerCase().includes(search.toLowerCase()));
  const primary = devices.find(d => d.id === liveData?.authority?.deviceId);
  const ready = adminAllowed && syncStatus === "connected" && !busy;
  return <main className="admin-dashboard">
    {tabGranted !== true && <p role="status">Device controls are read-only until this tab holds the recovery lock. Close the other scoring tab and refresh.</p>}
    <header><div><span className="admin-eyebrow">TOURNAMENT CONTROL</span><h1>Admin Panel</h1><p>Manage devices, audio and tournament operations.</p></div><span className="admin-pill">{syncStatus}</span></header>
    <div className="admin-metrics">{[["Devices", devices.length], ["Online (heartbeat)", devices.filter(d => isOnline(d.lastHeartbeat)).length], ["Primary", primary?.nickName || primary?.systemName || "Unassigned"], ["Audio", assigned ? audioDevice.nickName || audioDevice.systemName : "Muted"]].map(([label,value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <nav className="admin-tabs" aria-label="Admin sections">{["Devices","Audio","Tournament","Users","Security"].map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
    {syncStatus !== "connected" && <p role="status">Device information is not server confirmed. Changes are unavailable.</p>}
    {operationMessage && <p role="status">{operationMessage}</p>}
    {tab === "Devices" && <>
      <div className="admin-filters"><input aria-label="Search devices" placeholder="Search devices" value={search} onChange={e => setSearch(e.target.value)} />
      <select aria-label="Mode" value={modeFilter} onChange={e => setModeFilter(e.target.value)}>{["all","primary","active","standby","projector"].map(m => <option key={m}>{m}</option>)}</select>
      <select aria-label="Online status" value={onlineFilter} onChange={e => setOnlineFilter(e.target.value)}>{["all","online","offline"].map(m => <option key={m}>{m}</option>)}</select></div>
      <div className="admin-device-grid">{filtered.map(d => <article key={d.id} className="admin-device-card">
        <div className="admin-card-head"><h3>{d.nickName || d.systemName || "Device"}</h3><span className="admin-pill">{d.mode}</span></div>
        <p>{d.systemName} · {isOnline(d.lastHeartbeat) ? "Recent heartbeat" : "Offline / unverified"}</p>
        <p>Account roles: {d.permissions?.join(", ") || "Not verified / legacy"}</p>
        <small>{d.id}</small>
        {d.mode === "primary" && <p>{d.requiresManualPull ? "Mandatory Pull required" : "Pull confirmation recorded"} · Epoch {d.authorityEpoch}</p>}
        {editingId === d.id ? <div className="admin-actions"><input aria-label="Nickname" value={tempNick} onChange={e => setTempNick(e.target.value)} /><button disabled={!ready} onClick={() => run(() => saveNickName(d.id))}>Save</button><button onClick={cancelEditNick}>Cancel</button></div> : <button disabled={!ready} onClick={() => startEditNick(d)}>Edit nickname</button>}
        <div className="admin-actions">
          <button disabled={!ready || !activeTournament?.id || !d.permissions?.includes("referee")} onClick={() => run(() => setPrimary(d.id))}>Set Primary</button>
          <button disabled={!ready || d.mode === "primary"} onClick={() => run(() => setActive(d.id))}>Set Active</button>
          <button disabled={!ready || d.mode === "primary"} onClick={() => run(() => setStandby(d.id))}>Standby</button>
          <button disabled={!ready || d.mode === "primary"} onClick={() => run(() => setProjector(d.id))}>Projector</button>
        </div>
      </article>)}</div>{filtered.length === 0 && <p>No matching devices.</p>}
    </>}
    {tab === "Audio" && <section className="admin-device-card"><h2>Match audio</h2><p>{!liveData ? "Awaiting server confirmation." : assigned ? "Output assigned to " + (audioDevice.nickName || audioDevice.systemName) : "All devices muted"}</p>
      <p>Enable audio on an eligible device, then initialize playback there. Confirm the previous speaker is silent before transferring.</p>
      {assigned && !isOnline(audioDevice.lastHeartbeat) && <p role="alert">Selected device heartbeat is stale; playback cannot be verified.</p>}
      <button disabled={!audioControlsReady} onClick={() => changeAudio(null)}>Disable all audio</button>
      {devices.filter(d => audioEligible(d, liveData?.authority, activeTournament?.id)).map(d => <div key={d.id} className="admin-audio-row"><span>{d.nickName || d.systemName} ({d.mode})</span><button disabled={!audioControlsReady || !audioScope(liveData?.gameState)} onClick={() => changeAudio(d.id)}>Assign audio</button></div>)}
      {audioMessage && <p role="status">{audioMessage}</p>}</section>}
    {tab === "Tournament" && <section className="admin-device-card"><h2>{activeTournament?.name || "No active tournament"}</h2><p>Switching is subject to match and synchronization safety checks.</p><div className="admin-actions"><button onClick={() => navigate("tournaments")}>Manage tournaments</button><button onClick={() => navigate("teams")}>Manage teams</button><button onClick={() => navigate("create-match")}>Manage matches</button></div></section>}
    {tab === "Users" && <UserManagement devices={devices} isOnline={isOnline} authority={liveData?.authority} audio={assignment} ready={ready} />}
    {tab === "Security" && <section className="admin-device-card"><h2>Trusted account authorization</h2><p>Approve registrations and manage eligible accounts in Users. Device modes never grant account privileges. Only an approved Referee assigned Primary can score.</p><p>Current account: {auth.currentUser?.email || auth.currentUser?.uid}</p><p>Use separate authenticated accounts for independent scoring devices. Removing or disabling existing Admin privileges still requires trusted provisioning.</p></section>}
  </main>;
}
export default AdminPanel;
