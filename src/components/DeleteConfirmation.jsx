import { useEffect, useRef } from "react";

// Native modal supplies focus containment and keyboard navigation. No second
// prompt, and Escape is Cancel unless the confirmed transaction is in flight.
export default function DeleteConfirmation({ selection, busy, onCancel, onDelete }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="admin-device-card admin-delete-dialog" aria-labelledby="delete-title" onCancel={event=>{event.preventDefault(); if (!busy) onCancel();}}>
    <h2 id="delete-title">Delete {selection.kind}?</h2>
    <p><strong>{selection.name}</strong><br />{selection.email || "Email not recorded"}</p>
    <p>{selection.details}</p>
    <p>Last recorded activity: {selection.activity}</p>
    <p className="ui-message--warning">{selection.kind === "device" ? "This device registration will be revoked and retained for review. It cannot reuse this registration or receive an assignment." : "Application access for this account and all its devices will be revoked. The Firebase Authentication account will remain."} Historical data and local recovery journals are preserved.</p>
    <div className="admin-actions"><button autoFocus disabled={busy} onClick={onCancel}>Cancel</button><button className="action-delete" disabled={busy} onClick={onDelete}>{busy ? "Deleting..." : "Delete"}</button></div>
  </dialog>;
}
