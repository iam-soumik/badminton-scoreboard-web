import { useEffect, useState, useRef } from "react";

import { onSnapshot } from "firebase/firestore";
import ScoreboardLayout from "../components/ScoreboardLayout";
import { tournamentLiveDoc, useActiveTournament } from "../utils/tournament";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function ProjectorView() {
  const activeTournament = useActiveTournament();
  return <TournamentProjector key={activeTournament?.id || "none"} activeTournament={activeTournament} />;
}

function TournamentProjector({ activeTournament }) {

  const [game, setGame] = useState(null);
  const [syncStatus, setSyncStatus] = useState("connecting");
  const lastRevisionRef = useRef(null);

  useEffect(() => {
    if (!activeTournament?.id) return undefined;
    const matchRef = tournamentLiveDoc(activeTournament.id);

    const unsubscribe = onSnapshot(
      matchRef,
      (snap) => {
        if (!snap.exists()) {
          setSyncStatus("waiting");
          return;
        }

        const data = snap.data();
        const serverRevision = data.revision ?? 0;

        // Revisions are monotonic during a match, but a new match can start
        // with a different revision sequence. Accept any changed revision so
        // valid undo and new-match states are never rejected.
        if (serverRevision !== lastRevisionRef.current) {
          lastRevisionRef.current = serverRevision;
          if (data.gameState) setGame(data.gameState);
        }

        setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
      },
      (error) => {
        console.error("Projector live-match listener failed:", error);
        // Keep the last successfully received game visible while Firestore
        // reconnects. The listener's SDK-managed retry behavior remains in
        // effect without starting a second polling loop.
        setSyncStatus("error");
      },
    );

    return () => unsubscribe();

  }, [activeTournament?.id]);

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  if (!activeTournament) return <div>Waiting for active tournament...</div>;
  if (!game) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <div>Waiting for match...</div>
        {syncStatus !== "connected" && (
          <div className="projector-sync-status" role="status">
            {syncStatus === "error" ? "Synchronisation unavailable" : "Connecting to live scoreboard"}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="app-root">
      <ActiveTournamentBanner compact />
      {syncStatus !== "connected" && (
        <div className="projector-sync-status" role="status">
          {syncStatus === "error"
            ? "Synchronisation unavailable. Showing last received score."
            : "Showing cached score while reconnecting."}
        </div>
      )}
      <ScoreboardLayout
        game={game}
        device={{ mode: "projector" }}
        canScore={false}
        isServingPlayer={(team, player) =>
          game.server.team === team &&
          game.players[team][game.server.playerIndex]?.name === player.name
        }
        readOnly={true}
      />
    </div>
  );
}


