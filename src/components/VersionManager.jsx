import Message, { feedback } from "./Message.js";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { APP_BUILD, formatBuild, validBuild } from "../utils/appVersion.js";
import { createVersionChecker, confirmUpdate, UPDATE_INTERVAL_MS } from "../utils/versionChecker.js";
import { updateGate } from "../utils/useUpdateGate.js";
import { inspectRecoveryForUpdate } from "../utils/durableRecovery.js";
import { VersionContext } from "../utils/versionContext.js";
import GuideHelp from "./GuideHelp.js";

export function VersionNotice({ candidate, current, dismissed, assetError, reason, busy, message, onUpdate, onDismiss }) {
  const visible = (candidate && candidate.buildId !== dismissed) || assetError;
  if (!visible) return null;
  return <aside className="version-notice" aria-label="Application update" role="status">
    <div><strong className={!candidate && assetError ? "ui-message--error" : ""}>{candidate ? "Application update available" : "An application asset could not load"}</strong>
      <span>{candidate ? `Current ${formatBuild(current)} · Available ${formatBuild(candidate)}` : "Keep this session open. Retry the verified application only when safe."}</span>
      <GuideHelp sectionId="safe-updates" label="Safe update help" />
    </div><div className="version-notice-actions">
      <button type="button" disabled={Boolean(reason) || busy} onClick={onUpdate}>{busy ? "Verifying…" : candidate ? "Update now" : "Retry application"}</button>
      <button type="button" disabled={busy} onClick={onDismiss}>Later</button>
      {reason && <Message severity={reason === "Checking durable local recovery." ? "info" : "error"} className="ui-action-feedback">{reason}</Message>}
      {message && message !== reason && <Message className="ui-action-feedback">{message}</Message>}
    </div>
  </aside>;
}

export default function VersionManager({ children }) {
  const [state, setState] = useState({ status: "idle", candidate: null });
  const [dismissed, setDismissed] = useState(null);
  const [assetError, setAssetError] = useState(false);
  const [manualMessage, setManualMessage] = useState("");
  const [localCheck, setLocalCheck] = useState({ build: null, reason: "Checking durable local recovery…" });
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);
  const [actionMessage, setActionMessage] = useState("");
  const [recheck, setRecheck] = useState(0);
  const gateReason = useSyncExternalStore(updateGate.subscribe, updateGate.reason, () => "Update safety is not verified.");
  const enabled = validBuild(APP_BUILD);
  const baseUrl = typeof window === "undefined" ? "http://localhost/" : new URL(import.meta.env.BASE_URL, window.location.origin).href;
  const checker = useMemo(() => createVersionChecker({ current: APP_BUILD, baseUrl, online: () => navigator.onLine, publish: setState }), [baseUrl]);
  const candidateId = state.candidate?.buildId || (assetError ? "asset-error" : null);
  useEffect(() => {
    if (!enabled) return;
    const check = () => { if (document.visibilityState === "visible") void checker.check(); };
    const online = () => { updateGate.notify(); check(); };
    const offline = () => { updateGate.notify(); };
    const preload = event => { event.preventDefault(); setAssetError(true); void checker.check(); };
    const speech = () => updateGate.notify();
    check();
    document.addEventListener("visibilitychange", check); window.addEventListener("focus", check);
    window.addEventListener("online", online); window.addEventListener("offline", offline);
    window.addEventListener("vite:preloadError", preload);
    // Speech events aren't consistently exposed by browsers; final safety also
    // reads speechSynthesis synchronously, independent of these local events.
    window.addEventListener("focus", speech);
    const timer = setInterval(() => { updateGate.notify(); check(); }, UPDATE_INTERVAL_MS);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check);
      window.removeEventListener("online", online); window.removeEventListener("offline", offline); window.removeEventListener("vite:preloadError", preload); window.removeEventListener("focus", speech); };
  }, [checker, enabled]);
  useEffect(() => {
    if (!candidateId || gateReason) return;
    let closed = false;
    inspectRecoveryForUpdate().then(reason => { if (!closed) setLocalCheck({ build: candidateId, reason }); })
      .catch(() => { if (!closed) setLocalCheck({ build: candidateId, reason: "Local recovery storage could not be verified." }); });
    return () => { closed = true; };
  }, [candidateId, gateReason, recheck]);
  async function manualCheck() {
    updateGate.notify(); setRecheck(n => n + 1); setActionMessage("");
    setDismissed(null); setManualMessage(feedback("Checking for updates…", "info"));
    const result = await checker.check({ manual: true });
    setManualMessage(feedback(({ available: "A different deployed build is available.", current: "This build is current.", offline: "Offline — reconnect and try again.", unavailable: "Version check unavailable; the application remains usable.", throttled: "Recently checked. Try again shortly.", development: "Version checks are disabled in development." })[result.status] || "", ["offline", "unavailable"].includes(result.status) ? "error" : result.status === "current" ? "success" : "info"));
  }
  async function updateNow() {
    if (updating.current || !window.confirm("Update this application now? Your current screen will reload. Local recovery records will be preserved.")) return;
    updating.current = true; setBusy(true); setActionMessage("");
    const result = await confirmUpdate({ expected: state.candidate, gate: updateGate.reason, inspectRecovery: inspectRecoveryForUpdate,
      confirmed: true, check: checker.check, allowSame: assetError && !state.candidate,
      navigate: () => { const url = new URL(window.location.href); url.searchParams.set("appUpdate", state.candidate?.buildId || APP_BUILD.buildId); window.location.replace(url.href); } });
    if (!result.updated) { setActionMessage(result.reason); setManualMessage(""); setRecheck(n => n + 1); updating.current = false; setBusy(false); }
  }
  const reason = gateReason || (localCheck.build === candidateId ? localCheck.reason : "Checking durable local recovery…");
  const notice = enabled ? <VersionNotice candidate={state.candidate} current={APP_BUILD} dismissed={dismissed} assetError={assetError}
    reason={reason} busy={busy} message={actionMessage} onUpdate={updateNow} onDismiss={() => { setDismissed(state.candidate?.buildId || null); setAssetError(false); setActionMessage(""); }} /> : null;
  return <VersionContext.Provider value={{ status: state.status, manualMessage, manualCheck, notice }}>
    {children}
  </VersionContext.Provider>;
}
