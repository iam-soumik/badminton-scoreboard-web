import Message from "./Message.js";
import { audioDeviceName } from "../utils/audioPanelState.js";

export default function LegacyAudioCleanup({ state, busy, onClear, message }) {
  const { verified, assignment, owner, controlsReasons, canDisable } = state;
  return <>
    {verified && typeof assignment?.deviceId === "string" && assignment.deviceId.trim() && (
      <div className="admin-device-card">
        <strong>Legacy audio assignment: {owner ? audioDeviceName(owner) : assignment.deviceId}</strong>
        <p>Clear this record before retiring or deleting the assigned device. Clearing it does not mute any updated device. Older versions may stop playing.</p>
        {controlsReasons.map(reason => <Message key={reason}>{reason}</Message>)}
        <button type="button" disabled={busy || !canDisable} onClick={onClear}>Clear legacy audio assignment</button>
      </div>
    )}
    {message && <Message severity={message.severity}>{message.text}</Message>}
  </>;
}
