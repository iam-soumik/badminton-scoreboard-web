import { useDeviceStatus } from "../redux/hooks/useDeviceStatus";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function MainMenu({ navigate }) {

  const device = useDeviceStatus();

  return (
    <div className="menu-container">

      <div className="menu-card">

        <ActiveTournamentBanner compact />

        <h1 className="menu-title">
          🏸 NASIBPUR BRAHMINPARA
        </h1>

        <p className="menu-subtitle">
          Badminton Tournament Control System
        </p>

        <div className="menu-buttons">

          <button
            className="menu-btn tournament"
            onClick={()=>navigate("tournaments")}
          >
            🏆 Tournament Management
          </button>
          <button
            className="menu-btn teams"
            onClick={()=>navigate("teams")}
          >
            👥 Team Registration
          </button>
          
          <button
            className="menu-btn match"
            onClick={()=>navigate("create-match")}
          >
            🏸 Create Match
          </button>

          <button
            className="menu-btn primary"
            onClick={() => navigate("scoreboard")}
          >
            ▶ Start Scoreboard
          </button>

          <button
            className="menu-btn admin"
            onClick={() => navigate("admin")}
          >
            ⚙ Admin Panel
          </button>

          <button
            className="menu-btn projector"
            onClick={() => navigate("projector")}
          >
            📽 Projector Display
          </button>

          <button
            className="menu-btn results"
            onClick={() => navigate("results")}
          >
            📊 Match Results
          </button>

          <button 
            className="menu-btn history"
            onClick={()=>navigate("match-history")}>
            📜 Match History
          </button>

        </div>

        <div className="menu-device-info">
          <span className={`mode-badge ${device?.mode}`}>
            {device?.mode?.toUpperCase()}
          </span>

          <span className={`role-badge ${device?.role}`}>
            {device?.role?.toUpperCase()}
          </span>
        </div>

      </div>

    </div>
  );
}
