import Message from "./Message.js";
import { useEffect, useState } from "react";
import { doc, getDocFromServer, getDocsFromServer } from "firebase/firestore";
import { db, app } from "../firebase/firebase";
import { ACTIVE_TOURNAMENT_DOC, tournamentCollection } from "../utils/tournament";
import { APP_BUILD, formatBuild } from "../utils/appVersion.js";
import { canAccessReadiness, overallReadiness, READINESS, validateDeviceReadiness, validateTournamentReadiness } from "../utils/tournamentReadiness.js";
import { createReadinessVerifier } from "../utils/readinessVerification.js";
import { CHECKLIST, loadChecklist, saveChecklist, QUOTA_ESTIMATES, QUOTA_LIMITS } from "../utils/readinessPlanning.js";
import GuideHelp from "./GuideHelp.js";
import { adminAuthoritySignature } from "../utils/adminLiveVerification.js";

const number = value => value == null ? "Unverified" : value.toLocaleString("en-IN");
const statusClass = status => Object.keys(READINESS).find(key => READINESS[key] === status) || "unknown";
const Status = ({ status }) => <span className={`readiness-status readiness-${statusClass(status)}`}>{status}</span>;

// Reuse App's actual authorization. The inner component (including local
// checklist) is unmounted on permission, tournament or verification changes.
export default function TournamentReadiness(props) {
  if (!canAccessReadiness(props.permissions)) return null;
  const t = props.tournament;
  const key = JSON.stringify([props.uid, t?.id, t?.name, t?.teamCount, t?.gameFormat, t?.firstRound, t?._serverVerified, props.canVerify, props.tournamentError, adminAuthoritySignature(props.devices || [])]);
  return <ReadinessContent key={key} {...props} />;
}

function ReadinessContent({ uid, tournament, tournamentError, canVerify, devices, accountsByUid, devicesVerified, refreshLive, navigate, selectTab, now }) {
  const [snapshot, setSnapshot] = useState(null);
  const [verifier] = useState(() => createReadinessVerifier({ publish: setSnapshot }));
  useEffect(() => () => verifier.cancel(), [verifier]);
  const visibleTournament = tournamentError ? undefined : tournament;
  const verifiedSnapshot = canVerify && snapshot?.status === "ready" ? snapshot : null;
  const bracket = validateTournamentReadiness(visibleTournament, verifiedSnapshot);
  const roster = validateDeviceReadiness({ tournament: visibleTournament, snapshot: verifiedSnapshot, devices, devicesVerified, accountsByUid, now });
  const checks = [...bracket.checks, ...roster.checks];
  const scope = { projectId: app.options.projectId, uid, tournamentId: visibleTournament?.id, build: APP_BUILD?.buildId || formatBuild(APP_BUILD) };
  const run = () => verifier.run({ tournamentId: visibleTournament?.id, allowed: canVerify && !tournamentError,
    readCollection: (id, collectionName) => getDocsFromServer(tournamentCollection(id, collectionName)), readLive: refreshLive,
    readPointer: () => getDocFromServer(doc(db, ...ACTIVE_TOURNAMENT_DOC)) });
  const route = target => ["Devices", "Audio", "Users"].includes(target) ? selectTab(target) : navigate(target);
  const metrics = [["Active tournament", visibleTournament?.name ? `${visibleTournament.name}${visibleTournament._serverVerified ? "" : " (unverified)"}` : (visibleTournament === null ? "None" : "Unverified")], ["Scoring format", visibleTournament?.gameFormat ? `${visibleTournament.gameFormat} points${visibleTournament._serverVerified ? "" : " (unverified)"}` : "Unverified"], ["Registered teams", bracket.summary.teamCount == null ? "Unverified" : `${bracket.summary.teamCount}/${visibleTournament.teamCount}`], ["Configured matches", number(bracket.summary.matchCount)], ["Current round", bracket.summary.matchCount == null ? "Unverified" : bracket.summary.round || "No pending configured round"], ["Completed / advanced", number(bracket.summary.completed)], ["Automatic advancements", number(bracket.summary.advanced)], ["Pending matches", number(bracket.summary.pending)], ["Eligible next matches", number(bracket.summary.eligible)], ["Primary", roster.primary?.name || "Unassigned / unverified"], ["Eligible Standby", devicesVerified && accountsByUid ? number(roster.standby.length) : "Unverified"], ["Configured Projectors", devicesVerified && accountsByUid ? number(roster.projectors.length) : "Unverified"]];
  return <section className="readiness-dashboard" aria-label="Tournament Readiness">
    <div className="admin-card-head"><h2>Tournament Readiness</h2><Status status={overallReadiness(checks)} /></div>
    <p>Advisory snapshot, not permission to score or a new scoring lock. Run before play and at safe round boundaries; do not repeatedly refresh live play. Each scan reads teams, matches, compact summaries, permanent results, match state and active pointer; not a tally of billed reads.</p>
    <GuideHelp sectionId="admin-readiness" label="Readiness and quota help" />
    <div className="admin-actions"><button type="button" className="readiness-run" disabled={!canVerify || Boolean(tournamentError) || snapshot?.status === "loading"} onClick={run}>{snapshot?.status === "loading" ? "Checking server state…" : "Run Readiness Check"}</button>
      <span role="status">{snapshot?.lastVerifiedAt != null ? `Last successful server check: ${new Date(snapshot.lastVerifiedAt).toLocaleString()}. ${verifiedSnapshot ? "Point-in-time only." : "Current check unverified."}` : "No successful readiness check for this session."}</span></div>
    {!canVerify && <Message>A verified Admin device, active tournament and server-confirmed device roster are required for the explicit scan. Reconnect or select the tournament safely.</Message>}
    {snapshot?.status === "error" && <p role="alert">Readiness check failed: {snapshot.message} Previous readings cannot establish current readiness.</p>}
    <div className="admin-metrics readiness-metrics">{metrics.map(([title, value]) => <div key={title}><small>{title}</small><strong>{value}</strong></div>)}</div>
    <div className="readiness-checks">{checks.map(item => <article className="admin-device-card readiness-check" key={item.id}><div className="admin-card-head"><h3>{item.label}</h3><Status status={item.status} /></div><p className={item.status === READINESS.blocking || item.status === READINESS.unknown ? "ui-message--error" : item.status === READINESS.warning ? "ui-message--warning" : ""}>{item.detail}</p><small>{item.action}</small>{item.target && <div className="admin-actions"><button type="button" onClick={() => route(item.target)}>Open {({ tournaments: "Tournament Management", teams: "Team Registration", "create-match": "Create Match", "match-history": "Match History" })[item.target] || item.target}</button></div>}</article>)}</div>
    <section className="admin-device-card"><h3>Recorded device availability</h3><p>Assignments are server records. Last heartbeat is not proof of connection; passive Standby and Projector do not need continuous heartbeats.</p>
      {[["Primary", roster.primary ? [roster.primary] : []], ["Eligible Standby", roster.standby], ["Projector", roster.projectors]].map(([title, list]) => <div key={title}><h4>{title}</h4>{list.length ? <ul>{list.map(d => <li key={d.id}><strong>{d.name}</strong> — {d.heartbeat}</li>)}</ul> : <p>No verified eligible device shown.</p>}</div>)}
    </section>
    {visibleTournament?._serverVerified && <ManualChecklist scope={scope} />}
    <QuotaPlanning />
  </section>;
}
function ManualChecklist({ scope }) {
  const [checks, setChecks] = useState(() => loadChecklist({ getItem: key => window.localStorage.getItem(key) }, scope));
  const [error, setError] = useState("");
  function save(data) {
    setChecks(data);
    setError(saveChecklist({ setItem: (key, value) => window.localStorage.setItem(key, value) }, scope, data) ? "" : "Could not save locally. Confirmations remain in this view only.");
  }
  return <section className="admin-device-card"><div className="admin-card-head"><h3>Manual tournament-day checklist</h3><Status status={CHECKLIST.every(([id]) => checks[id]) ? READINESS.ready : READINESS.manual} /></div>
    <p>Confirm only after physically checking. Saved locally for this Admin account, tournament and application build; not shared across devices. Reset and confirm again on tournament day or after changes. This does not prove remote recovery or scoring readiness.</p>
    <p>{CHECKLIST.filter(([id]) => checks[id]).length}/{CHECKLIST.length} manually confirmed</p>
    <div className="readiness-checklist">{CHECKLIST.map(([id, title]) => <label key={id}><input type="checkbox" checked={checks[id] === true} onChange={e => save({ ...checks, [id]: e.target.checked })} />{title}</label>)}</div>
    {error && <p role="alert">{error}</p>}<div className="admin-actions"><button type="button" onClick={() => save({})}>Reset local confirmations</button></div>
  </section>;
}
function QuotaPlanning() {
  return <section className="admin-device-card readiness-quota"><h3>Firestore quota planning</h3><p>Phase 8B estimates only: four essential devices (Primary Referee, passive Standby Referee, Admin, Projector), 15-point best-of-three. Not actual consumption or remaining quota.</p>
    <div className="admin-metrics readiness-metrics">{Object.entries(QUOTA_LIMITS).map(([kind, limit]) => <div key={kind}><small>Daily free document {kind}</small><strong>{number(limit)}</strong></div>)}</div>
    <div className="readiness-estimates">{QUOTA_ESTIMATES.map(row => <div key={row.label}><strong>{row.label}</strong><span>{row.teams} teams · {row.matches} matches</span><strong>{number(row.reads)} estimated reads ({(row.reads / QUOTA_LIMITS.reads * 100).toFixed(1)}%)</strong><progress value={row.reads} max={QUOTA_LIMITS.reads} aria-label={`${row.label} estimated share of daily read allowance`} /></div>)}</div>
    <p>Firestore daily allowance resets around midnight Pacific (approximately 1:30 PM IST in January). Modeled outdoor Jan 1 evening–Jan 2 early morning and semi-indoor Jan 2 evening are separate quota windows if those times hold. Confirm schedule/reset and other project usage. Same-window combined normal estimate is 34,058 reads; combined maximum 62,236 exceeds the daily allowance (conservative sum of separate forecasts).</p>
    <p>Check actual usage in <a href={`https://console.firebase.google.com/project/${encodeURIComponent(app.options.projectId)}/firestore/usage`} target="_blank" rel="noreferrer">Firebase Console → Firestore → Usage</a> if separately authorized by Firebase project IAM. App Admin role does not grant Console access. <a href="https://firebase.google.com/docs/firestore/quotas" target="_blank" rel="noreferrer">Official quota guidance</a>.</p>
    <p>Keep only essential devices, Standby passive, avoid unnecessary Active/spectator sessions and refreshes. Maintain manual scores; never disable security, Pull, acknowledgement or recovery to save quota. If Firestore becomes unavailable, preserve local recovery and follow existing scoring locks; stop cloud play and use manual scoring if recovery or synchronization cannot safely resume.</p>
  </section>;
}
