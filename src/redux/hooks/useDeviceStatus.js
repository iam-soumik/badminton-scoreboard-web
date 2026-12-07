import { useEffect, useState } from "react";
import { db } from "../../firebase/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { getDeviceId } from "../../utils/device";

export function useDeviceStatus(userId) {
  const [device, setDevice] = useState(null);

  useEffect(() => {
    if (!userId) return undefined;
    const deviceId = getDeviceId();
    const ref = doc(db, "devices", deviceId);

    const unsub = onSnapshot(ref, { includeMetadataChanges: true }, snap => {
      if (snap.exists()) {
        setDevice({ uid: userId, data: { ...snap.data(), _serverVerified: !snap.metadata.fromCache && !snap.metadata.hasPendingWrites } });
      } else setDevice(null);
    }, () => setDevice(current => current?.uid === userId ? { ...current, data: { ...current.data, _serverVerified: false } } : null));

    return () => unsub();
  }, [userId]);

  return userId && device?.uid === userId ? device.data : null;
}
