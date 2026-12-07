import { useEffect, useState } from "react";
import { db } from "../firebase/firebase";
import { collection, doc, onSnapshot, updateDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc, useActiveTournament, ACTIVE_TOURNAMENT_DOC } from "../utils/tournament";
import { nextAuthorityEpoch } from "../utils/deviceAuthority";
import { getPrimaryHandoverWarning } from "../utils/primaryHandover";
import { audioEligible, audioScope, authorizedAdmin, revokeAudio, revokeOnModeChange, revokeOnPrimaryHandover } from "../utils/audioManagement";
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

function AdminPanel({ device: localDevice }) {
  const [devices, setDevices] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const [editingId, setEditingId] = useState(null);
  const [tempNick, setTempNick] = useState("");
  const [syncStatus, setSyncStatus] = useState("connecting");
  const activeTournament = useActiveTournament();
  const [live, setLive] = useState(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioMessage, setAudioMessage] = useState("");
  const adminAllowed = authorizedAdmin(localDevice, auth.currentUser?.uid) && localDevice?._serverVerified;
  const liveData = live?.tournamentId === activeTournament?.id && live.verified ? live.data : null;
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
        setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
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
    if (!lastHeartbeat) return true; // treat pending write as online

    const last = getTimestampMillis(lastHeartbeat);
    if (last === null) return true;
    return now - last < HEARTBEAT_TIMEOUT_MS; // 2 minutes
  };

  const setPrimary = async (deviceId) => {
    if (!adminAllowed) return;
    const currentPrimaries = devices.filter(device => device.mode === "primary" && device.id !== deviceId);
    if (currentPrimaries.length) {
      const message = getPrimaryHandoverWarning({
        hasCurrentPrimary: true,
        currentPrimaryOnline: currentPrimaries.every(device => isOnline(device.lastHeartbeat)),
      });
      if (!window.confirm(message)) return;
    }
    await runTransaction(db, async transaction => {
      const actorSnap = await transaction.get(doc(db, "devices", getDeviceId()));
      if (!authorizedAdmin(actorSnap.data(), auth.currentUser?.uid)) throw new Error("Admin authorization changed.");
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
      const liveRef = activeTournament?.id ? tournamentLiveDoc(activeTournament.id) : null;
      const liveSnap = liveRef ? await transaction.get(liveRef) : null;
      const currentAuthority = liveSnap?.data()?.authority;
      const audio = liveSnap?.data()?.audioAssignment;
      const targetIsPrimary = targetSnap.data().mode === "primary";
      if (targetIsPrimary && currentPrimaries.length === 0 && currentAuthority?.deviceId === deviceId) return;
      const nextEpoch = currentAuthority?.deviceId === deviceId
        ? Number(currentAuthority.epoch) || Number(targetSnap.data().authorityEpoch) || 1
        : nextAuthorityEpoch(currentAuthority || { epoch: Math.max(0, ...devices.map(device => Number(device.authorityEpoch) || 0)) });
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
        transaction.set(liveRef, {
          tournamentId: activeTournament.id,
          ...(revoke ? { audioAssignment: { ...revokeAudio(audio, activeTournament.id, liveSnap.data()?.gameState, getDeviceId()), updatedAt: serverTimestamp() } } : {}),
          authority: {
            deviceId,
            epoch: nextEpoch,
            tournamentId: activeTournament.id,
            assignedAt: serverTimestamp(),
          },
        }, { merge: true });
      }
    });
  };

  const changeMode = async (deviceId, mode) => {
    if (!adminAllowed) return;
    await runTransaction(db, async tx => {
      const actorSnap = await tx.get(doc(db, "devices", getDeviceId()));
      if (!authorizedAdmin(actorSnap.data(), auth.currentUser?.uid)) throw new Error("Admin authorization changed.");
      const activeSnap = await tx.get(doc(db, ...ACTIVE_TOURNAMENT_DOC));
      if ((activeSnap.data()?.tournamentId || null) !== (activeTournament?.id || null)) throw new Error("Active tournament changed.");
      const ref = doc(db, "devices", deviceId);
      const snap = await tx.get(ref);
      const liveRef = activeTournament?.id ? tournamentLiveDoc(activeTournament.id) : null;
      const liveSnap = liveRef ? await tx.get(liveRef) : null;
      if (!snap.exists()) throw new Error("Device no longer registered.");
      const audio = liveSnap?.data()?.audioAssignment;
      if (revokeOnModeChange(audio, deviceId, mode)) {
        tx.set(liveRef, { audioAssignment: { ...revokeAudio(audio, activeTournament.id, liveSnap.data()?.gameState, getDeviceId()), updatedAt: serverTimestamp() } }, { merge: true });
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
  const updateRole = async (deviceId, newRole) => {
    if (!adminAllowed) return;
    try {
      await updateDoc(doc(db, "devices", deviceId), {
        role: newRole
      });
    } catch (err) {
      console.error("Failed to update role", err);
    }
  };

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

  return (
    <div style={{ padding: 20 }}>
      <h2>Admin Device Monitor</h2>
      {syncStatus !== "connected" && (
        <div className="admin-sync-status" role="status">
          {syncStatus === "error"
            ? "Device synchronization unavailable. Showing the last received list."
            : "Showing cached device data while reconnecting."}
        </div>
      )}

      <section className="audio-admin-panel" aria-label="Audio assignment">
        <h3>Match audio output</h3>
        <p>{!liveData ? "Awaiting server confirmation — audio status unverified." : assigned ? "🔊 " + (audioDevice.nickName || audioDevice.systemName || audioDevice.id) : "🔇 All devices muted"}</p>
        {assigned && !isOnline(audioDevice.lastHeartbeat) && <p role="status">Selected device heartbeat is stale. Playback/connectivity cannot be verified.</p>}
        {assigned && <p>Playback initialization must be confirmed locally on the selected device. Bluetooth connection is managed by the operating system.</p>}
        <p>During a network interruption the previous device may finish a short announcement. Confirm its speaker is silent before transferring audio.</p>
        {!audioScope(liveData?.gameState) && <p>Select a match on the Primary before enabling audio.</p>}
        <button disabled={!audioControlsReady} onClick={() => changeAudio(null)}>🔇 Disable All Audio</button>
        {audioBusy && <p role="status">Updating audio assignment…</p>}
        {audioMessage && <p role="status">{audioMessage}</p>}
        {!adminAllowed && <p>Only a server-confirmed Admin device may change settings.</p>}
      </section>
      <div className="admin-device-table">
      <table border="1" cellPadding="10">
        <thead>
          <tr>
            <th>Device Info</th>
            <th>Status</th>
            <th>Role Control</th>
            <th>Mode Control</th><th>Audio</th>
          </tr>
        </thead>
        <tbody>
          {devices.map(device => (
            <tr key={device.id}>
              <td>
                <div style={{ marginTop: 6 }}>
                  
                    {editingId !== device.id ? (
                      <>
                        <div style={{ fontWeight: "bold" }}>
                          {device.nickName || "— No Nickname —"}
                        </div>

                        <div style={{ fontSize: 12, opacity: 0.7 }}>
                          {device.systemName}
                        </div>

                        <button disabled={!adminAllowed} onClick={() => startEditNick(device)}>
                          ✏️ Edit
                        </button>
                      </>
                    ) : (
                      <>
                        <input
                          value={tempNick}
                          onChange={(e) => setTempNick(e.target.value)}
                        />

                        <button disabled={!adminAllowed} onClick={() => saveNickName(device.id)}>Save</button>
                        <button onClick={cancelEditNick}>Cancel</button>
                      </>
                    )}
                  
                </div>
              </td>

              <td>
                {isOnline(device.lastHeartbeat)
                  ? "🟢 Online"
                  : "🔴 Offline"}
              </td>

              <td>
                <span className={`role-badge ${device.role}`}>
                  {device.role.toUpperCase()}
                </span>
                <div style={{ marginTop: 6 }}>
                  <button disabled={!adminAllowed} onClick={() => updateRole(device.id, "admin")}>
                    Admin
                  </button>{" "}
                  <button disabled={!adminAllowed} onClick={() => updateRole(device.id, "referee")}>
                    Referee
                  </button>{" "}
                  <button disabled={!adminAllowed} onClick={() => updateRole(device.id, "helper")}>
                    Helper
                  </button>
                </div>
              </td>
              
              
              <td>
                <span className={`mode-badge ${device.mode}`}>
                  {device.mode.toUpperCase()}
                </span>
                <div style={{ marginTop: 6 }}>
                  <button disabled={!adminAllowed} onClick={() => setPrimary(device.id)}>
                    Set Primary
                  </button>
                  <button disabled={!adminAllowed} onClick={() => setActive(device.id)}>
                    Set Active
                  </button>
                  <button disabled={!adminAllowed} onClick={() => setStandby(device.id)}>
                    Set Standby
                  </button>
                  <button disabled={!adminAllowed} onClick={() => setProjector(device.id)}>
                    Set Projector
                  </button>
                </div>
              </td>
              <td>
                <strong>{assigned && audioDevice.id === device.id ? "🔊 ON" : liveData ? "🔇 OFF" : "Unverified"}</strong>
                <div><button disabled={!audioControlsReady || (!audioEligible(device, liveData?.authority, activeTournament?.id) || !audioScope(liveData?.gameState))} onClick={() => changeAudio(assigned && audioDevice.id === device.id ? null : device.id)}>
                  {assigned && audioDevice.id === device.id ? "Disable Audio" : "Enable Audio"}
                </button></div>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}

export default AdminPanel;
