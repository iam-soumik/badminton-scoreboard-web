import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";

// One server-confirmed collection watch per authorized Admin Panel visit.
// User Management consumes this same state instead of subscribing a second time.
export function useAdminAccounts(ownerUid) {
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  if (snapshot && snapshot.ownerUid !== ownerUid) setSnapshot(null);
  useEffect(() => {
    if (!ownerUid) return;
    let active = true;
    const stop = onSnapshot(collection(db, "appUsers"), { includeMetadataChanges: true }, snap => {
      if (!active) return;
      const verified = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
      setSnapshot(previous => ({ ownerUid, attempt, verified, error: null,
        accounts: verified ? snap.docs.map(record => ({ ...record.data(), uid: record.id })) :
          previous?.ownerUid === ownerUid && previous.attempt === attempt ? previous.accounts : null,
      }));
    }, error => {
      if (active) setSnapshot({ ownerUid, attempt, accounts: null, verified: false, error: error.code || "error" });
    });
    return () => { active = false; stop(); };
  }, [ownerUid, attempt]);
  // A stale response or a change of Admin identity must not expose old account
  // data, even during the render before React cleans up the previous effect.
  const current = ownerUid && snapshot?.ownerUid === ownerUid && snapshot.attempt === attempt ? snapshot : null;
  return { accounts: current?.accounts ?? null, verified: current?.verified === true, error: current?.error ?? null,
    retry: () => setAttempt(value => value + 1) };
}
