import { useEffect, useState } from "react";
import { db } from "../firebase/firebase";
import { collection, doc, onSnapshot, updateDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { tournamentLiveDoc, useActiveTournament } from "../utils/tournament";
import { nextAuthorityEpoch } from "../utils/deviceAuthority";
import { getPrimaryHandoverWarning } from "../utils/primaryHandover";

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

function AdminPanel() {
  const [devices, setDevices] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const [editingId, setEditingId] = useState(null);
  const [tempNick, setTempNick] = useState("");
  const [syncStatus, setSyncStatus] = useState("connecting");
  const activeTournament = useActiveTournament();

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
    const currentPrimaries = devices.filter(device => device.mode === "primary" && device.id !== deviceId);
    if (currentPrimaries.length) {
      const message = getPrimaryHandoverWarning({
        hasCurrentPrimary: true,
        currentPrimaryOnline: currentPrimaries.every(device => isOnline(device.lastHeartbeat)),
      });
      if (!window.confirm(message)) return;
    }
    await runTransaction(db, async transaction => {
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
      const targetIsPrimary = targetSnap.data().mode === "primary";
      if (targetIsPrimary && currentPrimaries.length === 0 && currentAuthority?.deviceId === deviceId) return;
      const nextEpoch = currentAuthority?.deviceId === deviceId
        ? Number(currentAuthority.epoch) || Number(targetSnap.data().authorityEpoch) || 1
        : nextAuthorityEpoch(currentAuthority || { epoch: Math.max(0, ...devices.map(device => Number(device.authorityEpoch) || 0)) });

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

  const setActive = async (deviceId) => {
    const activeCount = devices.filter(device =>
      device.mode === "active" || device.mode === "primary"
    ).length;

    if (activeCount >= 2) {
      alert("Maximum 2 active devices allowed.");
      return;
    }

    await updateDoc(doc(db, "devices", deviceId), {
      mode: "active"
    });
  };

  const setStandby = async (deviceId) => {
    await updateDoc(doc(db, "devices", deviceId), {
      mode: "standby"
    });
  };

  const setProjector = async (deviceId) => {
    await updateDoc(doc(db, "devices", deviceId), {
      mode: "projector"
    });
  };
  
  const updateRole = async (deviceId, newRole) => {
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

      <table border="1" cellPadding="10">
        <thead>
          <tr>
            <th>Device Info</th>
            <th>Status</th>
            <th>Role Control</th>
            <th>Mode Control</th>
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

                        <button onClick={() => startEditNick(device)}>
                          ✏️ Edit
                        </button>
                      </>
                    ) : (
                      <>
                        <input
                          value={tempNick}
                          onChange={(e) => setTempNick(e.target.value)}
                        />

                        <button onClick={() => saveNickName(device.id)}>Save</button>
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
                  <button onClick={() => updateRole(device.id, "admin")}>
                    Admin
                  </button>{" "}
                  <button onClick={() => updateRole(device.id, "referee")}>
                    Referee
                  </button>{" "}
                  <button onClick={() => updateRole(device.id, "helper")}>
                    Helper
                  </button>
                </div>
              </td>
              
              
              <td>
                <span className={`mode-badge ${device.mode}`}>
                  {device.mode.toUpperCase()}
                </span>
                <div style={{ marginTop: 6 }}>
                  <button onClick={() => setPrimary(device.id)}>
                    Set Primary
                  </button>
                  <button onClick={() => setActive(device.id)}>
                    Set Active
                  </button>
                  <button onClick={() => setStandby(device.id)}>
                    Set Standby
                  </button>
                  <button onClick={() => setProjector(device.id)}>
                    Set Projector
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default AdminPanel;
