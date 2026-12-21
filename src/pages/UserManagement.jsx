import Message, { feedback } from "../components/Message.js";
import { deviceLabels, deviceDisplayName } from "../utils/deviceModel.js";
import { useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { useEffect, useMemo, useRef, useState } from "react";
import { collection, onSnapshot, query, where, getDocsFromServer } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { auth } from "../firebase/auth";
import { manageAccount } from "../firebase/userManagement";
import { activityLabel, formatActivityDate, latestUserActivity, userDeletionBlock } from "../utils/adminDeletion.js";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { accountChangeBlock, ROLE_CHOICES } from "../utils/accountPolicy";
import { indexDevicesByAccount, mergeUserItems, selectUserItems, sortAssociatedDevices, userStatus } from "../utils/adminSorting.js";
import "./AccountScreens.css";

const roleLabel = roles => roles?.join(" + ") || "None";
const dateLabel = formatActivityDate;
function UserCard({ item, devices, associatedDevices, isOnline, authority, audio, ready, operate, busy, now, live, primary, onDelete, deletionVerified, message, clearMessage }) {
  const [roles, setRoles] = useState(item.account?.roles || ["referee"]);
  const [audit, setAudit] = useState(null);
  const [auditBusy, setAuditBusy] = useState(false);
  useNavigationRisk("draft", () => (item.account && (roles.length !== item.account.roles?.length || roles.some(role => !item.account.roles?.includes(role)))) ? "Unsaved form changes may be lost if you leave." : "");
  const account = item.account, request = item.request;
  const deleted = userStatus(item) === "deleted";
  const pending = !account && request?.status === "pending";
  const self = item.uid === auth.currentUser?.uid;
  const associated = sortAssociatedDevices(associatedDevices, isOnline);
  const block = disabled => accountChangeBlock({ actorUid: auth.currentUser?.uid, uid: item.uid, previous: account, roles, disabled, devices, authority, audio });
  const roleBlock = block(account?.disabled === true);
  const deleteBlock = userDeletionBlock({ item, actorUid: auth.currentUser?.uid, devices: associated, live, primary, verified: ready && deletionVerified });
  async function history() {
    setAuditBusy(true); setAudit(null);
    try { const rows = await getDocsFromServer(query(collection(db, "accountManagementAudit"), where("uid", "==", item.uid))); setAudit(rows.docs.map(s => s.data()).sort((a,b) => b.at?.toMillis() - a.at?.toMillis())); }
    catch { setAudit("Unable to load account history."); }
    finally { setAuditBusy(false); }
  }
  function perform(action, disabled = false) {
    if (action === "reject" && !window.confirm("Reject this registration? The account will remain without application access.")) return;
    if (action !== "reject" && roles.includes("admin") && !account?.roles?.includes("admin") && !window.confirm("Grant Admin privileges? This account will be able to manage tournaments, devices and other accounts. Another enabled Admin can later remove Admin access from a combined Admin + Referee account without removing Referee access.")) return;
    if (action === "update" && !window.confirm(disabled ? "Disable application access for this account? Local recovery records will be preserved." : "Confirm application authorization change?")) return;
    operate(item.uid, { action, roles, disabled });
  }
  return <article className="admin-device-card">
    <div className="admin-card-head"><h3>{account?.displayName || request?.displayName || "Existing account"}</h3><span className="admin-pill">{deleted ? "Deleted" : account ? account.disabled ? "Disabled" : "Enabled" : request?.status}</span></div>
    <p>{account?.email || request?.email || "Email not recorded (legacy)"}</p><small>UID: {item.uid}</small>
    <p>Roles: {roleLabel(account?.roles)} · Devices: {associated.length}</p>
    <p>Last recorded activity: {activityLabel(latestUserActivity(associated), now)}<br />Account created: {dateLabel(account?.createdAt)}</p>
    <p>Requested: {dateLabel(request?.requestedAt || account?.requestedAt)}<br />Approved: {dateLabel(account?.approvedAt)}{request?.status === "rejected" && <><br />Rejected: {dateLabel(request.reviewedAt)} by {request.reviewedBy}</>}</p>
    {!deleted && Number.isInteger(account?.deviceRegistry?.open) && <p>Open device registrations: {account.deviceRegistry.open}</p>}
    {deleted && <p>Deleted: {dateLabel(account?.deletedAt || request?.deletedAt)}</p>}
    {!deleted && (pending || account) && !self && <><label>Application roles<select value={roleLabel(roles)} disabled={!ready || busy} onChange={e => { setRoles(e.target.value.split(" + ")); clearMessage?.(item.uid); }}>{!ROLE_CHOICES.some(r => roleLabel(r) === roleLabel(roles)) && <option>{roleLabel(roles)}</option>}{ROLE_CHOICES.map(r => <option key={roleLabel(r)}>{roleLabel(r)}</option>)}</select></label>
      {roleBlock && <Message>{roleBlock}</Message>}{account && block(!account.disabled) && block(!account.disabled) !== roleBlock && <Message>{block(!account.disabled)}</Message>}
      <div className="admin-actions">{pending ? <><button disabled={!ready || busy || !!roleBlock} onClick={() => perform("approve")}>Approve</button><button disabled={!ready || busy} onClick={() => perform("reject")}>Reject</button></> : <><button disabled={!ready || busy || !!roleBlock} onClick={() => perform("update", account.disabled === true)}>Save roles</button><button disabled={!ready || busy || !!block(!account.disabled)} title={block(!account.disabled)} onClick={() => perform("update", !account.disabled)}>{account.disabled ? "Enable access" : "Disable access"}</button></>}</div>
      {account?.roles?.includes("admin") && <small>Another enabled Admin may change Admin + Referee to Referee. Admin accounts cannot be disabled or deleted here.</small>}</>}
    {!deleted && onDelete && <div className="device-action-group"><button className="action-delete" disabled={!ready || busy || !!deleteBlock} onClick={() => onDelete(item, associated)}>Delete User</button>{deleteBlock && <Message>{deleteBlock}</Message>}</div>}
    {self && <Message>Your own authorization cannot be changed here.</Message>}
    <details><summary>Associated devices ({associated.length})</summary>{associated.length === 0 ? <p>No registered devices.</p> : <ul>{associated.map(d => { const labels = deviceLabels(d); return <li key={d.id}>{deviceDisplayName(d)} · {d.mode} · {deleted || d.deleted ? "Deleted" : d.retired ? "Retired" : isOnline(d.lastHeartbeat) ? "Recent heartbeat" : "Stale / missing heartbeat (connectivity unverified)"} · {dateLabel(d.lastHeartbeat)}{d.id === authority?.deviceId ? " · Primary owner" : ""}{d.id === audio?.deviceId ? " · Audio output" : ""}<br /><small>{labels.system && <>{labels.system} · </>}{labels.raw && <>Model: {labels.raw} · </>}{d.id}</small></li>; })}</ul>}</details>
    <button disabled={!ready || auditBusy} onClick={history}>View account authorization history</button>{typeof audit === "string" ? <Message>{audit}</Message> : audit && <ul>{audit.length === 0 && <li>No recorded authorization changes.</li>}{audit.map((a,i) => <li key={i}>{dateLabel(a.at)} · {a.action} · {roleLabel(a.previousRoles)} → {roleLabel(a.roles)} · {a.disabled ? "Disabled" : "Enabled"} · Admin {a.actorUid}</li>)}</ul>}
    {message && <Message severity={message.severity}>{message.text}</Message>}
  </article>;
}
export default function UserManagement({ accountDirectory, devices, isOnline, authority, audio, ready, onChanged, now, live, primary, onDelete, deletionVerified, deletionMessage }) {
  const { accounts, verified: accountsVerified, error: accountError, retry: retryAccounts } = accountDirectory;
  const [requests, setRequests] = useState(null);
  const [requestsVerified, setRequestsVerified] = useState(false);
  const [filter, setFilter] = useState("all"), [role, setRole] = useState("all"), [search, setSearch] = useState("");
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    const stop = onSnapshot(collection(db, "userRegistrationRequests"), { includeMetadataChanges: true }, snap => {
      if (!active) return;
      const confirmed = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
      setRequestsVerified(confirmed);
      if (confirmed) setRequests(snap.docs.map(s => ({ ...s.data(), uid: s.id })));
    }, () => { if (active) { setRequestsVerified(false); setMessage(feedback("Unable to load server-confirmed registration requests. Retry when connected.")); } });
    return () => { active = false; stop(); };
  }, [attempt]);
  async function operate(uid, operation) {
    return protectUpdateOperation("account management", async () => {
    if (lock.current) return;
    if (!ready || !accountsVerified || !requestsVerified) { setMessage(feedback("Wait for verified account and assignment information before managing access.", "error", uid)); return; }
    lock.current = true; setBusy(true); setMessage("");
    try { setMessage(feedback(await manageAccount(db, auth.currentUser?.uid, uid, operation), "success", uid)); }
    catch (error) { setMessage(feedback(operationErrorMessage(error, "manage the account"), "error", uid)); }
    finally { try { await onChanged?.(); } finally { lock.current = false; setBusy(false); } }

    });
  }
  const devicesByAccount = useMemo(() => indexDevicesByAccount(devices), [devices]);
  const items = useMemo(() => mergeUserItems(accounts, requests), [accounts, requests]);
  const filtered = selectUserItems(items, { devicesByAccount, isOnline, statusFilter: filter, role, search });
  const confirmed = ready && accountsVerified && requestsVerified;
  return <section className="user-management"><h2>User Management</h2><p>Share the application login page with new users. They register and verify their email, then you approve access here. Account roles are separate from device modes.</p>
    <div className="admin-metrics">{[["Approved", accounts?.length || 0], ...["enabled","disabled","pending","rejected","deleted"].map(s => [s, items.filter(i => userStatus(i) === s).length])].map(([label,count]) => <div key={label}><small>{label}</small><strong>{count}</strong></div>)}</div>
    {!accountsVerified || !requestsVerified ? <p role="alert">{accountError === "permission-denied" ? "Permission denied loading approved accounts." : accountError ? "Unable to load approved accounts." : "Waiting for server-confirmed user information."} <button onClick={() => { if (!accountsVerified) retryAccounts(); if (!requestsVerified) { setRequestsVerified(false); setAttempt(n => n + 1); } }}>Retry</button></p> : null}
    {message && !message.target && <Message severity={message.severity}>{message.text}</Message>}
    {message?.target && !filtered.some(i => i.uid === message.target) && <Message severity={message.severity}>{message.text}</Message>}
    {deletionMessage && !filtered.some(i => i.uid === deletionMessage.target) && <Message severity={deletionMessage.severity}>{deletionMessage.text}</Message>}
    <div className="admin-filters">
      <label>Search users<input placeholder="Name, email or UID" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label>Account status<select value={filter} onChange={e => setFilter(e.target.value)}>{[["all","All non-deleted"],["pending","Pending"],["enabled","Enabled"],["disabled","Disabled"],["rejected","Rejected"],["deleted","Deleted"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Application role<select value={role} onChange={e => setRole(e.target.value)}>{[["all","All roles"],["admin","Admin"],["referee","Referee"],["viewer","Viewer"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <div className="admin-device-grid">{filtered.map(i => <UserCard key={i.uid + roleLabel(i.account?.roles) + userStatus(i)} item={i} devices={devices} associatedDevices={devicesByAccount.get(i.uid) || []} isOnline={isOnline} authority={authority} audio={audio} ready={confirmed} operate={operate} busy={busy} now={now} live={live} primary={primary} onDelete={onDelete} deletionVerified={deletionVerified} message={message?.target === i.uid ? message : deletionMessage?.target === i.uid ? deletionMessage : null} clearMessage={uid => setMessage(current => current?.target === uid ? "" : current)} />)}</div>{accounts && requests && !filtered.length && <p>No matching accounts.</p>}
  </section>;
}
