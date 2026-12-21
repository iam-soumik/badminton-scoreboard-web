import { useEffect, useRef } from "react";

export default function BackConfirmation({ reasons, onCancel, onConfirm }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="admin-device-card admin-delete-dialog" aria-labelledby="back-title"
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id="back-title">Go back?</h2>
    <p>Are you sure you want to leave this screen?</p>
    {reasons.length > 0 && <ul className="ui-message--warning">{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    <div className="admin-actions"><button autoFocus onClick={onCancel}>Cancel</button><button onClick={onConfirm}>Go Back</button></div>
  </dialog>;
}
