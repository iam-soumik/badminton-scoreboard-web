import { useState, useEffect } from "react";
import { db } from "./firebase/firebase";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { buildSystemName, getDeviceId, getDeviceInfo } from "./utils/device";
import { useDeviceStatus } from "./redux/hooks/useDeviceStatus";
import ScoreboardScreen from "./pages/ScoreboardScreen";
import ProjectorView from "./pages/ProjectorView";
import MainMenu from "./pages/MainMenu";
import AdminPanel from "./pages/AdminPanel";
import BackButton from "./components/BackButton";
import TopBar from "./components/TopBar";
import { onAuthStateChanged } from "firebase/auth";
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

  const [user, setUser] = useState(null);
  const [deviceReady, setDeviceReady] = useState(false);
  const [screen, setScreen] = useState(() => {
    return localStorage.getItem("currentScreen") || "menu";
  });
  const device = useDeviceStatus(user?.uid);

  /* ✅ Add auth listener */
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });

    return () => unsub();
  }, []);

/* ✅ 1️⃣ Device Register (After Login Ready) */
useEffect(() => {

  if (!user) return;   // 🔥 IMPORTANT

  const deviceId = getDeviceId();
  const deviceRef = doc(db, "devices", deviceId);

  const registerDevice = async () => {
    const snap = await getDoc(deviceRef);

    // If device exists → just refresh heartbeat
    if (snap.exists()) {

      await setDoc(
        deviceRef,
        {
          lastHeartbeat: serverTimestamp(),
        },
        { merge: true }
      );

      console.log("🔁 Device exists, keeping current mode");
      setDeviceReady(true);
      return;
    }

    // 🔥 If device doc missing (like after deletion)
    const info = await getDeviceInfo();
    const systemName = buildSystemName(info);

    await setDoc(deviceRef, {
      deviceId,
      userId: user.uid,
      role: "admin",
      // New devices join as Standby. Primary authority must be explicitly
      // handed over by the Admin panel to prevent two writers after refresh.
      mode: "standby",
      systemName,
      nickName: "",
      createdAt: serverTimestamp(),
      lastHeartbeat: serverTimestamp(),
    });

    console.log("✅ Device recreated as PRIMARY");
    setDeviceReady(true); // 🔥 mark ready AFTER ensure doc exists
  };

  registerDevice();

}, [user]);  // 🔥 DEPEND ON USER

  /* Used for current active screen restorartion even after page reload */
  useEffect(() => {
    localStorage.setItem("currentScreen", screen);
  }, [screen]);

  if (!user) {
    return <LoginScreen />;
  }

  if (!deviceReady) {
    return <div style={{ padding: 40 }}>Initializing device...</div>;
  }

  /* 🧭 Navigation Controller */
  const renderScreen = () => { switch (screen) {

    case "scoreboard":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ScoreboardScreen device={device} />
        </>
      );

    case "admin":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <AdminPanel device={device} />
        </>
      );

    case "projector":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ProjectorView device={device} />
        </>
      );

    case "results":
      return (
        <>
          <TopBar showBack onBack={() => setScreen("menu")} />
          <ResultsScreen />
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
          <MatchCreatorScreen />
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
          <TournamentManagementScreen device={device} />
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
          <MainMenu navigate={setScreen} device={device} />
        </>
      );
  } };
  return <ActiveTournamentProvider key={user.uid}><TournamentDataProvider>{renderScreen()}</TournamentDataProvider></ActiveTournamentProvider>;
}
