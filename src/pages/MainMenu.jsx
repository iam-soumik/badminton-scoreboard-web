import { signOut } from "firebase/auth";
import { auth } from "../firebase/auth";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import { canOpenScreen } from "../utils/rolePolicy";
const entries = [
  ["tournaments", "Tournament Management", "tournament"], ["teams", "Team Registration", "teams"],
  ["create-match", "Create Match", "match"], ["scoreboard", "Scoreboard", "primary"],
  ["admin", "Admin Panel", "admin"], ["projector", "Projector Display", "projector"],
  ["results", "Match Results", "results"], ["match-history", "Match History", "history"],
  ["local-recovery", "Local Recovery", "history"],
];
export default function MainMenu({ navigate, device, permissions }) {
  return <div className="menu-container"><div className="menu-card">
    <ActiveTournamentBanner compact />
    <h1 className="menu-title">NASIBPUR BRAHMINPARA</h1>
    <p className="menu-subtitle">Badminton Tournament Control System</p>
    <div className="menu-buttons">{entries.filter(([screen]) => canOpenScreen(screen, permissions)).map(([screen, label, style]) =>
      <button key={screen} className={"menu-btn " + style} onClick={() => navigate(screen)}>{label}</button>)}</div>
    <div className="menu-device-info">
      <span className={"mode-badge " + device?.mode}>{device?.mode?.toUpperCase()}</span>
      <span className="role-badge">{[permissions.admin && "ADMIN", permissions.referee && "REFEREE", !permissions.history && "VIEWER"].filter(Boolean).join(" / ")}</span>
    </div>
    <button className="menu-btn history" onClick={() => { if (window.confirm("Sign out? Local recovery records remain on this device.")) signOut(auth); }}>Sign out</button>
  </div></div>;
}
