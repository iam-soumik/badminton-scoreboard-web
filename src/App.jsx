import Message, { feedback } from "./components/Message.js";
import { useState, useEffect, useRef, useMemo } from "react";
import { useSelector } from "react-redux";
import { useAppNavigation } from "./utils/useAppNavigation.js";
import { installCriticalUnload } from "./utils/navigationSafety.js";
import { inspectRecoveryForUpdate } from "./utils/durableRecovery.js";
import BackConfirmation from "./components/BackConfirmation.jsx";
import { useRecoveryTabLock } from "./utils/useRecoveryTabLock";
import OfflineRecoveryScreen from "./pages/OfflineRecoveryScreen";
import { db, app } from "./firebase/firebase";
import { doc } from "firebase/firestore";
import { bindDeviceToUser, clearDeviceBinding, getDeviceId } from "./utils/device";
import { useDeviceStatus } from "./redux/hooks/useDeviceStatus";
import ScoreboardScreen from "./pages/ScoreboardScreen";
import ProjectorView from "./pages/ProjectorView";
import MainMenu from "./pages/MainMenu";
import { needsHomeHandoverGuidance } from "./components/PrimaryHandoverGuidance.js";
import AdminPanel from "./pages/AdminPanel";
import TopBar from "./components/TopBar";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { runTransaction, onSnapshot } from "firebase/firestore";
import { resolveRoles, permissionsFor, canOpenScreen } from "./utils/rolePolicy";
import { scoreboardViewFor } from "./utils/scoreboardView";
import { store } from "./redux/store";
import { reset } from "./redux/gameSlice";
import { auth } from "./firebase/auth";
import LoginScreen from "./pages/LoginScreen";
import PendingApprovalScreen from "./pages/PendingApprovalScreen";
import { onboardingStatus, assignmentAfterRevocation, acceptAccountSnapshot, scoringSessionKey } from "./utils/accountPolicy";
import ResultsScreen from "./pages/ResultsScreen";
import TeamRegistrationScreen from "./pages/TeamRegistrationScreen";
import MatchCreatorScreen from "./pages/MatchCreatorScreen";
import TournamentSetupScreen from "./pages/TournamentSetupScreen";
import MatchHistoryScreen from "./pages/MatchHistoryScreen";
import TournamentManagementScreen from "./pages/TournamentManagementScreen";
import { ActiveTournamentProvider } from "./utils/tournament";
import { TournamentDataProvider } from "./utils/useTournamentData";
import ApplicationVersion from "./components/ApplicationVersion";
import { retireDevice } from "./firebase/deviceRetirement.js";
import { verifyLocalRetirement } from "./utils/deviceRetirement.js";
import { useUpdateGuard, useNavigationRisk, protectUpdateOperation, updateGate } from "./utils/useUpdateGate";
import { deviceUpdatePolicy } from "./utils/updateSafety";
import UserGuideScreen from "./pages/UserGuideScreen";
import { GuideAccessContext } from "./utils/guideContext.js";
import { createGuideAccess } from "./utils/guideAccess.js";
import { VersionNoticeOutlet } from "./utils/versionContext.js";

export default function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => installCriticalUnload(window, updateGate), []);
  const [approval, setApproval] = useState(null);
  const roleKey = useRef(null);
  const sessionKey = useRef(null);
  const [approvalAttempt, setApprovalAttempt] = useState(0);
  useUpdateGuard("auth", () => user === null ? (auth.currentUser ? "blocked" : "login") : user && approval?.uid === user.uid && roleKey.current === approval.key && auth.currentUser?.uid === user.uid && permissionsFor(approval.roles).approved ? "authorized" : "blocked");
  useEffect(() => onAuthStateChanged(auth, next => {
    clearDeviceBinding();
    roleKey.current = null;
    sessionKey.current = null;
    setApproval(null);
    store.dispatch(reset());
    setUser(next);
  }), []);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let previous = null, generation = 0, checking = false, followup = false;
    const accountRef = doc(db, "appUsers", user.uid);
    const stillCurrent = () => !cancelled && auth.currentUser?.uid === user.uid;
    const apply = snap => {
      if (!stillCurrent() || !acceptAccountSnapshot({ data: snap.data(), metadata: snap.metadata, previous })) return;
      generation++;
      previous = snap.data() || null;
      const roles = resolveRoles(previous);
      const status = onboardingStatus(previous);
      const refereeRevokedAt = previous?.refereeRevokedAt || null;
      const displayName = typeof previous?.displayName === "string" ? previous.displayName : "";
      const key = user.uid + ":" + roles.join(",") + ":" + status + ":" + (refereeRevokedAt?.seconds ?? "") + ":" + (refereeRevokedAt?.nanoseconds ?? "");
      if (roleKey.current !== key) {
        roleKey.current = key;
        const scoringKey = scoringSessionKey(user.uid, roles, status, refereeRevokedAt);
        if (sessionKey.current !== scoringKey) store.dispatch(reset());
        sessionKey.current = scoringKey;
        setApproval({ uid: user.uid, roles, status, refereeRevokedAt, key, scoringKey, displayName });
      } else {
        setApproval(current => current?.uid === user.uid && current.displayName !== displayName ? { ...current, displayName } : current);
      }
    };
    const fail = error => {
      if (!stillCurrent()) return;
      generation++;
      roleKey.current = null;
      sessionKey.current = null;
      store.dispatch(reset());
      setApproval({ uid: user.uid, roles: [], error: error.message });
    };
    const unsubscribe = onSnapshot(accountRef, { includeMetadataChanges: true }, apply, fail);
    // Reconcile once when returning to an account session or reconnecting.
    // No polling, no additional permanent listener and no document writes. A newer watch
    // update takes precedence over a delayed one-shot response.
    const reconcile = async () => {
      if (!stillCurrent() || !navigator.onLine || !roleKey.current) return;
      if (checking) { followup = true; return; }
      checking = true;
      const started = generation;
      try {
        const snap = await runTransaction(db, tx => tx.get(accountRef), { maxAttempts: 1 });
        if (generation === started) apply(snap);
      } catch (error) {
        if (generation === started && ["permission-denied", "unauthenticated"].includes(error.code)) fail(error);
      } finally {
        checking = false;
        if (followup) { followup = false; void reconcile(); }
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void reconcile(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", reconcile);
    window.addEventListener("online", reconcile);
    return () => { cancelled = true; unsubscribe(); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", reconcile); window.removeEventListener("online", reconcile); };
  }, [user, approvalAttempt]);
  if (user === undefined) return <><VersionNoticeOutlet /><p>Checking authentication...</p></>;
  if (!user) return <><VersionNoticeOutlet /><LoginScreen footer={<ApplicationVersion />} /></>;
  if (approval?.uid !== user.uid) return <><VersionNoticeOutlet /><p>Verifying account approval (connection required). <button onClick={() => setApprovalAttempt(n => n + 1)}>Retry</button> <button onClick={() => protectUpdateOperation("sign out", () => signOut(auth))}>Sign out</button></p></>;
  const permissions = permissionsFor(approval.roles);
  if (!permissions.approved) return <><VersionNoticeOutlet /><PendingApprovalScreen key={user.uid + ":" + approvalAttempt} user={user} approval={approval} retry={() => { roleKey.current = null; setApprovalAttempt(n => n + 1); }} /></>;
  return <DeviceIdentityGate key={approval.scoringKey} user={user} roles={approval.roles} permissions={permissions} refereeRevokedAt={approval.refereeRevokedAt} accountDisplayName={approval.displayName} />;
}

// No device registration, listeners or scoring lock until the authenticated
// browser identity has converged. Cancellation prevents late auth completions
// (including Strict Mode effect replay) from binding another account's ID.
function DeviceIdentityGate(props) {
  const uid = props.user.uid;
  const [attempt, setAttempt] = useState(0);
  const [identity, setIdentity] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && auth.currentUser?.uid === uid;
    queueMicrotask(async () => {
      if (!isCurrent()) return;
      try {
        const id = await bindDeviceToUser(uid, undefined, undefined, app.options.projectId, { signal: controller.signal, isCurrent });
        if (isCurrent()) setIdentity({ id });
      } catch (error) {
        if (isCurrent()) setIdentity({ error: error.message || "Device identity could not be verified. Enable browser storage and retry." });
      }
    });
    return () => controller.abort();
  }, [uid, attempt]);
  if (identity?.id) return <AuthorizedApp {...props} deviceId={identity.id} />;
  return <><VersionNoticeOutlet /><div className="menu-container"><div className="menu-card">
    <h2>{identity?.error ? "Device identity unavailable" : "Verifying browser device..."}</h2>
    <Message severity={identity?.error ? "error" : "info"}>{identity?.error || "Checking the persistent device identity for this account."}</Message>
    {identity?.error && <button className="menu-btn primary" onClick={() => { setIdentity(null); setAttempt(n => n + 1); }}>Retry</button>}
    <button className="menu-btn history" onClick={() => protectUpdateOperation("sign out", () => signOut(auth))}>Sign out</button>
  </div></div></>;
}

function AuthorizedApp({ user, roles, permissions, refereeRevokedAt, accountDisplayName, deviceId }) {
  const [attempt, setAttempt] = useState(0);
  const [retiring, setRetiring] = useState(false);
  const [retireMessage, setRetireMessage] = useState("");
  const retirementLock = useRef(false);
  const retirementMounted = useRef(false);
  useEffect(() => { retirementMounted.current = true; return () => { retirementMounted.current = false; }; }, []);
  const screenKey = "currentScreen:" + JSON.stringify([app.options.projectId, user.uid]);
  const navigation = useAppNavigation(screenKey, next => canOpenScreen(next, permissions));
  const { screen, navigate: setScreen } = navigation;
  const matchStatus = useSelector(state => state.game.matchStatus);
  const [durableRisk, setDurableRisk] = useState("");
  useEffect(() => {
    let active = true;
    inspectRecoveryForUpdate().then(reason => { if (active) setDurableRisk(reason ? "Unresolved local recovery exists on this browser. Resolve it before leaving." : ""); })
      .catch(() => { if (active) setDurableRisk(""); });
    return () => { active = false; };
  }, [screen, matchStatus]);
  const recoveryScope = { projectId: app.options.projectId, userId: user.uid, deviceId };
  const tabGranted = useRecoveryTabLock(recoveryScope);
  const initialization = useDeviceStatus({ uid: user.uid, roles, deviceId, attempt, tabGranted });
  const registeredDevice = initialization.device;
  const deviceReady = initialization.status === "ready";
  const device = useMemo(() => {
    if (registeredDevice?.userId !== user.uid) return null;
    const revokedPrimary = registeredDevice.mode === "primary" && (!permissions.referee || !assignmentAfterRevocation(registeredDevice.authorityClaimedAt, refereeRevokedAt));
    return { ...registeredDevice, ...(revokedPrimary ? { mode: "standby", requiresManualPull: true, manualPullConfirmedEpoch: null } : {}), permissions: roles, role: permissions.admin ? "admin" : permissions.referee ? "referee" : "viewer" };
  }, [registeredDevice, roles, user.uid, permissions.admin, permissions.referee, refereeRevokedAt]);
  useNavigationRisk("device", () => [
    ...(durableRisk ? [durableRisk] : []),
    ...(device?.mode === "primary" && device.requiresManualPull ? ["Primary handover is incomplete. Complete mandatory Pull and confirmation on Scoreboard."] : []),
    ...(device?.mode === "primary" && ["live","paused"].includes(matchStatus) ? [`A match is ${matchStatus}. Leaving does not pause or complete it.`] : []),
  ]);
  const guideAccess = useMemo(() => createGuideAccess(roles, deviceReady ? device?.mode : null), [roles, deviceReady, device?.mode]);
  const [online, setOnline] = useState(navigator.onLine);
  useUpdateGuard("device", () => {
    if (initialization.readLatest() !== initialization.committedState) return { reason: "Device assignment is changing. Wait for confirmation." };
    return deviceUpdatePolicy({ device, deviceReady, tabGranted, screen: canOpenScreen(screen, permissions) ? screen : "menu", online: navigator.onLine });
  });
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  if (!user) {
    return <><VersionNoticeOutlet /><LoginScreen /></>;
  }

  const authorizedView = children => <GuideAccessContext.Provider value={guideAccess}><VersionNoticeOutlet />{initialization.metadataError && <p role="alert">{initialization.metadataError} <button onClick={initialization.retryMetadata}>Retry device role refresh</button></p>}{tabGranted === false && !(screen === "menu" && permissions.referee && needsHomeHandoverGuidance(device)) && !["admin", "teams", "create-match", "tournament-setup", "tournaments"].includes(screen) && (screen !== "scoreboard" || scoreboardViewFor(permissions, "scoreboard") !== "scoring") && <Message>This is a read-only scoring session. Another tab owns this device, or browser locking is unavailable. Close the owning tab and reload this tab to request ownership.</Message>}{children}{navigation.confirmation && <BackConfirmation reasons={navigation.confirmation.reasons} onCancel={navigation.cancel} onConfirm={navigation.confirm} />}</GuideAccessContext.Provider>;
  if (!deviceReady) {
    const status = initialization.status;
    const busy = status === "initializing" || status === "registering";
    const titles = { initializing: "Initializing device...", registering: "Registering device...", "ownership-mismatch": "Device ownership mismatch", "permission-denied": "Permission denied", "connection-failed": "Temporary connection failure", failed: "Device registration failed" };
    if (screen === "guide" && canOpenScreen(screen, permissions)) return authorizedView(<><TopBar showBack onBack={() => setScreen("menu")} /><UserGuideScreen /></>);
    return authorizedView(<div className="menu-container"><div className="menu-card">
      <h2>{!online ? "Device registration requires a connection" : titles[status]}</h2>
      <Message severity={busy ? "info" : "error"}>{initialization.message || "Verifying this browser and its device registration with Firebase."}</Message>
      {!busy && <button className="menu-btn primary" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
      <button className="menu-btn" onClick={() => setScreen("guide")}>How to Use</button>
      <button className="menu-btn history" onClick={() => protectUpdateOperation("sign out", () => signOut(auth))}>Sign out</button>
      {!online && permissions.referee && <OfflineRecoveryScreen scope={recoveryScope} />}
    </div></div>);
  }

  async function retireCurrentRegistration() {
    if (retirementLock.current || screen !== "menu" || !deviceReady || !device?._serverVerified || device.mode !== "standby" || tabGranted !== true || !online) return;
    const block = updateGate.reason();
    if (block) { setRetireMessage(feedback(block)); return; }
    if (!window.confirm("Retire this device registration? This checks the local recovery store and permanently closes this registration. No local recovery records will be discarded. Use another device to continue application access.")) return;
    retirementLock.current = true; setRetiring(true); setRetireMessage("");
    try {
      await protectUpdateOperation("device retirement", () => retireDevice(db, {
        uid: user.uid, deviceId, verifyLocal: () => verifyLocalRetirement(recoveryScope),
        isCurrent: () => retirementMounted.current && auth.currentUser?.uid === user.uid && getDeviceId() === deviceId && tabGranted === true
      }));
      setRetireMessage(feedback("Registration retired. Sign out or close this browser.", "success"));
    } catch (error) {
      setRetireMessage(feedback(error.code === "permission-denied" ? "Retirement rejected by the server. Verify assignment removal and ask the Admin to finish the handover and the assigned Primary referee to complete mandatory Pull and confirmation on Scoreboard before retrying." : error.message || "Device retirement failed."));
    } finally { retirementLock.current = false; setRetiring(false); }
  }
  if (retiring) return authorizedView(<div className="menu-container"><div className="menu-card" role="status"><h2>Verifying retirement...</h2><p>Checking local recovery and server authority. Do not close this page.</p></div></div>);
  /* 🧭 Navigation Controller */
  const renderScreen = () => {
    if (tabGranted !== true && ["teams", "create-match", "tournament-setup", "tournaments"].includes(screen)) {
      return <><TopBar showBack onBack={() => setScreen("menu")} /><main className="menu-container"><Message>Management changes require the owning tab. Close the owning tab and reload to request device ownership.</Message></main></>;
    }
    switch (canOpenScreen(screen, permissions) ? screen : "menu") {

    case "guide":
      return <><TopBar showBack onBack={() => setScreen("menu")} /><UserGuideScreen /></>;

    case "local-recovery":
      return <><TopBar showBack onBack={() => setScreen("menu")} /><OfflineRecoveryScreen scope={recoveryScope} canDiscard={tabGranted} online={online} /></>;

    case "scoreboard":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          {scoreboardViewFor(permissions, "scoreboard") === "scoring" ? <ScoreboardScreen device={device} recoveryScope={recoveryScope} tabGranted={tabGranted} /> : <ProjectorView device={device} recoveryScope={recoveryScope} tabGranted={tabGranted} projectorView={false} />}
        </>
      );

    case "admin":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <AdminPanel device={device} navigate={setScreen} tabGranted={tabGranted} permissions={permissions} />
        </>
      );

    case "projector":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ProjectorView device={device} recoveryScope={recoveryScope} tabGranted={tabGranted} />
        </>
      );

    case "results":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ResultsScreen publicView={!permissions.history} />
        </>
      );

    case "teams":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <TeamRegistrationScreen navigate={setScreen} permissions={permissions} />
        </>
      );

    case "create-match":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <MatchCreatorScreen canDelete={permissions.admin} />
        </>
      );

    case "tournament-setup":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <TournamentSetupScreen recoveryScope={recoveryScope} tabGranted={tabGranted} />
        </>
      );

    case "tournaments":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <TournamentManagementScreen device={device} permissions={permissions} recoveryScope={recoveryScope} tabGranted={tabGranted} />
        </>
      );

    case "match-history":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <MatchHistoryScreen />
        </>
      );

    default:
      return (
        <>
          <TopBar />
          <MainMenu navigate={setScreen} tabGranted={tabGranted} device={device} permissions={permissions} user={user} roles={roles} accountDisplayName={accountDisplayName} onRetire={retireCurrentRegistration} retireMessage={retireMessage} retirementReady={device?._serverVerified && device.mode === "standby" && tabGranted === true && online} footer={<ApplicationVersion />} />
        </>
      );
  } };
  return authorizedView(<ActiveTournamentProvider key={user.uid}><TournamentDataProvider>{renderScreen()}</TournamentDataProvider></ActiveTournamentProvider>);
}
