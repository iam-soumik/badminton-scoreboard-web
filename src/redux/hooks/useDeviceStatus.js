import { useEffect, useState, useRef } from "react";
import { db } from "../../firebase/firebase";
import { auth } from "../../firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { buildSystemName, getDeviceInfo } from "../../utils/device";
import { registerApprovedDevice, startDeviceBootstrap } from "../../utils/deviceRegistration";

export function useDeviceStatus({ uid, roles, deviceId, attempt, tabGranted }) {
  const [state, setState] = useState({ status: "initializing", device: null });
  const latest = useRef(state);
  const lock = useRef(null);
  useEffect(() => { lock.current = tabGranted; }, [tabGranted]);
  useEffect(() => {
    if (!uid || !deviceId || !roles.length) return;
    const stillAuthenticated = () => auth.currentUser?.uid === uid;
    return startDeviceBootstrap({ uid, deviceId, onState: next => { latest.current = next; setState(next); },
      register: async (active, onRegistering) => registerApprovedDevice({ db, uid, roles, deviceId,
        systemName: buildSystemName(await getDeviceInfo()), isCurrent: () => active() && stillAuthenticated(), onRegistering, refreshExisting: () => lock.current === true }),
      subscribe: (next, error) => onSnapshot(doc(db, "devices", deviceId), { includeMetadataChanges: true },
        snap => { if (stillAuthenticated()) next(snap); }, error),
      onError: (code, status) => { if (import.meta.env.DEV) console.error("Device initialization:", status, code); },
    });
  }, [uid, roles, deviceId, attempt]);
  return { ...state, committedState: state, readLatest: () => latest.current };
}
