import { useState, useEffect, useRef, useMemo } from "react";
import { useRecoveryTabLock } from "./utils/useRecoveryTabLock";
import OfflineRecoveryScreen from "./pages/OfflineRecoveryScreen";
import { db, app } from "./firebase/firebase";
import { doc } from "firebase/firestore";
import { bindDeviceToUser, clearDeviceBinding, getDeviceId } from "./utils/device";
import { useDeviceStatus } from "./redux/hooks/useDeviceStatus";
import ScoreboardScreen from "./pages/ScoreboardScreen";
import ProjectorView from "./pages/ProjectorView";
import MainMenu from "./pages/MainMenu";
import AdminPanel from "./pages/AdminPanel";
import TopBar from "./components/TopBar";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { onSnapshot } from "firebase/firestore";
import { resolveRoles, permissionsFor, canOpenScreen } from "./utils/rolePolicy";
import { store } from "./redux/store";
import { reset } from "./redux/gameSlice";
import { auth } from "./firebase/auth";
import LoginScreen from "./pages/LoginScreen";
import ResultsScreen from "./pages/ResultsScreen";
import TeamRegistrationScreen from "./pages/TeamRegistrationScreen";
import MatchCreatorScreen from "./pages/MatchCreatorScreen";
import TournamentSetupScreen from "./pages/TournamentSetupScreen";
import MatchHistoryScreen from "./pages/MatchHistoryScreen";
import TournamentManagementScreen from "./pages/TournamentManagementScreen";
import { ActiveTournamentProvider } from "./utils/tournament";
import { TournamentDataProvider } from "./utils/useTournamentData";

export default function App() {
  const [user, setUser] = useState(undefined);
  const [approval, setApproval] = useState(null);
  const roleKey = useRef(null);
  useEffect(() => onAuthStateChanged(auth, next => {
    if (next) bindDeviceToUser(next.uid, localStorage, () => crypto.randomUUID(), app.options.projectId);
    else clearDeviceBinding();
    roleKey.current = null;
    setApproval(null);
    store.dispatch(reset());
    setUser(next);
  }), []);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const unsubscribe = onSnapshot(doc(db, "appUsers", user.uid), { includeMetadataChanges: true }, snap => {
      if (cancelled || auth.currentUser?.uid !== user.uid) return;
      if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
        const roles = resolveRoles(snap.data());
        const key = user.uid + ":" + roles.join(",");
        if (roleKey.current !== key) {
          roleKey.current = key;
          store.dispatch(reset());
          setApproval({ uid: user.uid, roles });
        }
      }
    }, error => {
      if (!cancelled && auth.currentUser?.uid === user.uid) {
        roleKey.current = null;
        store.dispatch(reset());
        setApproval({ uid: user.uid, roles: [], error: error.message });
      }
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [user]);
  if (user === undefined) return <p>Checking authentication...</p>;
  if (!user) return <LoginScreen />;
  if (approval?.uid !== user.uid) return <p>Verifying account approval (connection required). <button onClick={() => signOut(auth)}>Sign out</button></p>;
  const permissions = permissionsFor(approval.roles);
  if (!permissions.approved) return <div role="alert">Account not approved. Contact the tournament administrator. {approval.error}<button onClick={() => signOut(auth)}>Sign out</button></div>;
  return <AuthorizedApp key={user.uid + ":" + approval.roles.join(",")} user={user} roles={approval.roles} permissions={permissions} />;
}

function AuthorizedApp({ user, roles, permissions }) {
  const [attempt, setAttempt] = useState(0);
  const screenKey = "currentScreen:" + JSON.stringify([app.options.projectId, user.uid]);
  const [screen, setScreen] = useState(() => {
    return localStorage.getItem(screenKey) || "menu";
  });
  const deviceId = getDeviceId();
  const recoveryScope = { projectId: app.options.projectId, userId: user.uid, deviceId };
  const tabGranted = useRecoveryTabLock(recoveryScope);
  const initialization = useDeviceStatus({ uid: user.uid, roles, deviceId, attempt, tabGranted });
  const registeredDevice = initialization.device;
  const deviceReady = initialization.status === "ready";
  const device = useMemo(() => registeredDevice?.userId === user.uid ? { ...registeredDevice, permissions: roles, role: permissions.admin ? "admin" : permissions.referee ? "referee" : "viewer" } : null, [registeredDevice, roles, user.uid, permissions.admin, permissions.referee]);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  /* Restore only the current project/account screen. */
  useEffect(() => {
    localStorage.setItem(screenKey, screen);
  }, [screen, screenKey]);

  if (!user) {
    return <LoginScreen />;
  }

  if (!deviceReady) {
    const status = initialization.status;
    const busy = status === "initializing" || status === "registering";
    const titles = { initializing: "Initializing device...", registering: "Registering device...", "ownership-mismatch": "Device ownership mismatch", "permission-denied": "Permission denied", "connection-failed": "Temporary connection failure", failed: "Device registration failed" };
    return <div className="menu-container"><div className="menu-card" role={busy ? "status" : "alert"}>
      <h2>{!online ? "Device registration requires a connection" : titles[status]}</h2>
      <p>{initialization.message || "Verifying this browser and its device registration with Firebase."}</p>
      {!busy && <button className="menu-btn primary" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
      <button className="menu-btn history" onClick={() => signOut(auth)}>Sign out</button>
      {!online && permissions.referee && <OfflineRecoveryScreen scope={recoveryScope} />}
    </div></div>;
  }

  /* 🧭 Navigation Controller */
  const renderScreen = () => { switch (canOpenScreen(screen, permissions) ? screen : "menu") {

    case "local-recovery":
      return <><TopBar showBack onBack={() => setScreen("menu")} /><OfflineRecoveryScreen scope={recoveryScope} canDiscard={tabGranted} online={online} /></>;

    case "scoreboard":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          {permissions.referee ? <ScoreboardScreen device={device} recoveryScope={recoveryScope} tabGranted={tabGranted} /> : <ProjectorView device={device} tabGranted={tabGranted} />}
        </>
      );

    case "admin":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <AdminPanel device={device} navigate={setScreen} tabGranted={tabGranted} />
        </>
      );

    case "projector":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ProjectorView device={device} tabGranted={tabGranted} />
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
          <TeamRegistrationScreen navigate={setScreen} />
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
          <TournamentSetupScreen />
        </>
      );

    case "tournaments":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <TournamentManagementScreen device={device} recoveryScope={recoveryScope} tabGranted={tabGranted} />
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
          <MainMenu navigate={setScreen} device={device} permissions={permissions} />
        </>
      );
  } };
  return <ActiveTournamentProvider key={user.uid}><TournamentDataProvider>{renderScreen()}</TournamentDataProvider></ActiveTournamentProvider>;
}
