import Message from "./Message.js";
import { deviceLabels } from "../utils/deviceModel.js";
import { audioDeviceName } from "../utils/audioPanelState";
import { resolveDeviceAccount } from "../utils/deviceAccountIdentity";
import DeviceAccountIdentity from "./DeviceAccountIdentity";
import { sortAudioRows } from "../utils/adminSorting.js";

import GuideHelp from "./GuideHelp.js";

export default function AdminAudioSection({ state, isOnline, onChange, message, accountsByUid }) {
  const { verified, assigned, assignment, owner, rows, canDisable, controlsReasons, assignmentReasons } = state;
  const normalReasons = new Set(["No active tournament selected. Activate a tournament first.", "Waiting for active tournament confirmation.", "Audio assignment is in progress.", "Select a match in Primary Prematch after completing mandatory Pull and confirmation, then wait for the preparation to synchronize."]);
  const hasSafetyRestriction = assignmentReasons.some(reason => !normalReasons.has(reason));
  const sortedRows = sortAudioRows(rows, { assignedDeviceId: verified && assigned ? owner?.id : null, isOnline });
  return <section className="admin-device-card admin-audio-section"><h2>Match audio</h2><GuideHelp sectionId="admin-audio" label="Audio assignment help" />
    <p className="audio-owner" role="status">{!verified ? "Audio assignment is not server verified." : assigned ? `Output assigned to ${audioDeviceName(owner)} (last server verification)` : assignment?.deviceId ? `Recorded assignment: ${owner ? audioDeviceName(owner) : assignment.deviceId}. Verify eligibility before relying on playback.` : "No device assigned at last verification - audio muted by default."}</p>
    <p>Choose one eligible device, open its Scoreboard or Projector display, and select Initialize Audio (or Test Audio if already initialized). Confirm the previous speaker has stopped before transferring. Playback initialization is local; this panel cannot verify audible output. The server checks account authorization and authority again when assigning.</p>
    {assignmentReasons.length > 0 && <Message severity={hasSafetyRestriction ? "error" : "info"} className="audio-reasons"><strong>Assignment unavailable</strong><ul>{assignmentReasons.map(reason => <li key={reason}>{reason}{reason.startsWith("Select a match in Primary Prematch") && " Open Scoreboard on the assigned Primary device."}</li>)}</ul></Message>}
    <button type="button" disabled={!canDisable} onClick={() => onChange(null)}>Disable all audio</button>
    {message && !message.target && <Message severity={message.severity}>{message.text}</Message>}
    {rows.length === 0 && <p>No registered devices available.</p>}
    {sortedRows.map(({ device, eligible, reasons, canAssign, pullRequired }) => {
      const id = `audio-reason-${device.id}`;
      const { title, model, system, raw } = deviceLabels(device, device.id || "Unknown device");
      const targetReasons = reasons.filter(reason => !assignmentReasons.includes(reason));
      return <div key={device.id} className="admin-audio-row"><div className="audio-device-info" id={id}>
        <strong>{title}</strong> <span className={`admin-mode mode-${device.mode}`}>{device.mode}</span>
        {model && <p className="device-model">{model}</p>}{system && <p className="device-system">{system}</p>}{raw && <p className="device-model-code">Model: {raw}</p>}
        <DeviceAccountIdentity identity={resolveDeviceAccount(device, accountsByUid)} />
        <div className="audio-device-status">{eligible ? verified ? "Eligible device mode and authority" : "Potentially eligible — awaiting server confirmation" : "Not eligible for audio"}{verified && assigned && owner?.id === device.id ? " · Assigned output" : ""}</div>
        {targetReasons.map(reason => <Message key={reason}>{reason}</Message>)}
        {eligible && assignmentReasons.length > 0 && <Message severity={hasSafetyRestriction ? "error" : "info"}>{controlsReasons.length ? "Resolve the assignment restrictions above." : "Prepare and synchronize a match first."}</Message>}
        {pullRequired && <Message>Complete mandatory Pull and operator confirmation on this Primary before playback. Open Scoreboard, select Pull Latest Match State, review and select Confirm Restored State.</Message>}
        {!isOnline(device.lastHeartbeat) && <p className="audio-warning">Heartbeat stale or unavailable; playback cannot be verified. Check the device connection. Idle, paused and Projector devices may have older heartbeats.{eligible && " This does not block assignment."}</p>}
      </div><button type="button" disabled={!canAssign} aria-describedby={id} onClick={() => onChange(device.id)}>Assign audio</button>{message?.target === device.id && <Message severity={message.severity} className="ui-action-feedback">{message.text}</Message>}</div>;
    })}
    {message?.target && !rows.some(row => row.device.id === message.target) && <Message severity={message.severity}>{message.text}</Message>}
  </section>;
}
