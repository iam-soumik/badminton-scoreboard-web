import Message from "./Message.js";
import { assignedPrimaryGuidance, hasPendingPrimaryPull } from "./PrimaryHandoverGuidance.js";
import { deviceLabels } from "../utils/deviceModel.js";
import UiIcon from "./UiIcon";
import DeviceAccountIdentity from "./DeviceAccountIdentity";
import { resolveDeviceAccount } from "../utils/deviceAccountIdentity";
import { activityLabel, formatActivityDate } from "../utils/adminDeletion.js";
import { deviceActivityMillis, isConfirmedPrimaryDevice } from "../utils/adminSorting.js";

const modeNames = { primary: "Primary", active: "Active", standby: "Standby", projector: "Projector" };
// Display only: the calling AdminPanel retains all transaction and authorization checks.
export default function AdminDeviceCard({
  device, accountIdentity = resolveDeviceAccount(device), ready, recentHeartbeat, authority, tournamentId, editing, nickname,
  onNicknameChange, onEdit, onSave, onCancel, onPrimary, onActive, onStandby, onProjector, now, onDelete, deleteBlock, message, onGoToScoreboard,
}) {
  const d = device;
  const deleted = d.deleted === true || accountIdentity?.deleted === true;
  const retired = d.retired === true;
  const { title, model, system, raw } = deviceLabels(d);
  const mode = modeNames[d.mode] || "Unverified mode";
  const isPrimary = d.mode === "primary";
  const pullPending = hasPendingPrimaryPull(d, tournamentId);
  const isProjector = d.mode === "projector";
  const referee = accountIdentity?.confirmed && !accountIdentity.disabled && !accountIdentity.deleted && accountIdentity.roles?.includes("referee");
  const canAssignPrimary = ready && Boolean(tournamentId) && referee;
  // Even a matching assignment can need trusted revalidation after external
  // account changes. Keep that existing action in details rather than removing it.
  const currentPrimary = isConfirmedPrimaryDevice(d, authority, tournamentId, accountIdentity);
  const icon = /(?:^|[\s·])mobile$/i.test(d.systemName || "") ? "mobile" :
    /(?:^|[\s·])desktop$/i.test(d.systemName || "") ? "monitor" : "device";

  return <article className={`admin-device-card device-card${currentPrimary ? " current-primary" : ""}`}>
    <div className="admin-card-head">
      <div className="device-identity"><span className="device-icon"><UiIcon name={icon} /></span>
        <div><h3>{title}</h3>{model && <p className="device-model">{model}</p>}{system && <p className="device-system">{system}</p>}{raw && <p className="device-model-code">Model: {raw}</p>}</div>
      </div>
      <span className={`admin-mode mode-${modeNames[d.mode] ? d.mode : "unknown"}`}>{deleted ? "Deleted" : retired ? "Retired" : currentPrimary ? "Current Primary" : mode}</span>
    </div>
    <DeviceAccountIdentity identity={accountIdentity} />
    <dl className="device-facts">
      <div><dt>{accountIdentity?.roles ? "Account roles" : "Registered roles"}</dt><dd>{(accountIdentity?.roles ?? d.permissions)?.join(", ") || "Not verified / legacy"}</dd>
        {accountIdentity?.roles && (accountIdentity.roles.length !== (d.permissions?.length || 0) || accountIdentity.roles.some(role => !d.permissions?.includes(role))) && <small>Device roles: {d.permissions?.join(", ") || "Not recorded"}</small>}</div>
      <div><dt>Heartbeat</dt><dd className={`device-heartbeat${recentHeartbeat && !retired && !deleted ? " recent" : ""}`}><span className="device-status-dot" aria-hidden="true" />{retired || deleted ? "Registration closed" : recentHeartbeat ? "Recent heartbeat" : "Offline / unverified (heartbeat only; connectivity not verified)"}</dd></div>
      <div><dt>Last recorded activity</dt><dd>{activityLabel(deviceActivityMillis(d), now)}</dd></div>
    </dl>
    {deleted ? <div role="status"><p>Registration revoked. Previous mode: {mode}.</p>{d.deletedAt && <p>Deleted: {formatActivityDate(d.deletedAt)}</p>}<small>Device ID: {d.id}<br />Account ID: {d.userId || "Not recorded"}</small></div> : <>
    {retired ? <div className="device-action-group"><p>Registration retired on {formatActivityDate(d.retiredAt)}. Recovery records retained; assignment unavailable.</p><small>Device ID: {d.id}</small></div> : <>
    {isPrimary && (pullPending ? <Message><strong>Mandatory Pull required.</strong> {assignedPrimaryGuidance}{!currentPrimary && " Verify assignment."}
      {onGoToScoreboard && <button type="button" className="utility-btn handover-action" onClick={onGoToScoreboard}>Go to Scoreboard</button>}</Message>
      : <p role="status" className="device-pull-status">Pull confirmation recorded{!currentPrimary && " · Verify assignment"}</p>)}
    <div className="device-action-group">
      <h4>Scoring device controls</h4>{!ready && <Message>Wait for verified device information and any current Admin operation to finish.</Message>}{isPrimary && <Message>Transfer Primary authority to another approved Referee before changing this device mode.</Message>}
      <div className="device-scoring-actions">
        {!currentPrimary &&
          <button className="action-primary" disabled={!canAssignPrimary} onClick={onPrimary}>{isPrimary ? "Reassign Primary" : "Set Primary"}</button>}
        <button className="action-active" disabled={!ready || isPrimary} onClick={onActive}>Set Active</button>
        <button disabled={!ready || isPrimary} onClick={onStandby}>Standby</button>
      </div>
      {!referee && <Message>{!accountIdentity?.confirmed ? "Verify the device owner in the account directory before assigning Primary." : "Primary requires an approved Referee account with enabled access."}</Message>}
      {referee && !tournamentId && <Message>Activate a tournament before assigning Primary.</Message>}
    </div>
    <div className="device-action-group projector-action">
      <h4><UiIcon name="monitor" /> Display assignment</h4>
      <div className="admin-actions">
        {isProjector ? <span className="projector-current"><UiIcon name="check" /> Assigned as Projector</span> :
          <button className="action-projector" disabled={!ready || isPrimary} onClick={onProjector}>Assign as Projector</button>}
      </div>
    </div>
    <div className="device-secondary">
      {editing ? <div className="admin-actions nickname-actions">
        <input aria-label="Nickname" value={nickname} onChange={e => onNicknameChange(e.target.value)} />
        <button disabled={!ready} onClick={onSave}>Save</button><button onClick={onCancel}>Cancel</button>
      </div> : <button className="device-edit" disabled={!ready} onClick={onEdit}>Edit nickname</button>}
      <details>
        <summary>Device details</summary>
        <dl className="device-details">
          <div><dt>Device ID</dt><dd>{d.id}</dd></div>
          <div><dt>Account ID</dt><dd>{d.userId || "Not recorded"}</dd></div>
          <div><dt>Last heartbeat</dt><dd>{formatActivityDate(d.lastHeartbeat)}</dd></div>
          {isPrimary && <div><dt>Authority epoch</dt><dd>{d.authorityEpoch ?? "Not recorded"}</dd></div>}
        </dl>
        {currentPrimary && <button disabled={!canAssignPrimary} onClick={onPrimary}>Revalidate assignment</button>}
      </details>
    </div>
    </>}
    {onDelete && <div className="device-action-group"><button className="action-delete" disabled={!ready || !!deleteBlock} onClick={onDelete}>Delete Device</button>{deleteBlock && <Message>{deleteBlock}</Message>}</div>}
    </>}
    {message && <Message severity={message.severity}>{message.text}</Message>}
  </article>;
}
