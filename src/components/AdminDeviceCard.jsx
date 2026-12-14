import UiIcon from "./UiIcon";

const modeNames = { primary: "Primary", active: "Active", standby: "Standby", projector: "Projector" };
const formatTime = value => {
  const date = value?.toDate?.() || (typeof value === "number" ? new Date(value) : null);
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString() : "Not recorded";
};

// Display only: the calling AdminPanel retains all transaction and authorization checks.
export default function AdminDeviceCard({
  device, ready, recentHeartbeat, authority, tournamentId, editing, nickname,
  onNicknameChange, onEdit, onSave, onCancel, onPrimary, onActive, onStandby, onProjector,
}) {
  const d = device;
  const title = d.nickName || d.systemName || "Device";
  const mode = modeNames[d.mode] || "Unverified mode";
  const isPrimary = d.mode === "primary";
  const isProjector = d.mode === "projector";
  const referee = d.permissions?.includes("referee");
  const canAssignPrimary = ready && Boolean(tournamentId) && referee;
  // Even a matching assignment can need trusted revalidation after external
  // account changes. Keep that existing action in details rather than removing it.
  const currentPrimary = Boolean(isPrimary && referee && authority?.deviceId === d.id &&
    authority.tournamentId === tournamentId && d.authorityTournamentId === tournamentId &&
    Number(authority.epoch) === Number(d.authorityEpoch));
  const icon = /(?:^|[\s·])mobile$/i.test(d.systemName || "") ? "mobile" :
    /(?:^|[\s·])desktop$/i.test(d.systemName || "") ? "monitor" : "device";

  return <article className={`admin-device-card device-card${currentPrimary ? " current-primary" : ""}`}>
    <div className="admin-card-head">
      <div className="device-identity"><span className="device-icon"><UiIcon name={icon} /></span>
        <div><h3>{title}</h3>{d.nickName && d.systemName && d.nickName !== d.systemName && <p className="device-system">{d.systemName}</p>}</div>
      </div>
      <span className={`admin-mode mode-${modeNames[d.mode] ? d.mode : "unknown"}`}>{currentPrimary ? "Current Primary" : mode}</span>
    </div>
    <dl className="device-facts">
      <div><dt>Account roles</dt><dd>{d.permissions?.join(", ") || "Not verified / legacy"}</dd></div>
      <div><dt>Heartbeat</dt><dd className={`device-heartbeat${recentHeartbeat ? " recent" : ""}`}><span className="device-status-dot" aria-hidden="true" />{recentHeartbeat ? "Recent heartbeat" : "Offline / unverified"}</dd></div>
    </dl>
    {isPrimary && <p className={`device-pull-status${d.requiresManualPull ? " pull-required" : ""}`}>{d.requiresManualPull ? "Mandatory Pull required" : "Pull confirmation recorded"}{!currentPrimary && " · Verify assignment"}</p>}
    <div className="device-action-group">
      <h4>Scoring device controls</h4>
      <div className="device-scoring-actions">
        {!currentPrimary &&
          <button className="action-primary" disabled={!canAssignPrimary} onClick={onPrimary}>{isPrimary ? "Reassign Primary" : "Set Primary"}</button>}
        <button className="action-active" disabled={!ready || isPrimary} onClick={onActive}>Set Active</button>
        <button disabled={!ready || isPrimary} onClick={onStandby}>Standby</button>
      </div>
      {!referee && <small>Primary requires an approved Referee account.</small>}
      {referee && !tournamentId && <small>Activate a tournament before assigning Primary.</small>}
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
          <div><dt>Last heartbeat</dt><dd>{formatTime(d.lastHeartbeat)}</dd></div>
          {isPrimary && <div><dt>Authority epoch</dt><dd>{d.authorityEpoch ?? "Not recorded"}</dd></div>}
        </dl>
        {currentPrimary && <button disabled={!canAssignPrimary} onClick={onPrimary}>Revalidate assignment</button>}
      </details>
    </div>
  </article>;
}
