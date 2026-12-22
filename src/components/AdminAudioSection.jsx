import Message from "./Message.js";
import { deviceLabels } from "../utils/deviceModel.js";
import { audioDeviceName } from "../utils/audioPanelState";
import { resolveDeviceAccount } from "../utils/deviceAccountIdentity";
import DeviceAccountIdentity from "./DeviceAccountIdentity";
import { sortAudioRows } from "../utils/adminSorting.js";
import GuideHelp from "./GuideHelp.js";

export default function AdminAudioSection({ state, isOnline, onChange, message, accountsByUid }) {
  const { verified, assignment, owner, rows, canDisable, controlsReasons } = state;
  const sortedRows = sortAudioRows(rows, { assignedDeviceId: verified ? assignment?.deviceId : null, isOnline });
  return <section className="admin-device-card admin-audio-section">
    <h2>Device audio</h2><GuideHelp sectionId="admin-audio" label="Device audio help" />
    <p>Audio defaults to OFF. On the intended device, open Scoreboard or Projector Display to enable audio, choose a voice, activate browser audio and Test Audio. Keep only the intended speaker audible. Local preferences and physical playback cannot be verified remotely.</p>
    {!verified && <p role="status">Legacy assignment status is not server verified. Refresh match status before clearing an old assignment.</p>}
    {verified && assignment?.deviceId && <div className="admin-audio-row">
      <div><strong>Legacy audio assignment: {owner ? audioDeviceName(owner) : assignment.deviceId}</strong>
        <p>Not required for playback on the updated application. Clear this record before retiring or deleting the assigned device. Older builds may stop playing; this action does not mute updated devices.</p>
        {controlsReasons.map(reason => <Message key={reason}>{reason}</Message>)}
      </div>
      <button type="button" disabled={!canDisable} onClick={() => onChange(null)}>Clear legacy audio assignment</button>
    </div>}
    {message && <Message severity={message.severity}>{message.text}</Message>}
    {rows.length === 0 && <p>No registered devices available.</p>}
    {sortedRows.map(({ device, pullRequired }) => {
      const { title, model, system, raw } = deviceLabels(device, device.id || "Unknown device");
      return <div key={device.id} className="admin-audio-row"><div className="audio-device-info" id={`audio-reason-${device.id}`}>
        <strong>{title}</strong> <span className={`admin-mode mode-${device.mode}`}>{device.mode}</span>
        {model && <p className="device-model">{model}</p>}{system && <p className="device-system">{system}</p>}{raw && <p className="device-model-code">Model: {raw}</p>}
        <DeviceAccountIdentity identity={resolveDeviceAccount(device, accountsByUid)} />
        <p>{device.mode === "standby" ? "Passive Standby: open Projector Display for announcements." : "Audio preference is controlled locally."}</p>
        {pullRequired && <Message>Complete mandatory Pull and confirmation on this Primary in Scoreboard before scoring or match playback.</Message>}
        {!isOnline(device.lastHeartbeat) && <p className="audio-warning">Heartbeat stale or unavailable; playback cannot be verified. Check the device connection.</p>}
      </div></div>;
    })}
  </section>;
}
