import { useEffect, useState } from "react";
import BackButton from "./BackButton";

export default function TopBar({ showBack, onBack }) {

  const [time, setTime] = useState(new Date());

  /* ⏰ CLOCK */
  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className={`top-bar${showBack ? " has-back" : ""}`}>

      {/* LEFT SIDE */}
      <div className="top-left">
        {showBack && <BackButton onClick={onBack} />}
      </div>

      {/* CENTER TITLE */}
      <div className="tournament-title">
        NASIBPUR BRAHMINPARA BADMINTON TOURNAMENT
      </div>

      {/* RIGHT SIDE CLOCK */}
      <time className="date-time" dateTime={time.toISOString()}>
        <span>{time.toLocaleDateString()}</span>
        <span>{time.toLocaleTimeString()}</span>
      </time>

    </header>
  );
}
