import { useEffect, useRef, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import ScoreboardLayout from "../components/ScoreboardLayout";
import { tournamentLiveDoc, useActiveTournament, useActiveTournamentError } from "../utils/tournament";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import { useMatchAudio } from "../utils/useMatchAudio";
import AudioPlaybackStatus from "../components/AudioPlaybackStatus";
import GuideHelp from "../components/GuideHelp.js";
import { displaySnapshotUpdate, hasDisplayedMatch, liveErrorStatus, readOnlyDescription, readOnlyWaitingMessage, tournamentWaitingMessage } from "../utils/scoreboardView";
import { useUpdateGuard, useNavigationRisk } from "../utils/useUpdateGate";
import { matchNavigationReasons } from "../utils/navigationSafety.js";
import { displayUpdateReason } from "../utils/updateSafety";

export default function ProjectorView({ device, tabGranted, projectorView = true }) {
  const activeTournament = useActiveTournament();
  const tournamentError = useActiveTournamentError();
  return <TournamentProjector key={activeTournament?.id || "none"} activeTournament={activeTournament} tournamentError={tournamentError} device={device} tabGranted={tabGranted} projectorView={projectorView} />;
}

function TournamentProjector({ activeTournament, tournamentError, device, tabGranted, projectorView }) {
  const [game, setGame] = useState(null);
  const [syncStatus, setSyncStatus] = useState("connecting");
  const [authority, setAuthority] = useState(null);
  const latest = useRef(null);
  const audio = useMatchAudio({ tournamentId: activeTournament?.id, device, blocked: tabGranted !== true || (device?.mode !== "projector" && !device?.permissions?.includes("referee")), publicView: true });
  const { receive: receiveAudio, invalidate: invalidateAudio } = audio;
  useUpdateGuard("match", () => displayUpdateReason({ activeTournament, tournamentError, syncStatus: latest.current?.status || syncStatus, game: latest.current?.game ?? game,
    audioBusy: Boolean(globalThis.speechSynthesis?.speaking || globalThis.speechSynthesis?.pending) }));
  useNavigationRisk("display", () => matchNavigationReasons({ game: latest.current?.game ?? game }));

  useEffect(() => {
    if (!activeTournament?.id) return undefined;
    const matchRef = tournamentLiveDoc(activeTournament.id, true);
    let closed = false;
    const unsubscribe = onSnapshot(
      matchRef,
      { includeMetadataChanges: true },
      (snap) => {
        if (closed) return;
        receiveAudio(snap, activeTournament.id);
        const update = displaySnapshotUpdate(snap);
        latest.current = update;
        // An authority-only or missing confirmed document is normal before
        // match start. A cached miss is not proof that no match exists.
        // Do not use revision alone: the next match can reuse a revision.
        if (update.replace) {
          setGame(update.game);
          setAuthority(update.authority);
        }
        setSyncStatus(update.status);
      },
      (error) => {
        if (closed) return;
        invalidateAudio();
        latest.current = { status: liveErrorStatus(error), game: null };
        console.error("Projector live-match listener failed:", error);
        // Retain last received score. No extra listener or polling.
        setSyncStatus(liveErrorStatus(error));
      },
    );
    return () => { closed = true; invalidateAudio(); unsubscribe(); };
  }, [activeTournament?.id, receiveAudio, invalidateAudio]);

  const restriction = readOnlyDescription(device, projectorView);
  const tournamentMessage = tournamentWaitingMessage(activeTournament, tournamentError, device?.permissions?.includes("admin"));
  const waiting = tournamentMessage || readOnlyWaitingMessage(syncStatus, authority, game);
  const showGame = hasDisplayedMatch(game);

  return (
    <div className="app-root">
      <ActiveTournamentBanner compact />
      <GuideHelp sectionId="projector" label="Display help" />
      <AudioPlaybackStatus audio={audio} />
      <GuideHelp sectionId="projector-audio" label="Audio playback help" />
      <div className="primary-pull-panel info" role="status">
        <strong>{restriction.title}</strong> {restriction.guidance}
      </div>
      {waiting && <div className="projector-sync-status" role={tournamentError || ["error", "permission-denied"].includes(syncStatus) ? "alert" : "status"}>{waiting}</div>}
      {showGame && <ScoreboardLayout
        game={game}
        device={{ mode: "projector" }}
        scoreboardRoute={!projectorView}
        canScore={false}
        isServingPlayer={(team, player) =>
          game.server.team === team &&
          game.players[team][game.server.playerIndex]?.name === player.name
        }
        readOnly={true}
      />}
    </div>
  );
}
