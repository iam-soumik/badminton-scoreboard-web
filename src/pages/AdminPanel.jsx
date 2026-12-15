import { protectUpdateOperation } from "../utils/useUpdateGate";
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
import { assignmentAfterRevocation } from "../utils/accountPolicy";
import { nextAuthorityEpoch } from "../utils/deviceAuthority";
import { getPrimaryHandoverWarning } from "../utils/primaryHandover";
import { authorizedAdmin, revokeAudio, revokeOnModeChange, revokeOnPrimaryHandover } from "../utils/audioManagement";
import { audioPanelState } from "../utils/audioPanelState";
import { assignMatchAudio } from "../firebase/audioAssignment";
import { getDeviceId } from "../utils/device";
import { auth } from "../firebase/auth";
import { useAdminAccounts } from "../utils/useAdminAccounts";
import { adminAccountDirectoryUid, matchesDeviceSearch, resolveDeviceAccount } from "../utils/deviceAccountIdentity";
import { adminAuthoritySignature, audioAssignmentRevision, createAdminLiveVerifier } from "../utils/adminLiveVerification";
import ApplicationVersion from "../components/ApplicationVersion";
import TournamentReadiness from "../components/TournamentReadiness";
import { canAccessReadiness } from "../utils/tournamentReadiness.js";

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
  const adminAllowed = tabGranted === true && authorizedAdmin(localDevice, auth.currentUser?.uid) && localDevice?._serverVerified;
  const accountDirectory = useAdminAccounts(adminAccountDirectoryUid(localDevice, auth.currentUser?.uid));
  // Do not use cached/pending account data to identify a target for handover.
  const accountsByUid = useMemo(() => accountDirectory.verified ? new Map(accountDirectory.accounts.map(account => [account.uid, account])) : null, [accountDirectory.verified, accountDirectory.accounts]);
  const identities = useMemo(() => new Map(devices.map(device => [device.id, resolveDeviceAccount(device, accountsByUid)])), [devices, accountsByUid]);
  const tournamentId = activeTournament?.id;
  const canVerify = Boolean(adminAllowed && activeTournament?._serverVerified && tournamentId && syncStatus === "connected");
  const audioState = audioPanelState({ activeTournament, tournamentError, live: canVerify ? live : null, liveError: live?.tournamentId === tournamentId ? live?.code : null, devices, localDevice, uid: auth.currentUser?.uid, tabGranted, syncStatus, audioBusy });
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
    if (targetId ? !audioState.rows.find(row => row.device.id === targetId)?.canAssign : !audioState.canDisable) return;
    setAudioBusy(true); setAudioMessage("");
    try {
      const fresh = await refreshLive();
      if (!fresh || verificationScope.current !== tournamentId) throw new Error("Unable to verify match state. Refresh and retry.");
      const reviewed = audioPanelState({ activeTournament, tournamentError, live: fresh, devices, localDevice, uid: auth.currentUser?.uid, tabGranted, syncStatus, audioBusy: false });
      if (targetId && (!reviewed.rows.find(row => row.device.id === targetId)?.canAssign || reviewed.scope !== audioState.scope || audioAssignmentRevision(reviewed.assignment) !== audioAssignmentRevision(assignment))) throw new Error("Match or audio assignment changed. Review the refreshed state and retry.");
      if (!targetId && !reviewed.canDisable) throw new Error("Audio controls are not verified.");
      if (targetId && reviewed.assignment?.deviceId && reviewed.assignment.deviceId !== targetId &&
          !window.confirm("Transfer audio? Previous playback may continue briefly if the device is disconnected. Verify that the previous speaker has stopped before relying on exclusive playback.")) return;
      await assignMatchAudio({ tournamentId, actorId: getDeviceId(), targetId, expectedScope: reviewed.scope, expectedAssignmentRevision: targetId ? audioAssignmentRevision(reviewed.assignment) : undefined });
      setAudioMessage(targetId ? "Audio assignment acknowledged. Initialize playback on the selected device." : "All audio disabled on the server.");
    } catch (error) { setAudioMessage(error.message || "Audio assignment failed."); }
    finally { if (verificationScope.current === tournamentId) await refreshLive(); setAudioBusy(false); }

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
    if (!lastHeartbeat) return false; // treat pending write as online

    const last = getTimestampMillis(lastHeartbeat);
    if (last === null) return false;
    return now - last < HEARTBEAT_TIMEOUT_MS; // 2 minutes
  };

  const setPrimary = async (deviceId) => {
    if (!adminAllowed || !activeTournament?.id) throw new Error("Activate a tournament before assigning Primary.");
    const currentPrimaries = devices.filter(device => device.mode === "primary" && device.id !== deviceId);
    const reviewedPrimaries = currentPrimaries.map(d => `${d.id}:${d.authorityEpoch}`).sort().join("|");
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
      if (currentPrimaries.map(({ snap, device }) => `${device.id}:${snap.data().authorityEpoch}`).sort().join("|") !== reviewedPrimaries) throw new Error("Primary assignment changed. Review the device list and retry the handover.");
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

  async function run(action, verify = true) {
    return protectUpdateOperation("administrative mutation", async () => {
    if (busy || !adminAllowed) return;
    setBusy(true); setOperationMessage("");
    try { await action(); setOperationMessage("Operation finished. Device state follows server confirmation."); }
    catch (error) { setOperationMessage(error.message || "Operation failed."); }
    finally { if (verify && verificationScope.current === tournamentId) await refreshLive(); setBusy(false); }

    });
  }
  const filtered = devices.filter(d => (modeFilter === "all" || d.mode === modeFilter) &&
    (onlineFilter === "all" || isOnline(d.lastHeartbeat) === (onlineFilter === "online")) &&
    matchesDeviceSearch(d, identities.get(d.id), search));
  const primary = devices.find(d => d.id === liveData?.authority?.deviceId);
  const primarySummary = !tournamentId ? "No tournament" : !liveData ? "Unverified" : primary?.nickName || primary?.systemName || (liveData.authority?.deviceId ? "Verify device list" : "Unassigned");
  const ready = adminAllowed && syncStatus === "connected" && !busy;
  return <main className="admin-dashboard">
    {tabGranted !== true && <p role="status">Device controls are read-only until this tab holds the recovery lock. Close the other scoring tab and refresh.</p>}
    <header className="admin-heading"><h1>Admin Panel</h1><span className={`admin-pill sync-${syncStatus}`} role="status">{({ connected: "Server confirmed", connecting: "Connecting", cached: "Cached data", error: "Sync unavailable" })[syncStatus] || syncStatus}</span></header>
    <div className="admin-metrics">{[["Total devices", devices.length], ["Recent heartbeat", devices.filter(d => isOnline(d.lastHeartbeat)).length], ["Primary", primarySummary], ["Audio", audioState.summary]].map(([label,value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    <nav className="admin-tabs" aria-label="Admin sections">{["Devices","Audio","Tournament",...(canAccessReadiness(permissions) ? ["Readiness"] : []),"Users","Security"].map(name => <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</nav>
    {tournamentId && <p role="status">Match authority and audio: {canVerify && live?.tournamentId === tournamentId && live.verified ? `last server verified at ${new Date(live.verifiedAt).toLocaleTimeString()}. Not a continuous score feed.` : live?.status === "error" ? "verification failed." : "awaiting server verification."} Refresh after match preparation, completion or external audio changes. <button disabled={!canVerify || live?.status === "loading" || audioBusy || busy} onClick={refreshLive}>Refresh match status</button></p>}
    {syncStatus !== "connected" && <p role="status">Device information is not server confirmed. Changes are unavailable.</p>}
    {operationMessage && <p role="status">{operationMessage}</p>}
    {(tab === "Devices" || tab === "Audio") && !accountDirectory.verified && <p role="status">{accountDirectory.error === "permission-denied" ? "Permission denied loading account identities." : accountDirectory.error ? "Unable to load account identities." : "Waiting for server-confirmed account identities."} Check device IDs under Device details in the Devices tab. {accountDirectory.error && <button onClick={accountDirectory.retry}>Retry</button>}</p>}
    {tab === "Devices" && <>
      <GuideHelp sectionId="devices" label="Device assignment help" />
      <div className="admin-filters">
        <label>Search devices<input placeholder="Name, email, nickname, system, device ID or UID" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Device mode<select value={modeFilter} onChange={e => setModeFilter(e.target.value)}>{[["all","All modes"],["primary","Primary"],["active","Active"],["standby","Standby"],["projector","Projector"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Connection status<select value={onlineFilter} onChange={e => setOnlineFilter(e.target.value)}>{[["all","All statuses"],["online","Recent heartbeat"],["offline","Offline / unverified"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <div className="admin-device-grid">{filtered.map(d => <AdminDeviceCard key={d.id}
        device={d} accountIdentity={identities.get(d.id)} ready={ready} recentHeartbeat={isOnline(d.lastHeartbeat)} authority={liveData?.authority} tournamentId={activeTournament?.id}
        editing={editingId === d.id} nickname={tempNick} onNicknameChange={setTempNick} onEdit={() => startEditNick(d)}
        onSave={() => run(() => saveNickName(d.id), false)} onCancel={cancelEditNick}
        onPrimary={() => run(() => setPrimary(d.id))} onActive={() => run(() => setActive(d.id))}
        onStandby={() => run(() => setStandby(d.id))} onProjector={() => run(() => setProjector(d.id))}
      />)}</div>{filtered.length === 0 && <p className="admin-empty">{devices.length ? "No devices match the selected filters." : "No registered devices yet."}</p>}
    </>}
    {tab === "Audio" && <AdminAudioSection state={audioState} isOnline={isOnline} onChange={changeAudio} message={audioMessage} accountsByUid={accountsByUid} />}
    {tab === "Tournament" && <section className="admin-device-card"><h2>{activeTournament?.name || "No active tournament"}</h2><p>Switching is subject to match and synchronization safety checks.</p><div className="admin-actions"><button onClick={() => navigate("tournaments")}>Manage tournaments</button><button onClick={() => navigate("teams")}>Manage teams</button><button onClick={() => navigate("create-match")}>Manage matches</button></div></section>}
    {tab === "Readiness" && canAccessReadiness(permissions) && <TournamentReadiness permissions={permissions} uid={auth.currentUser?.uid} tournament={activeTournament} tournamentError={tournamentError} canVerify={canVerify} devices={devices} devicesVerified={syncStatus === "connected"} accountsByUid={accountsByUid} refreshLive={refreshLive} navigate={navigate} selectTab={setTab} now={now} />}
    {tab === "Users" && <UserManagement accountDirectory={accountDirectory} devices={devices} isOnline={isOnline} authority={liveData?.authority} audio={assignment} ready={ready && (!tournamentId || Boolean(liveData))} onChanged={refreshLive} />}
    {tab === "Security" && <section className="admin-device-card"><h2>Trusted account authorization</h2><p>Approve registrations and manage eligible accounts in Users. Device modes never grant account privileges. Only an approved Referee assigned Primary can score.</p><p>Current account: {auth.currentUser?.email || auth.currentUser?.uid}</p><p>Use separate authenticated accounts for independent scoring devices. Removing or disabling existing Admin privileges still requires trusted provisioning.</p></section>}
    <ApplicationVersion detailed />
  </main>;
}
export default AdminPanel;
