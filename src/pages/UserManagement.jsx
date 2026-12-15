import { protectUpdateOperation } from "../utils/useUpdateGate";
import { useEffect, useRef, useState } from "react";
import { collection, onSnapshot, query, where, getDocsFromServer } from "firebase/firestore";
import { db } from "../firebase/firebase";
import { auth } from "../firebase/auth";
import { manageAccount } from "../firebase/userManagement";
import { accountChangeBlock, ROLE_CHOICES } from "../utils/accountPolicy";
import "./AccountScreens.css";

const roleLabel = roles => roles?.join(" + ") || "None";
const dateLabel = value => value?.toDate?.().toLocaleString() || "Not recorded";
function UserCard({ item, devices, isOnline, authority, audio, ready, operate, busy }) {
  const [roles, setRoles] = useState(item.account?.roles || ["referee"]);
  const [audit, setAudit] = useState(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const account = item.account, request = item.request;
  const pending = !account && request?.status === "pending";
  const self = item.uid === auth.currentUser?.uid;
  const associated = devices.filter(d => d.userId === item.uid);
  const block = disabled => accountChangeBlock({ actorUid: auth.currentUser?.uid, uid: item.uid, previous: account, roles, disabled, devices, authority, audio });
  const roleBlock = block(account?.disabled === true);
  async function history() {
    setAuditBusy(true);
    try { const rows = await getDocsFromServer(query(collection(db, "accountManagementAudit"), where("uid", "==", item.uid))); setAudit(rows.docs.map(s => s.data()).sort((a,b) => b.at?.toMillis() - a.at?.toMillis())); }
    catch { setAudit("Unable to load account history."); }
    finally { setAuditBusy(false); }
  }
  function perform(action, disabled = false) {
    if (action === "reject" && !window.confirm("Reject this registration? The account will remain without application access.")) return;
    if (action !== "reject" && roles.includes("admin") && !account?.roles?.includes("admin") && !window.confirm("Grant Admin privileges? This account will be able to manage tournaments, devices and other accounts. Removing Admin access requires trusted provisioning.")) return;
    if (action === "update" && !window.confirm(disabled ? "Disable application access for this account? Local recovery records will be preserved." : "Confirm application authorization change?")) return;
    operate(item.uid, { action, roles, disabled });
  }
  return <article className="admin-device-card">
    <div className="admin-card-head"><h3>{account?.displayName || request?.displayName || "Existing account"}</h3><span className="admin-pill">{account ? account.disabled ? "Disabled" : "Enabled" : request?.status}</span></div>
    <p>{account?.email || request?.email || "Email not recorded (legacy)"}</p><small>UID: {item.uid}</small>
    <p>Roles: {roleLabel(account?.roles)} · Devices: {associated.length}</p>
    <p>Requested: {dateLabel(request?.requestedAt || account?.requestedAt)}<br />Approved: {dateLabel(account?.approvedAt)}{request?.status === "rejected" && <><br />Rejected: {dateLabel(request.reviewedAt)} by {request.reviewedBy}</>}</p>
    {(pending || account) && !self && <><label>Application roles<select value={roleLabel(roles)} disabled={!ready || busy} onChange={e => setRoles(e.target.value.split(" + "))}>{!ROLE_CHOICES.some(r => roleLabel(r) === roleLabel(roles)) && <option>{roleLabel(roles)}</option>}{ROLE_CHOICES.map(r => <option key={roleLabel(r)}>{roleLabel(r)}</option>)}</select></label>
      {roleBlock && <p role="status">{roleBlock}</p>}
      <div className="admin-actions">{pending ? <><button disabled={!ready || busy || !!roleBlock} onClick={() => perform("approve")}>Approve</button><button disabled={!ready || busy} onClick={() => perform("reject")}>Reject</button></> : <><button disabled={!ready || busy || !!roleBlock} onClick={() => perform("update", account.disabled === true)}>Save roles</button><button disabled={!ready || busy || !!block(!account.disabled)} title={block(!account.disabled)} onClick={() => perform("update", !account.disabled)}>{account.disabled ? "Enable access" : "Disable access"}</button></>}</div>
      {account?.roles?.includes("admin") && <small>Admin removal and disabling require trusted provisioning.</small>}</>}
    {self && <p>Your own authorization cannot be changed here.</p>}
    <details><summary>Associated devices ({associated.length})</summary>{associated.length === 0 ? <p>No registered devices.</p> : <ul>{associated.map(d => <li key={d.id}>{d.nickName || d.systemName || "Device"} · {d.mode} · {isOnline(d.lastHeartbeat) ? "Recent heartbeat" : "Offline/unverified"} · {dateLabel(d.lastHeartbeat)}{d.id === authority?.deviceId ? " · Primary owner" : ""}{d.id === audio?.deviceId ? " · Audio output" : ""}<br /><small>{d.id}</small></li>)}</ul>}</details>
    <button disabled={!ready || auditBusy} onClick={history}>View account activity</button>{typeof audit === "string" ? <p>{audit}</p> : audit && <ul>{audit.length === 0 && <li>No recorded authorization changes.</li>}{audit.map((a,i) => <li key={i}>{dateLabel(a.at)} · {a.action} · {roleLabel(a.previousRoles)} → {roleLabel(a.roles)} · {a.disabled ? "Disabled" : "Enabled"} · Admin {a.actorUid}</li>)}</ul>}
  </article>;
}
export default function UserManagement({ accountDirectory, devices, isOnline, authority, audio, ready, onChanged }) {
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
    }, () => { if (active) { setRequestsVerified(false); setMessage("Unable to load server-confirmed registration requests. Retry when connected."); } });
    return () => { active = false; stop(); };
  }, [attempt]);
  async function operate(uid, operation) {
    return protectUpdateOperation("account management", async () => {
    if (lock.current || !ready || !accountsVerified || !requestsVerified) return;
    lock.current = true; setBusy(true); setMessage("");
    try { setMessage(await manageAccount(db, auth.currentUser?.uid, uid, operation)); }
    catch (error) { setMessage(error.code === "permission-denied" ? "Server rejected the operation. Check authority, account status and permissions." : error.message || "Operation failed."); }
    finally { await onChanged?.(); lock.current = false; setBusy(false); }

    });
  }
  const requestMap = new Map((requests || []).map(r => [r.uid, r]));
  const items = (accounts || []).map(a => ({ uid: a.uid, account: a, request: requestMap.get(a.uid) }));
  for (const r of requests || []) if (!items.some(i => i.uid === r.uid)) items.push({ uid: r.uid, request: r });
  const status = i => i.account ? i.account.disabled ? "disabled" : "enabled" : i.request.status;
  const filtered = items.filter(i => (filter === "all" || status(i) === filter) && (role === "all" || i.account?.roles?.includes(role)) && [i.uid,i.account?.displayName,i.account?.email,i.request?.displayName,i.request?.email].join(" ").toLowerCase().includes(search.toLowerCase()));
  const confirmed = ready && accountsVerified && requestsVerified;
  return <section className="user-management"><h2>User Management</h2><p>Share the application login page with new users. They register and verify their email, then you approve access here. Account roles are separate from device modes.</p>
    <div className="admin-metrics">{[["Approved", accounts?.length || 0], ...["enabled","disabled","pending","rejected"].map(s => [s, items.filter(i => status(i) === s).length])].map(([label,count]) => <div key={label}><small>{label}</small><strong>{count}</strong></div>)}</div>
    {!accountsVerified || !requestsVerified ? <p role="status">{accountError === "permission-denied" ? "Permission denied loading approved accounts." : accountError ? "Unable to load approved accounts." : "Waiting for server-confirmed user information."} <button onClick={() => { if (!accountsVerified) retryAccounts(); if (!requestsVerified) { setRequestsVerified(false); setAttempt(n => n + 1); } }}>Retry</button></p> : null}
    {message && <p role="status">{message}</p>}
    <div className="admin-filters">
      <label>Search users<input placeholder="Name, email or UID" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label>Account status<select value={filter} onChange={e => setFilter(e.target.value)}>{[["all","All statuses"],["pending","Pending"],["enabled","Enabled"],["disabled","Disabled"],["rejected","Rejected"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Application role<select value={role} onChange={e => setRole(e.target.value)}>{[["all","All roles"],["admin","Admin"],["referee","Referee"],["viewer","Viewer"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    <div className="admin-device-grid">{filtered.map(i => <UserCard key={i.uid + roleLabel(i.account?.roles) + status(i)} item={i} devices={devices} isOnline={isOnline} authority={authority} audio={audio} ready={confirmed} operate={operate} busy={busy} />)}</div>{accounts && requests && !filtered.length && <p>No matching accounts.</p>}
  </section>;
}
