import { useDispatch, useSelector } from 'react-redux';
import { addPoint, confirmThirdSetSwap, loadFullState, pauseMatch, reset, resumeMatch, startMatch, startNewMatch, swapPlayers, undo } from '../redux/gameSlice';
import { useEffect, useState, useRef } from 'react';
import { useMatchAudio } from '../utils/useMatchAudio';
import { audioScope } from '../utils/audioManagement';
import AudioPlaybackStatus from '../components/AudioPlaybackStatus';
import { store } from '../redux/store';
import { getDeviceId } from "../utils/device";
import { pushMatchState } from "../firebase/matchSync";

import CenterPanel from '../components/CenterPanel';
import LeftTeamPanel from '../components/LeftTeamPanel';
import RightTeamPanel from '../components/RightTeamPanel';
import SetPopup from '../components/SetPopup';
import { manualTwoWaySync, pullLatestMatchState, confirmLatestMatchState } from '../utils/syncMatchManually'
import { doc, updateDoc, serverTimestamp, getDoc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";

import confirmAction, { buildMatchResultPayload } from '../utils/utility';
import ScoreboardLayout from "../components/ScoreboardLayout";
import { clearLastSetResult } from '../redux/gameSlice';

import MatchHistoryView from '../components/MatchHistoryView';
import { createLatestStateSync } from '../utils/latestStateSync';
import { tournamentLiveDoc, tournamentSubDoc, useActiveTournament } from "../utils/tournament";
import { getLegacyResultDocumentId, getResultDocumentId, getResultKey, getTournamentMatchIdentity } from "../utils/resultIdentity";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import { initializeTournamentAuthority } from "../utils/primaryAuthority";
import { savePermanentMatchResult, deletePermanentMatchResult } from "../firebase/resultPersistence";
import { isCurrentPrimary, isPrimaryPullConfirmed } from "../utils/deviceAuthority";
import { isExistingResultAcknowledged } from "../utils/resultAcknowledgement";
import { getPrimaryPullStage } from "../utils/pullStage";
import { subscribeToLiveMatch } from "../utils/liveMatchListener";
import { isObsoleteRemoteMatch } from "../utils/primaryHandover";
import { useTournamentData } from "../utils/useTournamentData";
import { ALL_TOURNAMENT_DATA, compactResult } from "../utils/tournamentDataCache";
import { hasConflictingRallyRevision } from "../utils/rallyHistory";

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
  const [resultDeletePending, setResultDeletePending] = useState(false);
  const [pullStatus, setPullStatus] = useState("confirmed");
  const [pullError, setPullError] = useState("");
  const [pullDetails, setPullDetails] = useState(null);
  const [staleLocalWarning, setStaleLocalWarning] = useState("");
  const [liveAuthority, setLiveAuthority] = useState(null);
  const [verifiedLiveTournament, setVerifiedLiveTournament] = useState(null);
  const savedResultKeyRef = useRef(null);
  const resultWritePromiseRef = useRef(null);
  const matchSyncRef = useRef(null);
  const resultOperationRef = useRef(0);
  const pendingResultDeleteRef = useRef(null);
  const authorityRef = useRef(null);
  const remotePreparationRef = useRef(null);
  const obsoleteRemoteIdentityRef = useRef(null);
  const suppressAutoSyncRevisionRef = useRef(null);
  const previousTournamentIdRef = useRef(activeTournament?.id);
  const previousSyncStatusRef = useRef(syncStatus);
  const syncStatusRef = useRef(syncStatus);
  useEffect(() => { syncStatusRef.current = syncStatus; }, [syncStatus]);

  const deviceId = getDeviceId();
  const authorityMatchesDevice = isCurrentPrimary({
    device: { ...device, id: deviceId },
    deviceId,
    authority: liveAuthority,
    tournamentId: activeTournament?.id,
  });
  const primaryAssignmentPending = authorityMatchesDevice && !isPrimaryPullConfirmed(device, activeTournament?.id);
  const primaryReady = authorityMatchesDevice && (!primaryAssignmentPending &&
    (device.primaryAssignmentEpoch == null || pullStatus === "confirmed"));
  const audio = useMatchAudio({ tournamentId: activeTournament?.id, device, blocked: device?.mode === "primary" && !primaryReady,
    expectedScope: device?.mode === "primary" ? audioScope(game) : undefined });
  const { receive: receiveAudio, invalidate: invalidateAudio } = audio;
  // Keep one lightweight bracket lease across the entire Primary scoring session.
  const tournamentData = useTournamentData(activeTournament?.id, ALL_TOURNAMENT_DATA, primaryReady);
  const primaryPullStage = getPrimaryPullStage({ primaryAssignmentPending, pullDetails });
  const authorityConflict = device?.mode === "primary" && Boolean(activeTournament?.id) && !authorityMatchesDevice;
  const canStartNewMatch = Boolean(
    device?.mode === "primary" &&
    authorityMatchesDevice &&
    isPrimaryPullConfirmed(device, activeTournament?.id) &&
    !resultDeletePending &&
    resultSyncStatus === "saved"
  );

  useEffect(() => {
    let closed = false;
    const sync = createLatestStateSync({
      write: async ({ syncAuthorityEpoch, ...state }) => {
        const acknowledgement = await pushMatchState(state, deviceId, activeTournament?.id, syncAuthorityEpoch);
        if (!acknowledgement.written) {
          throw new Error(`Match state was not accepted: ${acknowledgement.reason || "unknown reason"}`);
        }
        return acknowledgement;
      },
      onStatus: ({ state }) => { if (!closed) setSyncStatus(state); },
    });
    matchSyncRef.current = { tournamentId: activeTournament?.id, sync };
    return () => { closed = true; sync.cancelPending(); };
  }, [activeTournament?.id, deviceId]);

  const canScore = device?.mode === "primary" && primaryReady && !resultDeletePending;

  // A tournament switch is a hard synchronization boundary. Do not let the
  // previous tournament's Redux match, result acknowledgement, or queued
  // write bleed into the newly active tournament.
  useEffect(() => {
    const nextTournamentId = activeTournament?.id;
    const previousTournamentId = previousTournamentIdRef.current;
    if (previousTournamentId === nextTournamentId) return;
    previousTournamentIdRef.current = nextTournamentId;
    matchSyncRef.current?.sync.cancelPending?.();
    obsoleteRemoteIdentityRef.current = null;
    remotePreparationRef.current = null;
    savedResultKeyRef.current = null;
    resultOperationRef.current += 1;
    pendingResultDeleteRef.current = null;
    // The existing tournament boundary resets control state alongside Redux.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResultDeletePending(false);
    resultWritePromiseRef.current = null;
    setResultSyncStatus("none");
    setLiveAuthority(null);
    setVerifiedLiveTournament(null);
    setPullDetails(null);
    setPullError("");
    setPullStatus("confirmed");
    setHydrated(false);
    dispatch(reset());
  }, [activeTournament?.id, dispatch]);

  useEffect(() => {
    if (device?.mode !== "primary" || !authorityMatchesDevice) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset local Pull UI after authority changes
      setPullStatus("confirmed");
      setPullError("");
      return;
    }
    if (device.requiresManualPull || (device.primaryAssignmentEpoch != null && (
      Number(device.lastPulledAuthorityEpoch) !== Number(device.primaryAssignmentEpoch) ||
      Number(device.manualPullConfirmedEpoch) !== Number(device.primaryAssignmentEpoch)
    ))) {
      setPullStatus("required");
      setPullError("");
      setPullDetails(null);
    }
  }, [device?.mode, authorityMatchesDevice, device?.requiresManualPull, device?.primaryAssignmentEpoch, device?.lastPulledAuthorityEpoch, device?.manualPullConfirmedEpoch]);

  useEffect(() => {
    if (authorityMatchesDevice) return;
    matchSyncRef.current?.sync.cancelPending?.();
  }, [authorityMatchesDevice]);

  useEffect(() => {
    if (device?.mode !== "primary" || !activeTournament?.id) return undefined;
    let cancelled = false;
    initializeTournamentAuthority({ deviceId: getDeviceId(), tournamentId: activeTournament.id })
      .catch((error) => {
        if (!cancelled) console.error("Tournament authority initialization failed:", error);
      });
    return () => { cancelled = true; };
  }, [device?.mode, activeTournament?.id]);

  async function handlePullLatestMatch() {
    setPullStatus("pulling");
    setPullError("");
    try {
      const result = await pullLatestMatchState({
        deviceId: getDeviceId(),
        tournamentId: activeTournament?.id,
        dispatch,
        onHydrate: (hydratedState) => {
          suppressAutoSyncRevisionRef.current = Number(hydratedState?.revision);
        },
      });
      setPullDetails(result);
      setPullStatus("pulled");
    } catch (error) {
      console.error("Latest match Pull failed:", error);
      setPullError(error.message || "Unable to Pull the latest match state");
      setPullStatus("failed");
    }
  }

  async function confirmPulledState() {
    if (pullStatus !== "pulled") return;
    setPullStatus("confirming");
    try {
      await confirmLatestMatchState({
        deviceId: getDeviceId(),
        tournamentId: activeTournament?.id,
        authorityEpoch: pullDetails?.authorityEpoch,
      });
      setPullStatus("confirmed");
      setStaleLocalWarning("");
    } catch (error) {
      setPullError(error.message || "Unable to confirm the restored match state");
      setPullStatus("failed");
    }
  }

  useEffect(() => { // When UNDO from popup, popup will close
    if (!game.lastSetResult) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- close the existing popup immediately on Undo
      setSetPopup(null);
    }
  }, [game.lastSetResult]);

  useEffect(()=>{
    if(game.thirdGameSwapPending){
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflect the synchronized court-change state
      setSwapPopup(true);
    } else {
      setSwapPopup(false);
    }
  },[game.thirdGameSwapPending]);

  function queueMatchState(state) {
    if (!primaryReady) return;
    void matchSyncRef.current.sync.enqueue({ ...state, syncAuthorityEpoch: Number(liveAuthority?.epoch) }).catch((error) => {
      console.error("Match synchronization failed:", error);
    });
  }

  function retryMatchSynchronization() {
    if (!primaryReady) return;
    const latestGame = store.getState().game;
    void matchSyncRef.current.sync.enqueue({ ...latestGame, syncAuthorityEpoch: Number(liveAuthority?.epoch) }).catch((error) => {
      console.error("Match synchronization retry failed:", error);
    });
  }

  /* Primary auto-sync. Local Redux state is updated before this queue runs. */
  useEffect(() => {
    if (!hydrated || store.getState().game !== game) return;
    if (suppressAutoSyncRevisionRef.current === Number(game.revision)) {
      suppressAutoSyncRevisionRef.current = null;
      return;
    }
    if (device?.mode !== "primary" || !primaryReady) return;
    if (game.matchStatus === "idle") {
      // Publish a selected preparation once so Admin audio assignment can bind
      // to the actual intended match. Position/format edits remain local until start.
      const scope = audioScope(game);
      if (!scope || remotePreparationRef.current === scope) return;
      remotePreparationRef.current = scope;
    } else if (!["live", "paused"].includes(game.matchStatus) && !game.matchFinished) return;
    queueMatchState(game);
  }, [game.revision, device?.mode, game.matchStatus]);

  useEffect(() => {
    const previousStatus = previousSyncStatusRef.current;
    previousSyncStatusRef.current = syncStatus;
    if (syncStatus !== "connected" || previousStatus === "connected") return;
    if (device?.mode !== "primary" || !primaryReady) return;
    if (matchSyncRef.current?.sync.getStatus().state !== "failed") return;
    void matchSyncRef.current.sync.retry().catch((error) => {
      console.error("Reconnect synchronization retry failed:", error);
    });
  }, [syncStatus, device?.mode, primaryReady]);

  /* One realtime listener restores reloads and keeps Active/Standby devices current. */
  useEffect(() => {
    let cancelled = false;
    if (!activeTournament?.id) {
      authorityRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no live subscription exists without a tournament
      setHydrated(false);
      return undefined;
    }
    authorityRef.current = null;
    let lastRemoteGameKey = null;
    let lastRemoteFromCache = null;
    const unsubscribe = subscribeToLiveMatch({
      subscribe: onSnapshot,
      ref: tournamentLiveDoc(activeTournament.id),
      onData: (snap) => {
        if (cancelled) return;
        receiveAudio(snap, activeTournament.id);
        setVerifiedLiveTournament(!snap.metadata.fromCache && !snap.metadata.hasPendingWrites ? activeTournament.id : null);
        const remoteGame = snap.data()?.gameState;
        const remoteKey = JSON.stringify(remoteGame || null);
        const duplicateGame = remoteKey === lastRemoteGameKey;
        lastRemoteGameKey = remoteKey;
        const connectionChanged = lastRemoteFromCache !== snap.metadata.fromCache;
        lastRemoteFromCache = snap.metadata.fromCache;
        const nextAuthority = snap.data()?.authority || null;
        authorityRef.current = nextAuthority;
        setLiveAuthority(nextAuthority);
        if (duplicateGame) {
          if (connectionChanged) setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
          return;
        }
        remotePreparationRef.current = audioScope(remoteGame);
        if (!remoteGame) {
          dispatch(reset());
          setHydrated(true);
          return;
        }
        const local = store.getState().game;
        const remoteIdentity = remoteGame.prematch?.tournamentMatchId || remoteGame.prematch?.matchId;
        const localIdentity = local.prematch?.tournamentMatchId || local.prematch?.matchId;
        if (isObsoleteRemoteMatch({
          localMatchStatus: local.matchStatus,
          remoteIdentity,
          obsoleteIdentity: obsoleteRemoteIdentityRef.current,
        })) {
          setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
          setHydrated(true);
          return;
        }
        const localIsPrimary = isCurrentPrimary({
          device: { ...device, id: deviceId },
          deviceId,
          authority: nextAuthority,
          tournamentId: activeTournament?.id,
        });
        const localAheadWhileDisconnected = !localIsPrimary && syncStatusRef.current === "failed" && local.matchStatus !== "idle" && Number(local.revision) > Number(remoteGame.revision);
        if (localAheadWhileDisconnected) {
          setStaleLocalWarning("This device has unsynchronized local points. They were not discarded. Verify the former Primary before continuing.");
          setHydrated(true);
          return;
        }
        if (localIsPrimary && !primaryAssignmentPending && localIdentity && remoteIdentity === localIdentity && hasConflictingRallyRevision(remoteGame, local, remoteGame.revision)) {
          setStaleLocalWarning("The server has a different rally history at the same revision. Local history was retained. Verify the match and Pull before continuing.");
          setSyncStatus("failed");
          setHydrated(true);
          return;
        }
        const shouldHydrate = !localIsPrimary || (!primaryAssignmentPending && (local.matchStatus === "idle" && (!localIdentity || Number(remoteGame.revision) >= Number(local.revision)) || !localIdentity && local.matchStatus !== "idle" || remoteIdentity === localIdentity && Number(remoteGame.revision) >= Number(local.revision)));
        if (shouldHydrate && (remoteGame.matchStatus !== "finished" || (device?.mode && device.mode !== "primary"))) {
          suppressAutoSyncRevisionRef.current = Number(remoteGame.revision);
          dispatch(loadFullState(remoteGame));
        }
        setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
        setHydrated(true);
      },
      onError: (error) => {
        invalidateAudio();
        setVerifiedLiveTournament(null);
        console.error("Live match listener failed:", error);
        if (!cancelled) {
          setSyncStatus("failed");
          setHydrated(true);
        }
      },
    });
    return () => { cancelled = true; invalidateAudio(); unsubscribe(); };
  }, [dispatch, activeTournament?.id, device?.mode, primaryAssignmentPending, authorityMatchesDevice, receiveAudio, invalidateAudio]);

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

    // eslint-disable-next-line react-hooks/set-state-in-effect -- preserve the existing game-result popup lifecycle
    setSetPopup(game.lastSetResult)

  }, [game.lastSetResult])

  function score(courtSide) {
    if (pendingResultDeleteRef.current || !canScore || game.matchFinished || !game.started || game.matchStatus !== "live") return;
    dispatch(addPoint(courtSide));
  }
  function saveMatchResult(state = game) {
    if (resultWritePromiseRef.current || pendingResultDeleteRef.current) return resultWritePromiseRef.current;
    const promise = persistMatchResult(state).finally(() => {
      if (resultWritePromiseRef.current === promise) resultWritePromiseRef.current = null;
    });
    resultWritePromiseRef.current = promise;
    return promise;
  }

  async function persistMatchResult(state) {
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
    const payload = buildMatchResultPayload(state, serverTimestamp());
    setResultSyncStatus("syncing");
    let matchRef = tournamentSubDoc(tournamentId, "matchResults", resultDocumentId);
    let existingResultSnap = null;
    const legacyId = getLegacyResultDocumentId(state);
    try {
      if (legacyId && legacyId !== resultDocumentId) {
        const legacyRef = tournamentSubDoc(tournamentId, "matchResults", legacyId);
        const legacySnap = await getDoc(legacyRef);
        const legacyIdentity = legacySnap.data()?.tournamentMatchId || legacySnap.data()?.matchId;
        if (legacySnap.exists() && legacyIdentity === resultDocumentId) {
          matchRef = legacyRef;
          existingResultSnap = legacySnap;
        }
      }
      if (!existingResultSnap) existingResultSnap = await getDoc(matchRef);
    } catch (error) {
      console.error("Failed to inspect legacy match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("failed");
      return;
    }

    if (resultOperationRef.current !== operation) return;

    if (isExistingResultAcknowledged({
      exists: existingResultSnap.exists(),
      fromCache: existingResultSnap.metadata.fromCache,
      data: existingResultSnap.data(),
      resultDocumentId,
      documentId: matchRef.id,
      // Existing legacy completions have no recoverable rally records. Keep
      // their previous acknowledgement unless we actually have new history.
      expectedHistory: payload.rallyHistory.length || payload.gameInitialStates?.length ? payload : undefined,
    })) {
      tournamentData.cache.expect(tournamentId, "results", matchRef.id, compactResult({ ...existingResultSnap.data(), id: matchRef.id }));
      savedResultKeyRef.current = resultKey;
      setResultSyncStatus("saved");
      return;
    }
    if ((existingResultSnap.data()?.historyComplete && !payload.historyComplete) ||
        (existingResultSnap.data()?.stateHistoryComplete && !payload.stateHistoryComplete)) {
      setResultSyncStatus("failed");
      return;
    }
    if (!primaryReady) {
      setResultSyncStatus("pending");
      return;
    }

    setResultSyncStatus("syncing");
    const writePromise = savePermanentMatchResult({
      resultRef: matchRef,
      payload,
      tournamentId,
      resultDocumentId,
      deviceId: getDeviceId(),
      expectedEpoch: Number(liveAuthority?.epoch),
    });

    try {
      await writePromise;
      if (resultOperationRef.current === operation) {
        tournamentData.cache.expect(tournamentId, "results", matchRef.id, compactResult({ ...payload, id: matchRef.id, resultDocumentId }));
        savedResultKeyRef.current = resultKey;
        setResultSyncStatus("saved");
      }
    } catch (error) {
      console.error("Failed to save match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("failed");
    }
  }

  async function deleteMatchResult(resultRef) {
    if (!primaryReady || !resultRef || resultRef === true) return;
    const operation = ++resultOperationRef.current;
    pendingResultDeleteRef.current = resultRef;
    setResultSyncStatus("syncing");
    try {
      await deletePermanentMatchResult({
        resultRef,
        tournamentId: activeTournament?.id,
        deviceId: getDeviceId(),
        expectedEpoch: Number(liveAuthority?.epoch),
      });
      if (resultOperationRef.current === operation) {
        tournamentData.cache.expect(activeTournament?.id, "results", resultRef.id, null);
        pendingResultDeleteRef.current = null;
        setResultDeletePending(false);
        setResultSyncStatus("deleted");
      }
    } catch (error) {
      console.error("Failed to remove match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("delete-failed");
    }
  }

  useEffect(() => {
    if (!game.matchFinished || store.getState().game !== game) return;
    let resultKey;
    try {
      resultKey = getResultKey(activeTournament?.id, game);
    } catch (error) {
      console.error(error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- report malformed completed-match identity
      setResultSyncStatus("failed");
      return;
    }
    if (savedResultKeyRef.current === resultKey || pendingResultDeleteRef.current) return;
    saveMatchResult(game);
  }, [game.matchFinished, game.prematch?.tournamentMatchId, activeTournament?.id, primaryReady]);

  useEffect(() => {
    if (game.matchFinished && primaryReady && resultSyncStatus === "pending") saveMatchResult(game);
  }, [primaryReady, resultSyncStatus, game.matchFinished]);

  function isServingPlayer(team, player) {
    if (game.matchFinished) return false;
    if (game.server.team !== team) return false;

    return (
        game.players[team][game.server.playerIndex]?.name === player.name
    );
  }

  function announceCurrentScore() {
    if (!audio.selected || !audio.initialized) return;
    void audio.announce(state => {
      const team = state.server.team, other = team === "teamA" ? "teamB" : "teamA";
      const names = key => state.players[key].map(player => player.name).join(" and ");
      return `Current score. ${names(team)} ${state.score[team]}. ${names(other)} ${state.score[other]}.`;
    });
  }

  function announceMatchResult() {
    if (!audio.selected || !audio.initialized) return;
    void audio.announce(state => {
      if (!state.matchFinished) return "";
      const winner = state.gamesWon.teamA === 2 ? "teamA" : "teamB";
      const names = state.players[winner].map(player => player.name).join(" and ");
      return `${names} wins the match ${state.gamesWon[winner]} to ${state.gamesWon[winner === "teamA" ? "teamB" : "teamA"]}.`;
    });
  }
  async function undoLast() {
        if (pendingResultDeleteRef.current) return;
        if (game.matchStatus !== "live" && game.matchStatus !== "finished") return;
        if (!game.history?.length) return;
        if (!canScore) return;          // 🔒
        if (!confirmAction('Undo last point?')) return
        const wasFinished = game.matchFinished;
        let resultRef = null;
        if (wasFinished) {
          // Lock re-scoring immediately, including while a result lookup or
          // save is in progress. The deletion must finish before re-completion.
          pendingResultDeleteRef.current = true;
          setResultDeletePending(true);
          setResultSyncStatus("syncing");
          await resultWritePromiseRef.current;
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
          const current = store.getState().game;
          if (previousTournamentIdRef.current !== activeTournament?.id || !current.matchFinished || current.prematch?.tournamentMatchId !== game.prematch?.tournamentMatchId) {
            return;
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
    if (!canScore) return;
    dispatch(swapPlayers(team));
  }

  function handleStartGame() {
    if (!canScore) return;
    dispatch(startMatch());
  }

  function handlePause() {
    if (!canScore) return;
    dispatch(pauseMatch());
  }

  function handleResume() {
    if (!canScore) return;
    dispatch(resumeMatch());
  }

  function handleSetPopupClose() {
    setSetPopup(null);
    if (canScore) dispatch(clearLastSetResult());
  }

  async function handleStartNewMatch() {
    if (pendingResultDeleteRef.current) return;
    if (!authorityMatchesDevice || !isPrimaryPullConfirmed(device, activeTournament?.id)) {
      alert("Pull and confirm the latest match state before starting a new match.");
      return;
    }
    if (!canStartNewMatch) {
      alert("The previous match result is not confirmed yet. Retry saving it before starting the next match.");
      return;
    }
    const completedIdentity = game.prematch?.tournamentMatchId || game.prematch?.matchId || null;
    obsoleteRemoteIdentityRef.current = completedIdentity;
    // reset local scoring engine
    invalidateAudio();
    dispatch(startNewMatch());
    queueMatchState(store.getState().game);
    savedResultKeyRef.current = null;
    setResultSyncStatus("none");
  }

  useEffect(() => {
    if (game.matchStatus === "idle" && game.prematch?.matchId) {
      obsoleteRemoteIdentityRef.current = null;
    }
  }, [game.matchStatus, game.prematch?.matchId]);

  if (activeTournament === undefined) return <div>Loading active tournament...</div>;
  if (!activeTournament) return <div className="round-info">Create and activate a tournament before scoring.</div>;
  if (!hydrated) {
    return <div>Restoring match...</div>
  }

  return (
    <div className="app-root">
      <ActiveTournamentBanner compact />
      <AudioPlaybackStatus audio={audio} />
      {primaryPullStage === "pull" && (
        <div className="primary-pull-panel" role="alert">
          <strong>Primary device assigned. Pull the latest match state before continuing.</strong>
          <button className="utility-btn" onClick={handlePullLatestMatch} disabled={pullStatus === "pulling" || pullStatus === "confirming"}>
            {pullStatus === "pulling" ? "Pulling…" : pullStatus === "confirming" ? "Confirming…" : "Pull Latest Match State"}
          </button>
          {pullError && <div className="sync-status">{pullError}</div>}
        </div>
      )}
      {primaryPullStage === "confirm" && (
        <div className="primary-pull-panel" role="alert">
          <span>{pullDetails?.hasLiveMatch ? "Latest match state restored from the server." : "Server confirmed that no live match exists."}</span>
          <button className="utility-btn" onClick={confirmPulledState} disabled={pullStatus === "confirming"}>
            {pullStatus === "confirming" ? "Confirming…" : "Confirm Restored State"}
          </button>
          {pullError && <div className="sync-status">{pullError}</div>}
        </div>
      )}
      {primaryPullStage === "ready" && primaryReady && (
        <div className="primary-pull-panel success" role="status">Primary ready for scoring.</div>
      )}
      {authorityConflict && (
        <div className="primary-pull-panel error" role="alert">
          Primary authority changed. This device is read-only until Admin assigns it again.
        </div>
      )}
      {!authorityConflict && device?.mode && device.mode !== "primary" && (
        <div className="primary-pull-panel info" role="status">
          {device.mode === "standby" ? "Standby device. Match controls are read-only." : `${device.mode[0].toUpperCase()}${device.mode.slice(1)} device. Match controls are read-only.`}
        </div>
      )}
      {staleLocalWarning && <div className="primary-pull-panel warning" role="alert">{staleLocalWarning}</div>}
      
        <ScoreboardLayout
          game={game}
          device={device}
          canScore={canScore}
          canPrepareMatch={canScore && device?._serverVerified && verifiedLiveTournament === activeTournament.id}
          tournamentData={tournamentData}
          score={score}
          undo={undoLast}
          announceScore={announceCurrentScore}
          canAnnounce={audio.selected && audio.initialized}
           pause={handlePause}
           resume={handleResume}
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
           onStartGame={handleStartGame}
          onSetPopupClose={handleSetPopupClose}
          onStartNewMatch={handleStartNewMatch}
          canStartNewMatch={canStartNewMatch}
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
                 if (canScore) dispatch(confirmThirdSetSwap());
              }}
            >
              OK
            </button>
            <button
              onClick={()=>{
                setSwapPopup(false)
                 if (canScore) dispatch(undo())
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
