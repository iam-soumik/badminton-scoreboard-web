import Message, { feedback } from "../components/Message.js";
import { assignedPrimaryGuidance } from "../components/PrimaryHandoverGuidance.js";
import { deviceDisplayName } from "../utils/deviceModel.js";
import DeleteConfirmation from "../components/DeleteConfirmation";
import { deleteDevice, deleteUser } from "../firebase/adminDeletion.js";
import { activityLabel, latestUserActivity, deviceDeletionBlock, userDeletionBlock } from "../utils/adminDeletion.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { writeProjectedLive } from "../utils/publicProjections";
import "./AdminPanel.css";
import UserManagement from "./UserManagement";
import AdminDeviceCard from "../components/AdminDeviceCard";
import AdminAudioSection from "../components/AdminAudioSection";
import GuideHelp from "../components/GuideHelp.js";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { db } from "../firebase/firebase";
import { collection, doc, onSnapshot, updateDoc, runTransaction, serverTimestamp, getDocFromServer } from "firebase/firestore";
import { tournamentLiveDoc, useActiveTournament, useActiveTournamentError, ACTIVE_TOURNAMENT_DOC } from "../utils/tournament";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { assignmentAfterRevocation } from "../utils/accountPolicy";
import { nextAuthorityEpoch } from "../utils/deviceAuthority";
import { getPrimaryHandoverWarning } from "../utils/primaryHandover";
import { authorizedAdmin, revokeAudio, revokeOnModeChange, revokeOnPrimaryHandover } from "../utils/audioManagement";
import { audioPanelState } from "../utils/audioPanelState";
import { assignMatchAudio } from "../firebase/audioAssignment";
import { getDeviceId } from "../utils/device";
import { auth } from "../firebase/auth";
import { useAdminAccounts } from "../utils/useAdminAccounts";
import { adminAccountDirectoryUid, resolveDeviceAccount } from "../utils/deviceAccountIdentity";
import { selectDeviceGroups, timestampMillis, deviceActivityMillis, userStatus } from "../utils/adminSorting.js";
import { adminAuthoritySignature, audioAssignmentRevision, createAdminLiveVerifier } from "../utils/adminLiveVerification";
import ApplicationVersion from "../components/ApplicationVersion";
import TournamentReadiness from "../components/TournamentReadiness";
import { canAccessReadiness } from "../utils/tournamentReadiness.js";

const HEARTBEAT_TIMEOUT_MS = 120000;

function AdminPanel({ device: localDevice, navigate, tabGranted, permissions }) {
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
  const tournamentError = useActiveTournamentError();
  const [live, setLive] = useState(null);
  const [verifier] = useState(() => createAdminLiveVerifier({ read: id => getDocFromServer(tournamentLiveDoc(id)), publish: setLive }));
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioMessage, setAudioMessage] = useState("");
  const [deletion, setDeletion] = useState(null);
  const deletionLock = useRef(false);
  const operationLock = useRef(false);
  const audioLock = useRef(false);
  useNavigationRisk("draft", () => (editingId) ? "Unsaved form changes may be lost if you leave." : "");
  const adminAllowed = tabGranted === true && authorizedAdmin(localDevice, auth.currentUser?.uid) && localDevice?._serverVerified;
  const accountDirectory = useAdminAccounts(adminAccountDirectoryUid(localDevice, auth.currentUser?.uid));
  // Do not use cached/pending account data to identify a target for handover.
  const accountsByUid = useMemo(() => accountDirectory.verified ? new Map(accountDirectory.accounts.map(account => [account.uid, account])) : null, [accountDirectory.verified, accountDirectory.accounts]);
  const deletedAccounts = useMemo(() => new Set((accountDirectory.accounts || []).filter(account => account.deleted).map(account => account.uid)), [accountDirectory.accounts]);
  const identities = useMemo(() => new Map(devices.map(device => [device.id, { ...resolveDeviceAccount(device, accountsByUid), ...(deletedAccounts.has(device.userId) ? { deleted: true } : {}) }])), [devices, accountsByUid, deletedAccounts]);
  const tournamentId = activeTournament?.id;
  const canVerify = Boolean(adminAllowed && activeTournament?._serverVerified && tournamentId && syncStatus === "connected");
  const ordinaryDevices = devices.filter(d => !d.deleted && !d.retired && !identities.get(d.id)?.deleted);
  const audioState = audioPanelState({ activeTournament, tournamentError, live: canVerify ? live : null, liveError: live?.tournamentId === tournamentId ? live?.code : null, devices: ordinaryDevices, localDevice, uid: auth.currentUser?.uid, tabGranted, syncStatus, audioBusy, identities });
  const { liveData, assignment } = audioState;
  const verificationScope = useRef(null);
  const authoritySignature = adminAuthoritySignature(devices);
  const refreshLive = useCallback(() => canVerify && verificationScope.current === tournamentId ? verifier.verify(tournamentId) : Promise.resolve(null), [canVerify, verifier, tournamentId]);
  useEffect(() => {
    verificationScope.current = canVerify ? tournamentId : null;
    if (canVerify && tab !== "Readiness") void refreshLive();
    else setLive(null);
    return () => { verifier.cancel(); verificationScope.current = null; };
  }, [canVerify, tournamentId, refreshLive, verifier, authoritySignature, tab]);

  async function changeAudio(targetId) {
    return protectUpdateOperation("audio assignment", async () => {
    if (audioLock.current || operationLock.current || deletionLock.current) return;
    if (targetId ? !audioState.rows.find(row => row.device.id === targetId)?.canAssign : !audioState.canDisable) { setAudioMessage(feedback("Audio assignment is not verified or eligible. Refresh match status and review the restrictions.", "error", targetId)); return; }
    audioLock.current = true; setAudioBusy(true); setAudioMessage("");
    try {
      const fresh = await refreshLive();
      if (!fresh || verificationScope.current !== tournamentId) throw new Error("Unable to verify match state. Refresh and retry.");
      const reviewed = audioPanelState({ activeTournament, tournamentError, live: fresh, devices: ordinaryDevices, localDevice, uid: auth.currentUser?.uid, tabGranted, syncStatus, audioBusy: false, identities });
      if (targetId && (!reviewed.rows.find(row => row.device.id === targetId)?.canAssign || reviewed.scope !== audioState.scope || audioAssignmentRevision(reviewed.assignment) !== audioAssignmentRevision(assignment))) throw new Error("Match or audio assignment changed. Review the refreshed state and retry.");
      if (!targetId && !reviewed.canDisable) throw new Error("Audio controls are not verified.");
      if (targetId && reviewed.assignment?.deviceId && reviewed.assignment.deviceId !== targetId &&
          !window.confirm(`Transfer audio to ${deviceDisplayName(reviewed.rows.find(row => row.device.id === targetId)?.device, targetId)}? Previous playback may continue briefly if the device is disconnected. Verify that the previous speaker has stopped before relying on exclusive playback.`)) return;
      await assignMatchAudio({ tournamentId, actorId: getDeviceId(), targetId, expectedScope: reviewed.scope, expectedAssignmentRevision: targetId ? audioAssignmentRevision(reviewed.assignment) : undefined });
      setAudioMessage(feedback(targetId ? "Audio assignment acknowledged. Initialize playback on the selected device." : "All audio disabled on the server.", "success", targetId));
    } catch (error) { setAudioMessage(feedback(operationErrorMessage(error, "change audio assignment"), "error", targetId)); }
    finally { try { if (verificationScope.current === tournamentId) await refreshLive(); } finally { audioLock.current = false; setAudioBusy(false); } }

    });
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
    if (!lastHeartbeat) return false; // missing/pending timestamp is not recent activity

    const last = timestampMillis(lastHeartbeat);
    if (last === null) return false;
    return now - last < HEARTBEAT_TIMEOUT_MS; // 2 minutes
  };

  const setPrimary = async (deviceId) => {
    if (!adminAllowed || !activeTournament?.id) throw new Error("Activate a tournament before assigning Primary.");
    const currentPrimaries = devices.filter(device => device.mode === "primary" && device.id !== deviceId);
    const reviewedPrimaries = currentPrimaries.map(d => `${d.id}:${d.authorityEpoch}`).sort().join("|");
    const targetLabel = deviceDisplayName(devices.find(device => device.id === deviceId), deviceId);
    if (!currentPrimaries.length && !window.confirm(`Assign Primary to ${targetLabel}? ${assignedPrimaryGuidance}`)) return false;
    if (currentPrimaries.length) {
      const message = getPrimaryHandoverWarning({
        hasCurrentPrimary: true,
        currentPrimaryOnline: currentPrimaries.every(device => isOnline(device.lastHeartbeat)),
      });
      if (!window.confirm(`New Primary: ${targetLabel}\n\n${message}\n\n${assignedPrimaryGuidance}`)) return false;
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
      if (currentPrimaries.map(({ snap, device }) => `${device.id}:${snap.data().authorityEpoch}`).sort().join("|") !== reviewedPrimaries) throw new Error("Primary assignment changed. Review the device list and retry the handover.");
      const targetIndex = devices.findIndex(device => device.id === deviceId);
      const targetSnap = snapshots[targetIndex];
      if (!targetSnap?.exists() || targetSnap.data().deleted || targetSnap.data().retired) throw new Error("Target device is no longer registered");
      const targetRoles = await transaction.get(doc(db, "appUsers", targetSnap.data().userId));
      if (targetRoles.data()?.disabled || targetRoles.data()?.deleted || !targetRoles.data()?.roles?.includes("referee")) throw new Error("Only an approved Referee can become Primary.");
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
    if (!adminAllowed) throw new Error("Verify Admin authorization and the active device session.");
    await runTransaction(db, async tx => {
      const actorSnap = await tx.get(doc(db, "devices", getDeviceId()));
      if (!actorSnap.data()?.permissions?.includes("admin") || !authorizedAdmin(actorSnap.data(), auth.currentUser?.uid)) throw new Error("Admin authorization changed.");
      const activeSnap = await tx.get(doc(db, ...ACTIVE_TOURNAMENT_DOC));
      if ((activeSnap.data()?.tournamentId || null) !== (activeTournament?.id || null)) throw new Error("Active tournament changed.");
      const ref = doc(db, "devices", deviceId);
      const snap = await tx.get(ref);
      const liveRef = activeTournament?.id ? tournamentLiveDoc(activeTournament.id) : null;
      const liveSnap = liveRef ? await tx.get(liveRef) : null;
      if (!snap.exists() || snap.data().deleted || snap.data().retired) throw new Error("Device no longer registered.");
      if (snap.data().mode === "primary") throw new Error("Transfer Primary authority before changing its mode.");
      const audio = liveSnap?.data()?.audioAssignment;
      if (revokeOnModeChange(audio, deviceId, mode)) {
        writeProjectedLive(tx, liveRef, tournamentLiveDoc(activeTournament.id, true), liveSnap.data(), { audioAssignment: { ...revokeAudio(audio, activeTournament.id, liveSnap.data()?.gameState, getDeviceId()), updatedAt: serverTimestamp() } });
      }
      tx.update(ref, { mode });
    });
  };
  const setActive = async deviceId => {
    if (ordinaryDevices.filter(device => device.id !== deviceId && (device.mode === "active" || device.mode === "primary")).length >= 2) throw new Error("Maximum 2 active devices allowed. Set another Active device to Standby before continuing.");
    await changeMode(deviceId, "active");
  };
  const setStandby = deviceId => changeMode(deviceId, "standby");
  const setProjector = deviceId => changeMode(deviceId, "projector");
  const startEditNick = (device) => {
    setOperationMessage(current => current?.target && (current.target === device.id || current.target === editingId) && current.field !== "user" ? "" : current);
    setEditingId(device.id);
    setTempNick(device.nickName || "");
  };

  const cancelEditNick = () => {
    setOperationMessage(current => current?.target === editingId && current.field !== "user" ? "" : current);
    setEditingId(null);
    setTempNick("");
  };

  const saveNickName = async (deviceId) => {
    if (!adminAllowed) throw new Error("Verify Admin authorization and the active device session.");
    await updateDoc(doc(db, "devices", deviceId), {
      nickName: tempNick,
    });

    setEditingId(null);
    setTempNick("");
  };

  async function run(action, verify = true, target, successMessage = "Device operation acknowledged by the server.") {
    return protectUpdateOperation("administrative mutation", async () => {
    if (operationLock.current || audioLock.current || deletionLock.current) return;
    if (!adminAllowed) { setOperationMessage(feedback("Verify Admin authorization and the active device session.", "error", target)); return; }
    operationLock.current = true; setBusy(true); setOperationMessage("");
    try { const outcome = await action(); setOperationMessage(feedback(outcome === false ? "Operation cancelled. No change made." : successMessage, outcome === false ? "info" : "success", target)); }
    catch (error) { setOperationMessage(feedback(operationErrorMessage(error, "manage the device"), "error", target)); }
    finally { try { if (verify && verificationScope.current === tournamentId) await refreshLive(); } finally { operationLock.current = false; setBusy(false); } }

    });
  }
  const deviceGroups = selectDeviceGroups({ devices, identities, search, modeFilter, onlineFilter, isOnline, authority: liveData?.authority, tournamentId });
  const primary = devices.find(d => d.id === liveData?.authority?.deviceId);
  const primarySummary = !tournamentId ? "No tournament" : !liveData ? "Unverified" : deviceDisplayName(primary, liveData.authority?.deviceId ? "Verify device list" : "Unassigned");
  const ready = adminAllowed && syncStatus === "connected" && !busy && !audioBusy && !deletion;
  const deletionVerified = adminAllowed && syncStatus === "connected" && accountDirectory.verified && (!tournamentId ? activeTournament === null && !tournamentError : Boolean(liveData));
  function deviceBlock(d) {
    return deviceDeletionBlock({ device: d, account: accountsByUid?.get(d.userId), actorUid: auth.currentUser?.uid, actorDeviceId: getDeviceId(), live: liveData, primary, verified: deletionVerified });
  }
  function selectDevice(d) {
    if (deviceBlock(d)) return;
    const identity = identities.get(d.id);
    setDeletion({ kind:"device", id:d.id, name:deviceDisplayName(d, d.id), email:identity?.email,
      details:"Associated user: " + (identity?.identifier || "Unknown") + " · Mode: " + d.mode, activity:activityLabel(deviceActivityMillis(d),now) });
  }
  function selectUser(item, associated) {
    if (userDeletionBlock({ item, actorUid:auth.currentUser?.uid, devices:associated, live:liveData, primary, verified:deletionVerified })) return;
    setDeletion({ kind:"user", id:item.uid, name:item.account?.displayName || item.request?.displayName || item.uid,
      email:item.account?.email || item.request?.email, details:"Roles: " + (item.account?.roles?.join(", ") || "None") + " · Status: " + userStatus(item) + " · Devices: " + associated.length,
      activity:activityLabel(latestUserActivity(associated),now) });
  }
  async function confirmDeletion() {
    if (deletionLock.current || operationLock.current || audioLock.current || !deletion || busy || audioBusy) return;
    if (!adminAllowed || !deletionVerified) { setDeletion(null); setOperationMessage(feedback("Deletion blocked: server safety or authorization information is no longer verified. Refresh and retry.", "error", deletion.id, deletion.kind)); return; }
    deletionLock.current = true;
    setBusy(true); setOperationMessage("");
    try {
      const message = await protectUpdateOperation("administrative deletion", () => deletion.kind === "device"
        ? deleteDevice(db, auth.currentUser?.uid, getDeviceId(), deletion.id)
        : deleteUser(db, auth.currentUser?.uid, deletion.id, devices.filter(d=>d.userId===deletion.id)));
      if (message) setOperationMessage(feedback(message, "success", deletion.id, deletion.kind));
    } catch (error) { setOperationMessage(feedback(operationErrorMessage(error, "delete the registration"), "error", deletion.id, deletion.kind)); }
    finally { deletionLock.current = false; setBusy(false); setDeletion(null); }
  }
  const renderDevice = d => <AdminDeviceCard key={d.id}
    device={d} onGoToScoreboard={d.id === (localDevice?.id || localDevice?.deviceId) && tabGranted === true && permissions?.referee ? () => navigate("scoreboard") : undefined} accountIdentity={identities.get(d.id)} ready={ready} recentHeartbeat={isOnline(d.lastHeartbeat)} authority={liveData?.authority} tournamentId={activeTournament?.id}
    now={now} onDelete={() => selectDevice(d)} deleteBlock={deviceBlock(d)} editing={editingId === d.id} nickname={tempNick} onNicknameChange={value => { setTempNick(value); setOperationMessage(current => current?.target === d.id && current.field !== "user" ? "" : current); }} onEdit={() => startEditNick(d)}
    message={operationMessage?.target === d.id && operationMessage.field !== "user" ? operationMessage : null}
    onSave={() => run(() => saveNickName(d.id), false, d.id)} onCancel={cancelEditNick}
    onPrimary={() => run(() => setPrimary(d.id), true, d.id, "Primary assignment acknowledged. If Pull is pending, ask the referee on the assigned Primary device to open Scoreboard and follow the instructions on the device card.")} onActive={() => run(() => setActive(d.id), true, d.id)}
    onStandby={() => run(() => setStandby(d.id), true, d.id)} onProjector={() => run(() => setProjector(d.id), true, d.id)}
  />;
  return <main className="admin-dashboard">
    {tabGranted !== true && <p role="alert">Device controls are read-only until this tab holds the recovery lock. Close the other scoring tab and refresh.</p>}
    <header className="admin-heading"><h1>Admin Panel</h1><span className={`admin-pill sync-${syncStatus}`} role="status">{({ connected: "Server confirmed", connecting: "Connecting", cached: "Cached data", error: "Sync unavailable" })[syncStatus] || syncStatus}</span></header>
    <div className="admin-metrics">{[["Registered devices", devices.filter(d=>!d.deleted&&!identities.get(d.id)?.deleted).length], ["Recent heartbeat", ordinaryDevices.filter(d => isOnline(d.lastHeartbeat)).length], ["Primary", primarySummary], ["Audio", audioState.summary]].map(([label,value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <nav className="admin-tabs" aria-label="Admin sections">{["Devices","Audio","Tournament",...(canAccessReadiness(permissions) ? ["Readiness"] : []),"Users","Security"].map(name => <button key={name} aria-pressed={tab === name} onClick={() => { setTab(name); setOperationMessage(""); setAudioMessage(""); }}>{name}</button>)}</nav>
    {tournamentId && <p role={live?.status === "error" ? "alert" : "status"}>Match authority and audio: {canVerify && live?.tournamentId === tournamentId && live.verified ? `last server verified at ${new Date(live.verifiedAt).toLocaleTimeString()}. Not a continuous score feed.` : live?.status === "error" ? "verification failed." : "awaiting server verification."} Refresh after match preparation, completion or external audio changes. <button disabled={!canVerify || live?.status === "loading" || audioBusy || busy} onClick={refreshLive}>Refresh match status</button></p>}
    {syncStatus !== "connected" && <Message>Device information is not server confirmed. Changes are unavailable.</Message>}
    {(tab === "Devices" || tab === "Audio") && !accountDirectory.verified && <p role={accountDirectory.error ? "alert" : "status"}>{accountDirectory.error === "permission-denied" ? "Permission denied loading account identities." : accountDirectory.error ? "Unable to load account identities." : "Waiting for server-confirmed account identities."} Check device IDs under Device details in the Devices tab. {accountDirectory.error && <button onClick={accountDirectory.retry}>Retry</button>}</p>}
    {tab === "Devices" && <>
      {operationMessage?.field !== "user" && operationMessage?.target && ![...deviceGroups.devices, ...deviceGroups.projectors].some(d => d.id === operationMessage.target) && <Message severity={operationMessage.severity}>{operationMessage.text}</Message>}
      <GuideHelp sectionId="devices" label="Device assignment help" />
      <div className="admin-filters">
        <label>Search devices<input placeholder="Name, email, nickname, model, system, device ID or UID" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Device mode<select value={modeFilter} onChange={e => setModeFilter(e.target.value)}>{[["all","All modes"],["primary","Primary"],["active","Active"],["standby","Standby"],["projector","Projector"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Connection status<select value={onlineFilter} onChange={e => setOnlineFilter(e.target.value)}>{[["all","All non-deleted"],["online","Recent heartbeat"],["offline","Stale / missing heartbeat"],["retired","Retired"],["deleted","Deleted"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      {deviceGroups.devices.length > 0 && <div className="admin-device-grid">{deviceGroups.devices.map(renderDevice)}</div>}
      {deviceGroups.projectors.length > 0 && <section aria-label="Projector devices"><h2>Projector devices</h2><div className="admin-device-grid">{deviceGroups.projectors.map(renderDevice)}</div></section>}
      {deviceGroups.count === 0 && <p className="admin-empty">{devices.length ? "No devices match the selected filters." : "No registered devices yet."}</p>}
    </>}
    {tab === "Audio" && <AdminAudioSection state={audioState} isOnline={isOnline} onChange={changeAudio} message={audioMessage} accountsByUid={accountsByUid} />}
    {tab === "Tournament" && <section className="admin-device-card"><h2>{activeTournament?.name || "No active tournament"}</h2><p>Switching is subject to match and synchronization safety checks.</p><div className="admin-actions"><button onClick={() => navigate("tournaments")}>Manage tournaments</button><button onClick={() => navigate("teams")}>Manage teams</button><button onClick={() => navigate("create-match")}>Manage matches</button></div></section>}
    {tab === "Readiness" && canAccessReadiness(permissions) && <TournamentReadiness permissions={permissions} uid={auth.currentUser?.uid} tournament={activeTournament} tournamentError={tournamentError} canVerify={canVerify} devices={ordinaryDevices} devicesVerified={syncStatus === "connected"} accountsByUid={accountsByUid} refreshLive={refreshLive} navigate={navigate} selectTab={setTab} now={now} />}
    {tab === "Users" && <UserManagement accountDirectory={accountDirectory} devices={devices} isOnline={isOnline} authority={liveData?.authority} audio={assignment} ready={ready && (!tournamentId || Boolean(liveData))} deletionVerified={deletionVerified} now={now} live={liveData} primary={primary} onDelete={selectUser} deletionMessage={operationMessage?.field === "user" ? operationMessage : null} onChanged={refreshLive} />}
    {tab === "Security" && <section className="admin-device-card"><h2>Trusted account authorization</h2><p>Approve registrations and manage eligible accounts in Users. Device modes never grant account privileges. Only an approved Referee assigned Primary can score.</p><p>Current account: {auth.currentUser?.email || auth.currentUser?.uid}</p><p>Use separate authenticated accounts for independent scoring devices. Another enabled Admin may change Admin + Referee to Referee. Self-management and disabling Admins are prohibited.</p></section>}
    {deletion && <DeleteConfirmation selection={deletion} busy={busy} onCancel={() => { if (!deletionLock.current) setDeletion(null); }} onDelete={confirmDeletion} />}
    <ApplicationVersion detailed />
  </main>;
}
export default AdminPanel;
