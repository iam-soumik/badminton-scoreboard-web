import { useDispatch, useSelector } from 'react-redux';
import { addPoint, confirmThirdSetSwap, loadFullState, pauseMatch, reset, resumeMatch, startMatch, startNewMatch, swapPlayers, undo } from '../redux/gameSlice';
import { useEffect, useState, useRef } from 'react';
import { speak } from '../utils/speak';
import { store } from '../redux/store';
import { getDeviceId } from "../utils/device";
import { pushMatchState } from "../firebase/matchSync";

import CenterPanel from '../components/CenterPanel';
import LeftTeamPanel from '../components/LeftTeamPanel';
import RightTeamPanel from '../components/RightTeamPanel';
import SetPopup from '../components/SetPopup';
import { manualTwoWaySync } from '../utils/syncMatchManually'
import { doc, updateDoc, serverTimestamp, getDoc, setDoc, deleteDoc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";

import confirmAction, { buildMatchResultPayload } from '../utils/utility';
import ScoreboardLayout from "../components/ScoreboardLayout";
import { clearLastSetResult } from '../redux/gameSlice';

import MatchHistoryView from '../components/MatchHistoryView';
import { createLatestStateSync } from '../utils/latestStateSync';
import { tournamentLiveDoc, tournamentSubDoc, useActiveTournament } from "../utils/tournament";
import { getLegacyResultDocumentId, getResultDocumentId, getResultKey, getTournamentMatchIdentity } from "../utils/resultIdentity";
import { isLeaseFresh } from "../utils/deviceAuthority";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";

export default function ScoreboardScreen({ device }) {

  const dispatch = useDispatch();
  const game = useSelector(state => state.game);
  const activeTournament = useActiveTournament();

  const [setPopup, setSetPopup] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [showHistory,setShowHistory] = useState(false);
  const [swapPopup,setSwapPopup] = useState(false);
  const [syncStatus, setSyncStatus] = useState("synced");
  const [resultSyncStatus, setResultSyncStatus] = useState("none");
  const prevServerRef = useRef(game.server);
  const savedResultKeyRef = useRef(null);
  const resultWritePromiseRef = useRef(null);
  const matchSyncRef = useRef(null);
  const resultOperationRef = useRef(0);
  const pendingResultDeleteRef = useRef(null);
  const authorityRef = useRef(null);

  if (!matchSyncRef.current || matchSyncRef.current.tournamentId !== activeTournament?.id) {
    const sync = createLatestStateSync({
      write: async (state) => {
        const acknowledgement = await pushMatchState(state, getDeviceId(), activeTournament?.id);
        if (!acknowledgement.written) {
          throw new Error(`Match state was not accepted: ${acknowledgement.reason || "unknown reason"}`);
        }
        return acknowledgement;
      },
      onStatus: ({ state }) => setSyncStatus(state),
    });
    matchSyncRef.current = { tournamentId: activeTournament?.id, sync };
  }

  const canScore =
    device?.mode === "primary" ||
    device?.mode === "active";

  function speakIfPrimary(text) {
    if (device?.mode === "primary") {
      speak(text);
    }
  }

  useEffect(() => {
    prevServerRef.current = game.server;
  }, [game.server]);

  useEffect(() => { // When UNDO from popup, popup will close
    if (!game.lastSetResult) {
      setSetPopup(null);
    }
  }, [game.lastSetResult]);

  useEffect(()=>{
    if(game.thirdGameSwapPending){
      setSwapPopup(true);
    } else {
      setSwapPopup(false);
    }
  },[game.thirdGameSwapPending]);

  function queueMatchState(state) {
    if (!["primary", "active"].includes(device?.mode)) return;
    if (device?.mode === "active" && authorityRef.current && authorityRef.current.deviceId !== getDeviceId() && isLeaseFresh(authorityRef.current)) return;
    void matchSyncRef.current.sync.enqueue(state).catch((error) => {
      console.error("Match synchronization failed:", error);
    });
  }

  function retryMatchSynchronization() {
    if (!["primary", "active"].includes(device?.mode)) return;
    const latestGame = store.getState().game;
    void matchSyncRef.current.sync.enqueue(latestGame).catch((error) => {
      console.error("Match synchronization retry failed:", error);
    });
  }

  /* Primary auto-sync. Local Redux state is updated before this queue runs. */
  useEffect(() => {
    if (!hydrated) return;
    if (!["primary", "active"].includes(device?.mode)) return;
    if (!["live", "paused"].includes(game.matchStatus) && !game.matchFinished) return;
    queueMatchState(game);
  }, [game.revision, device?.mode, game.matchStatus]);

  /* One realtime listener restores reloads and keeps Active/Standby devices current. */
  useEffect(() => {
    let cancelled = false;
    if (!activeTournament?.id) {
      authorityRef.current = null;
      setHydrated(false);
      return undefined;
    }
    authorityRef.current = null;
    const unsubscribe = onSnapshot(
      tournamentLiveDoc(activeTournament.id),
      { includeMetadataChanges: true },
      (snap) => {
        if (cancelled) return;
        const remoteGame = snap.data()?.gameState;
        authorityRef.current = snap.data()?.authority || null;
        if (!remoteGame) {
          dispatch(reset());
          setHydrated(true);
          return;
        }
        const local = store.getState().game;
        const remoteIdentity = remoteGame.prematch?.tournamentMatchId || remoteGame.prematch?.matchId;
        const localIdentity = local.prematch?.tournamentMatchId || local.prematch?.matchId;
        const localIsPrimary = device?.mode === "primary";
        const shouldHydrate = !localIsPrimary || local.matchStatus === "idle" || !localIdentity || remoteIdentity === localIdentity && Number(remoteGame.revision) >= Number(local.revision);
        if (shouldHydrate && remoteGame.matchStatus !== "finished") dispatch(loadFullState(remoteGame));
        setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
        setHydrated(true);
        if (!snap.metadata.fromCache && ["primary", "active"].includes(device?.mode)) {
          const localState = store.getState().game;
          if (["live", "paused"].includes(localState.matchStatus) || localState.matchFinished) {
            void matchSyncRef.current.sync.enqueue(localState).catch((error) => console.error("Reconnect synchronization failed:", error));
          }
        }
      },
      (error) => {
        console.error("Live match listener failed:", error);
        if (!cancelled) {
          setSyncStatus("failed");
          setHydrated(true);
        }
      },
    );
    return () => { cancelled = true; unsubscribe(); };
  }, [dispatch, activeTournament?.id, device?.mode]);

  /* ✅ 💓 HEARTBEAT (Only Active + Live Match) */
  useEffect(() => {
    const deviceId = getDeviceId();
    const deviceRef = doc(db, "devices", deviceId);

    let intervalId;

    // ✅ Heartbeat allowed only when device participates in scoring
    const shouldHeartbeat =
      (device?.mode === "primary" || device?.mode === "active") &&
      game.matchStatus === "live";

    if (!shouldHeartbeat) {
      console.log("🛑 Heartbeat OFF (not needed)");
      return;
    }

    console.log("💓 Heartbeat ON");

    intervalId = setInterval(async () => {
      await updateDoc(deviceRef, {
        lastHeartbeat: serverTimestamp(),
      });

      console.log("💓 Heartbeat sent");
    }, 90000);

    // Cleanup when paused/ended or device becomes standby
    return () => {
      clearInterval(intervalId);
      console.log("🛑 Heartbeat stopped");
    };
  }, [device?.mode, game.matchStatus]);

  /* 🏆 SET POPUP + ANNOUNCE */
  useEffect(() => {
    if (!game.lastSetResult) return

    setSetPopup(game.lastSetResult)

    const r = game.lastSetResult
    const winnerScore = r.winner === 'teamA' ? r.teamA : r.teamB
    const loserScore = r.winner === 'teamA' ? r.teamB : r.teamA

    speakIfPrimary(
      `Game over -  ${winnerScore} ${loserScore}`
      //`Set won by ${getTeamDisplayName(r.winner)}  ${winnerScore} ${loserScore}`
    )

  }, [game.lastSetResult])

  function score(courtSide) {
    if (!canScore) return;
    if (game.matchFinished) return;
    if (!game.started) return;
    if (game.matchStatus !== "live") return;   // 🔥 block scoring

    const prevServer = prevServerRef.current;

    // ✅ Always local-first scoring
    dispatch(addPoint(courtSide));

    setTimeout(() => {

        const updated = store.getState().game;

        // 🛑 If set just ended → don't double announce
        /* 🛑 Skip normal announcement if set finished */
        if (updated.lastSetResult || updated.matchFinished) {
            prevServerRef.current = updated.server;
            return;
        }

        const newServer = updated.server;

        const sA = updated.score.teamA;
        const sB = updated.score.teamB;

        // 🎯 Server team score first
        const scoreText =
        newServer.team === "teamA"
            ? `${sA} ${sB}`
            : `${sB} ${sA}`;

        // 🔄 Detect service change
        const serviceChanged =
        prevServer.team !== newServer.team ||
        prevServer.playerIndex !== newServer.playerIndex;

        if (serviceChanged && prevServer.team !== newServer.team) {

        speakIfPrimary(
            `Service over. ${updated.teamInfo[newServer.team]} to serve. ${scoreText}`
        );

        } else {

        speakIfPrimary(scoreText);

        }

        prevServerRef.current = newServer;

    }, 80);
  }

  async function saveMatchResult(state = game) {
    const tournamentId = activeTournament?.id;
    let resultKey;
    let resultDocumentId;
    try {
      resultKey = getResultKey(tournamentId, state);
      resultDocumentId = getResultDocumentId(state);
    } catch (error) {
      console.error(error);
      setResultSyncStatus("failed");
      return;
    }
    const operation = ++resultOperationRef.current;
    let matchRef = tournamentSubDoc(tournamentId, "matchResults", resultDocumentId);
    const legacyId = getLegacyResultDocumentId(state);
    try {
      if (legacyId && legacyId !== resultDocumentId) {
        const legacyRef = tournamentSubDoc(tournamentId, "matchResults", legacyId);
        const legacySnap = await getDoc(legacyRef);
        const legacyIdentity = legacySnap.data()?.tournamentMatchId || legacySnap.data()?.matchId;
        if (legacySnap.exists() && legacyIdentity === resultDocumentId) matchRef = legacyRef;
      }
    } catch (error) {
      console.error("Failed to inspect legacy match result:", error);
      setResultSyncStatus("failed");
      return;
    }

    setResultSyncStatus("syncing");
    const payload = buildMatchResultPayload(state, serverTimestamp());
    const writePromise = setDoc(matchRef, { ...payload, tournamentId, resultDocumentId }, { merge: true });
    resultWritePromiseRef.current = writePromise;

    try {
      await writePromise;
      if (resultOperationRef.current === operation) {
        savedResultKeyRef.current = resultKey;
        setResultSyncStatus("saved");
      }
    } catch (error) {
      console.error("Failed to save match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("failed");
    } finally {
      if (resultWritePromiseRef.current === writePromise) resultWritePromiseRef.current = null;
    }
  }

  async function deleteMatchResult(resultRef) {
    const operation = ++resultOperationRef.current;
    pendingResultDeleteRef.current = resultRef;
    setResultSyncStatus("syncing");
    try {
      await deleteDoc(resultRef);
      if (resultOperationRef.current === operation) {
        pendingResultDeleteRef.current = null;
        setResultSyncStatus("deleted");
      }
    } catch (error) {
      console.error("Failed to remove match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("delete-failed");
    }
  }

  useEffect(() => {
    if (!game.matchFinished) return;
    let resultKey;
    try {
      resultKey = getResultKey(activeTournament?.id, game);
    } catch (error) {
      console.error(error);
      setResultSyncStatus("failed");
      return;
    }
    if (savedResultKeyRef.current === resultKey || resultSyncStatus === "syncing") return;
    saveMatchResult(game);
  }, [game.matchFinished, game.prematch?.tournamentMatchId, activeTournament?.id]);

  function isServingPlayer(team, player) {
    if (game.matchFinished) return false;
    if (game.server.team !== team) return false;

    return (
        game.players[team][game.server.playerIndex]?.name === player.name
    );
  }

  function announceCurrentScore() {
    if (!canScore) return;
    if (game.matchFinished) return;

    const serverTeam = game.server.team;
    const opponent = serverTeam === "teamA" ? "teamB" : "teamA";

    const serverScore = game.score[serverTeam];
    const opponentScore = game.score[opponent];

    const serverName = getTeamDisplayName(serverTeam);
    const opponentName = getTeamDisplayName(opponent);

    speakIfPrimary(
      `Current score. ${serverName} ${serverScore}. ${opponentName} ${opponentScore}.`
    );
  }

  function announceMatchResult() {
    if (device?.mode !== "primary") return;   // 🔒 ONLY PRIMARY

    const winner = game.gamesWon.teamA === 2 ? 'teamA' : 'teamB'
    const winnerName = getTeamDisplayName(winner);

    const winnerScore = game.gamesWon[winner]
    const loserScore = game.gamesWon[winner === 'teamA' ? 'teamB' : 'teamA']

    speakIfPrimary(
      `${winnerName} wins the match by ${winnerScore} to ${loserScore}`
    )
  }

  function getTeamDisplayName(teamKey) {
    const players = game.players[teamKey];
    return players.map(p => p.name).join(" and ");
  }

  async function undoLast() {
        if (game.matchStatus !== "live" && game.matchStatus !== "finished") return;
        if (!game.history?.length) return;
        if (!canScore) return;          // 🔒
        if (!confirmAction('Undo last point?')) return
        const wasFinished = game.matchFinished;
        let resultRef = null;
        if (wasFinished) {
          const resultDocumentId = getResultDocumentId(game);
          resultRef = tournamentSubDoc(activeTournament.id, "matchResults", resultDocumentId);
          try {
            const canonicalSnap = await getDoc(resultRef);
            if (!canonicalSnap.exists()) {
              const legacyId = getLegacyResultDocumentId(game);
              if (legacyId && legacyId !== resultDocumentId) {
                const legacyRef = tournamentSubDoc(activeTournament.id, "matchResults", legacyId);
                const legacySnap = await getDoc(legacyRef);
                const legacyIdentity = legacySnap.data()?.tournamentMatchId || legacySnap.data()?.matchId;
                if (legacySnap.exists() && legacyIdentity === getTournamentMatchIdentity(game)) resultRef = legacyRef;
              }
            }
          } catch (error) {
            console.error("Failed to resolve completed match result:", error);
          }
        }

        dispatch(undo())

        // A completed match has already been written to matchResults. Remove
        // that authoritative completion record when the final rally is undone.
        // Wait for an in-flight save first so it cannot recreate the record.
        if (wasFinished && resultRef) {
          savedResultKeyRef.current = null;
          const pendingWrite = resultWritePromiseRef.current;
          if (pendingWrite) {
            await pendingWrite.catch((error) => {
              console.error("Failed to save completed match before undo", error);
            });
          }

          await deleteMatchResult(resultRef);
        }
  }

  function handleSwap(team) {
    dispatch(swapPlayers(team));
  }

  function handleSetPopupClose() {
    setSetPopup(null);
    dispatch(clearLastSetResult());
  }

  async function handleStartNewMatch() {
    if (resultSyncStatus !== "saved") {
      alert("The previous match result is not confirmed yet. Retry saving it before starting the next match.");
      return;
    }
    // reset local scoring engine
    dispatch(startNewMatch());
    savedResultKeyRef.current = null;
    setResultSyncStatus("none");
  }

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  if (!activeTournament) return <div className="round-info">Create and activate a tournament before scoring.</div>;
  if (!hydrated) {
    return <div>Restoring match...</div>
  }

  return (
    <div className="app-root">
      <ActiveTournamentBanner compact />
      
        <ScoreboardLayout
          game={game}
          device={device}
          canScore={canScore}
          score={score}
          undo={undoLast}
          announceScore={announceCurrentScore}
          pause={() => dispatch(pauseMatch())}
          resume={() => dispatch(resumeMatch())}
          manualSync={() =>
              manualTwoWaySync(device?.mode, getDeviceId(), dispatch, activeTournament?.id)
          }
          syncStatus={syncStatus}
          resultSyncStatus={resultSyncStatus}
          onRetrySync={retryMatchSynchronization}
          onRetryResult={() => saveMatchResult(store.getState().game)}
          onRetryResultDelete={() => deleteMatchResult(pendingResultDeleteRef.current)}
          isServingPlayer={isServingPlayer}
          setPopup={setPopup}
          setSetPopup={setSetPopup}
          announceMatchResult={announceMatchResult}
          readOnly={false}
          onSwap={handleSwap}
           onStartGame={() => dispatch(startMatch())}
          onSetPopupClose={handleSetPopupClose}
          onStartNewMatch={handleStartNewMatch}
          showHistory={showHistory}
          setShowHistory={setShowHistory}
        />

        {showHistory && (
          <MatchHistoryView
            game={game}
            isPopup={true}
            onClose={()=>setShowHistory(false)}
          />
        )}

        {swapPopup && (
        <div className="swap-popup">
          <div className="swap-popup-card">
            <h2>🔄 Court Change</h2>
            <p>
              One team reached {game.gameFormat === 15 ? 8 : 11} points in the final set.
              Players must change court sides.
            </p>
            <button
              onClick={()=>{
                setSwapPopup(false);
                dispatch(confirmThirdSetSwap());
              }}
            >
              OK
            </button>
            <button
              onClick={()=>{
                setSwapPopup(false)
                dispatch(undo())
              }}
            >
              Undo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}









