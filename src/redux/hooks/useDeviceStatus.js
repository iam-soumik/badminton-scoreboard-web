import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { db } from "../../firebase/firebase";
import { auth } from "../../firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { getDeviceInfo } from "../../utils/device";
import { registerApprovedDevice, startDeviceBootstrap } from "../../utils/deviceRegistration";

export function useDeviceStatus({ uid, roles, deviceId, attempt, tabGranted }) {
  const [state, setState] = useState({ status: "initializing", device: null });
  const latest = useRef(state);
  const lock = useRef(null);
  const currentRoles = useRef(roles);
  const refreshed = useRef(null);
  const [metadataError,setMetadataError] = useState("");
  const [metadataRetry,setMetadataRetry] = useState(0);
  useLayoutEffect(() => { currentRoles.current = roles; }, [roles]);
  useEffect(() => { lock.current = tabGranted; }, [tabGranted]);
  useEffect(() => {
    if (!uid || !deviceId || !currentRoles.current.length || tabGranted === null) return;
    refreshed.current = null;
    const stillAuthenticated = () => auth.currentUser?.uid === uid;
    return startDeviceBootstrap({ uid, deviceId, onState: next => { latest.current = next; setState(next); },
      register: async (active, onRegistering) => registerApprovedDevice({ db, uid, roles: currentRoles.current, deviceId,
        deviceInfo: getDeviceInfo(), isCurrent: () => active() && stillAuthenticated(), onRegistering, refreshExisting: () => lock.current === true, allowMetadataRefresh: () => lock.current === true }),
      subscribe: (next, error) => onSnapshot(doc(db, "devices", deviceId), { includeMetadataChanges: true },
        snap => { if (stillAuthenticated()) next(snap); }, error),
      onError: (code, status) => { if (import.meta.env.DEV) console.error("Device initialization:", status, code); },
    });
  }, [uid, deviceId, attempt, tabGranted]);
  useEffect(() => {
    // A confirmed additive role change must not restart an active scoring
    // screen or the existing device subscription. Refresh metadata once.
    if (state.status !== "ready" || tabGranted !== true) return;
    const registered = latest.current.device;
    const recorded = registered?.permissions || [];
    if (recorded.length === roles.length && roles.every(role => recorded.includes(role))) { refreshed.current = null; return; }
    const key = roles.join(",") + ":" + metadataRetry;
    if (refreshed.current === key) return;
    refreshed.current = key;
    let active = true;
    const expectedRoles = roles.join(",");
    registerApprovedDevice({ db, uid, roles, deviceId, systemName: registered?.systemName,
      refreshExisting: () => false, isCurrent: () => active && auth.currentUser?.uid === uid && currentRoles.current.join(",") === expectedRoles })
      .then(() => { if (active) setMetadataError(""); })
      .catch(() => { if (active) setMetadataError("The account role changed, but device role metadata could not be refreshed. Reconnect and retry; authority is still server-checked."); });
    return () => { active = false; };
  }, [uid, deviceId, roles, state.status, metadataRetry, tabGranted]);
  const metadataMatches = state.device?.permissions?.length === roles.length && roles.every(role => state.device.permissions.includes(role));
  return { ...state, committedState: state, readLatest: () => latest.current, metadataError: metadataMatches ? "" : metadataError, retryMetadata: () => { refreshed.current = null; setMetadataRetry(n=>n+1); } };
}
