import MatchReview from "../components/MatchReview";
import { continuationMatches, reviewStillCurrent, startReview } from "../utils/startReview";
import { auth } from "../firebase/auth";
import { cancelMatch } from "../firebase/matchCancellation";
import { cancellationReason, cancellationOutcome, cancellationSession, restartSetup } from "../utils/matchCancellation";
import Message, { feedback } from "../components/Message.js";
import { hasPendingPrimaryPull, PrimaryPullSteps } from "../components/PrimaryHandoverGuidance.js";
import { useDispatch, useSelector } from 'react-redux';
import { addPoint, confirmThirdSetSwap, loadFullState, pauseMatch, reset, resumeMatch, startMatch, startNewMatch, swapPlayers, undo } from '../redux/gameSlice';
import { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import { useMatchAudio } from '../utils/useMatchAudio';
import { audioScope } from '../utils/audioManagement';
import AudioPlaybackStatus from '../components/AudioPlaybackStatus';
import GuideHelp from '../components/GuideHelp.js';
import { store, subscribeGameMutations } from '../redux/store';
import { getDeviceId } from "../utils/device";
import { pushMatchState } from "../firebase/matchSync";

import CenterPanel from '../components/CenterPanel';
import LeftTeamPanel from '../components/LeftTeamPanel';
import RightTeamPanel from '../components/RightTeamPanel';
import SetPopup from '../components/SetPopup';
import { pullLatestMatchState, confirmLatestMatchState } from '../utils/syncMatchManually'
import { doc, updateDoc, serverTimestamp, getDoc, getDocFromServer, onSnapshot } from "firebase/firestore";
import { db } from "../firebase/firebase";

import confirmAction, { buildMatchResultPayload } from '../utils/utility';
import ScoreboardLayout from "../components/ScoreboardLayout";
import { clearLastSetResult } from '../redux/gameSlice';

import MatchHistoryView from '../components/MatchHistoryView';
import { createLatestStateSync } from '../utils/latestStateSync';
import { tournamentLiveDoc, tournamentSubDoc, useActiveTournament, useActiveTournamentError } from "../utils/tournament";
import { getLegacyResultDocumentId, getResultDocumentId, getResultKey, getTournamentMatchIdentity } from "../utils/resultIdentity";
import ActiveTournamentBanner from "../components/ActiveTournamentBanner";
import { initializeTournamentAuthority } from "../utils/primaryAuthority";
import { savePermanentMatchResult, deletePermanentMatchResult } from "../firebase/resultPersistence";
import { isCurrentPrimary, isPrimaryPullConfirmed } from "../utils/deviceAuthority";
import { sameResultPayload, resultExpectation } from "../utils/historyResultTransaction";
import { isExistingResultAcknowledged } from "../utils/resultAcknowledgement";
import { getPrimaryPullStage } from "../utils/pullStage";
import { scoreboardPrimaryReady, shouldWatchScoreboardLive, subscribeToLiveMatch } from "../utils/liveMatchListener";
import { isObsoleteRemoteMatch } from "../utils/primaryHandover";
import { useTournamentData } from "../utils/useTournamentData";
import { ALL_TOURNAMENT_DATA, compactResult } from "../utils/tournamentDataCache";
import { hasConflictingRallyRevision } from "../utils/rallyHistory";
import { hasDisplayedMatch, liveConnectionMessage, liveErrorStatus, liveSnapshotStatus, readOnlyDescription, readOnlyWaitingMessage, tournamentWaitingMessage } from "../utils/scoreboardView";

import { getRecoveryJournal, recoveryKey, inspectRecovery, unresolved, stateToken, resultIntent } from "../utils/durableRecovery";
import { useUpdateGuard, useNavigationRisk, protectUpdateOperation } from "../utils/useUpdateGate";
import { operationErrorMessage } from "../utils/teamRegistration.js";
import { matchNavigationReasons } from "../utils/navigationSafety.js";
import { scoreboardUpdateReason, matchUpdateReason } from "../utils/updateSafety";
export default function ScoreboardScreen({ device, recoveryScope, tabGranted }) {

  const dispatch = useDispatch();
  const game = useSelector(state => state.game);
  const activeTournament = useActiveTournament();
  const tournamentError = useActiveTournamentError();

  const [setPopup, setSetPopup] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  const [showHistory,setShowHistory] = useState(false);
  const [swapPopup,setSwapPopup] = useState(false);
  const [syncStatus, setSyncStatus] = useState("synced");
  const [resultSyncStatus, setResultSyncStatus] = useState("none");
  const [resultDeletePending, setResultDeletePending] = useState(false);
  const [pullStatus, setPullStatus] = useState("confirmed");
  const [pullError, setPullError] = useState("");
  const [operatorMessage, setOperatorMessage] = useState("");
  const [review, setReview] = useState(null);
  const [notice, setNotice] = useState("");
  const noticeRef = useRef(null);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [notice]);
  const [cancelling, setCancelling] = useState(false);
  const cancellationLock = useRef(false);
  const preparationLock = useRef(false);
  const [pullDetails, setPullDetails] = useState(null);
  const [staleLocalWarning, setStaleLocalWarning] = useState("");
  const [liveAuthority, setLiveAuthority] = useState(null);
  const [liveRead, setLiveRead] = useState(null);
  const [authorityInitError, setAuthorityInitError] = useState(null);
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

  const deviceRef = useRef(device);
  useEffect(() => { deviceRef.current = device; }, [device]);
  const deviceId = recoveryScope?.deviceId || getDeviceId();
  const sessionActive = useRef(false);
  useLayoutEffect(() => { sessionActive.current = tabGranted === true; return () => { sessionActive.current = false; }; }, [tabGranted]);
  const tournamentId = activeTournament?.id;
  const liveReadStatus = liveRead && liveRead.tournamentId === tournamentId ? liveRead.status : "connecting";
  const authorityInitializationError = authorityInitError?.tournamentId === tournamentId && authorityInitError?.message;
  const recoveryKeyValue = tournamentId && recoveryScope ? recoveryKey({ ...recoveryScope, tournamentId }) : null;
  const journalRef = useRef(null);
  const recoveryStageRef = useRef("loading");
  const recoveredWriteRef = useRef(false);
  const recoveredResultRef = useRef(false);
  const retryRecoveredDeleteRef = useRef(false);
  const remoteRecoveryRef = useRef(null);
  const [recoveryView, setRecoveryView] = useState({ key: null, stage: "loading" });
  const [localSaveStatus, setLocalSaveStatus] = useState("loading");
  const [inspectLocal, setInspectLocal] = useState(false);
  const [localRecord, setLocalRecord] = useState(null);
  const [recoveryServerInfo, setRecoveryServerInfo] = useState(null);
  const blockedRecovery = recoveryView.key === recoveryKeyValue && ["cancellation", "waiting", "resume", "equal", "conflict", "authority-conflict", "storage-error"].includes(recoveryView.stage);
  const recoveryLoaded = recoveryView.key === recoveryKeyValue && recoveryView.stage !== "loading";
  const recoveryReady = recoveryView.key === recoveryKeyValue && recoveryView.stage === "ready" && tabGranted === true;
  const recoveryPending = device?.mode === "standby" && recoveryLoaded && unresolved(localRecord);
  const passiveStandby = !shouldWatchScoreboardLive({ mode: device?.mode, recoveryPending, tabGranted });
  const recoveryStage = useCallback(stage => {
    recoveryStageRef.current = stage;
    setRecoveryView({ key: recoveryKeyValue, stage });
  }, [recoveryKeyValue]);
  useEffect(() => {
    if (!recoveryKeyValue || tabGranted !== true) return;
    let closed = false;
    recoveryStageRef.current = "loading";
    const [projectId, userId, deviceId, tournamentId] = JSON.parse(recoveryKeyValue);
    const journal = getRecoveryJournal({ projectId, userId, deviceId, tournamentId }, () => {});
    journalRef.current = journal;
    journal.setStatusListener(status => {
      if (!closed) { setLocalSaveStatus(status); setLocalRecord(journal.get()); }
    });
    journal.load().then(record => {
      if (closed) return;
      setLocalRecord(record);
      const stage = unresolved(record) ? "waiting" : "clean";
      recoveryStageRef.current = stage;
      setRecoveryView({ key: recoveryKeyValue, stage });
    }).catch(() => {
      if (!closed) {
        recoveryStageRef.current = "storage-error";
        setRecoveryView({ key: recoveryKeyValue, stage: "storage-error" });
      }
    });
    return () => { closed = true; journal.setStatusListener(() => {}); journalRef.current = null; };
  }, [recoveryKeyValue, tabGranted]);

  const authorityMatchesDevice = isCurrentPrimary({
    device: { ...device, id: deviceId },
    deviceId,
    authority: liveAuthority,
    tournamentId: activeTournament?.id,
  });
  const primaryAssignmentPending = authorityMatchesDevice && !isPrimaryPullConfirmed(device, activeTournament?.id);
  const primaryReady = scoreboardPrimaryReady({ recoveryReady, authorityMatchesDevice, primaryAssignmentPending, device, pullStatus });
  const audio = useMatchAudio({ tournamentId: activeTournament?.id, device, identity: recoveryScope, tabGranted, blocked: tabGranted !== true || (device?.mode === "primary" && !primaryReady) || blockedRecovery,
    expectedScope: device?.mode === "primary" ? audioScope(game) : undefined });
  const { receive: receiveAudio, invalidate: invalidateAudio } = audio;
  // Keep one lightweight bracket lease across the entire Primary scoring session.
  const tournamentData = useTournamentData(activeTournament?.id, ALL_TOURNAMENT_DATA, primaryReady || (cancelling && authorityMatchesDevice));
  const primaryPullStage = getPrimaryPullStage({ primaryAssignmentPending, pullDetails });
  const authorityConflict = device?.mode === "primary" && Boolean(activeTournament?.id) && !authorityMatchesDevice;
  useUpdateGuard("match", () => (tournamentError ? "Active tournament is not server verified." : "") || (!passiveStandby && matchUpdateReason(remoteRecoveryRef.current?.remoteGame)) || scoreboardUpdateReason({ device, passiveStandby, recoveryLoaded, blockedRecovery,
    localSaveStatus, recoveryPending: unresolved(journalRef.current?.get()), activeTournament,
    liveVerified: verifiedLiveTournament === tournamentId && liveReadStatus === "connected" && remoteRecoveryRef.current?.verified && !tournamentError,
    hydrated, primaryReady, primaryPullStage, pullStatus, authorityConflict: authorityConflict || (device?.mode === "primary" && !isCurrentPrimary({ device: { ...device, id: deviceId }, deviceId, authority: authorityRef.current, tournamentId })),
    game: store.getState().game, syncStatus, queueStatus: matchSyncRef.current?.sync.getStatus().state,
    resultSyncStatus, resultDeletePending: resultDeletePending || Boolean(pendingResultDeleteRef.current), resultInFlight: Boolean(resultWritePromiseRef.current) }));
  useNavigationRisk("scoreboard", () => matchNavigationReasons({ game: store.getState().game, primary: device?.mode === "primary", recovery: blockedRecovery || recoveryPending || unresolved(journalRef.current?.get()), pull: primaryAssignmentPending || (device?.mode === "primary" && pullStatus !== "confirmed"), localSaveStatus, syncStatus, queueStatus: matchSyncRef.current?.sync.getStatus().state, resultStatus: resultSyncStatus, resultDeletePending: resultDeletePending || Boolean(pendingResultDeleteRef.current), resultInFlight: Boolean(resultWritePromiseRef.current) }));
  const canStartNewMatch = Boolean(
    primaryReady &&
    device?.mode === "primary" &&
    authorityMatchesDevice &&
    isPrimaryPullConfirmed(device, activeTournament?.id) &&
    !resultDeletePending &&
    resultSyncStatus === "saved" && !unresolved(localRecord) && localSaveStatus === "saved"
  );

  useEffect(() => {
    if (tabGranted !== true) return;
    let closed = false;
    const sync = createLatestStateSync({
      write: ({ syncAuthorityEpoch, ...state }) => protectUpdateOperation("live synchronization", async () => {
        const journal = journalRef.current;
        if (!journal || journal.scope.tournamentId !== activeTournament?.id || journal.get()?.epoch !== syncAuthorityEpoch || recoveryStageRef.current !== "ready") throw new Error("Recovery validation required");
        const generation = journal.generation();
        const old = journal.get();
        const guard = { allowed: [old?.baseline, old?.inFlight], recovered: recoveredWriteRef.current };
        journal.markSending(state);
        await journal.flush();
        if (closed || !sessionActive.current || journalRef.current !== journal || recoveryStageRef.current !== "ready") throw new Error("Scoring session closed or recovery changed");
        const acknowledgement = await pushMatchState(state, deviceId, activeTournament?.id, syncAuthorityEpoch, guard);
        if (!acknowledgement.written) {
          if (["recovery-lineage-conflict", "invalid-server-recovery-revision", "inactive-recovery-tournament"].includes(acknowledgement.reason) && journalRef.current === journal && journal.generation() === generation) recoveryStage("conflict");
          throw new Error(`Match state was not accepted: ${acknowledgement.reason || "unknown reason"}`);
        }
        journal.acknowledge(state, generation);
        if (journalRef.current === journal && journal.generation() === generation) recoveredWriteRef.current = false;
        return acknowledgement;
      }),
      onStatus: ({ state }) => { if (!closed) setSyncStatus(state); },
    });
    matchSyncRef.current = { tournamentId: activeTournament?.id, sync };
    return () => { closed = true; sync.cancelPending(); matchSyncRef.current = null; };
  }, [activeTournament?.id, deviceId, recoveryStage, tabGranted]);

  const restartLocked = restartSetup(remoteRecoveryRef.current?.remoteGame);
  const restarting = game.matchStatus !== "idle" && (restartLocked ||
    (game.lastCancellationRevision != null && localRecord?.baselineRevision === game.lastCancellationRevision));
  const canScore = device?.mode === "primary" && primaryReady && !resultDeletePending && !restarting && !cancelling;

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
    recoveredWriteRef.current = false;
    recoveredResultRef.current = false;
    retryRecoveredDeleteRef.current = false;
    // The existing tournament boundary resets control state alongside Redux.

    setResultDeletePending(false);
    resultWritePromiseRef.current = null;
    setResultSyncStatus("none");
    setLiveAuthority(null);
    setVerifiedLiveTournament(null);
    setPullDetails(null);
    setPullError("");
    setOperatorMessage("");
    setReview(null);
    setNotice("");
    setPullStatus("confirmed");
    setHydrated(false);
    dispatch(reset());
  }, [activeTournament?.id, dispatch]);

  useEffect(() => {
    if (device?.mode !== "primary" || !authorityMatchesDevice) {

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
    if (tabGranted !== true || device?.mode !== "primary" || !activeTournament?.id) return undefined;
    let cancelled = false;
    protectUpdateOperation("Primary authority initialization", () => initializeTournamentAuthority({ deviceId, tournamentId: activeTournament.id }))
      .catch((error) => {
        if (!cancelled) {
          console.error("Tournament authority initialization failed:", error);
          setAuthorityInitError({ tournamentId: activeTournament.id, message: error.message || "Unable to initialize Primary authority" });
        }
      });
    return () => { cancelled = true; };
  }, [device?.mode, activeTournament?.id, tabGranted, deviceId]);

  async function handlePullLatestMatch() {
    return protectUpdateOperation("mandatory Pull", async () => {
    if (!sessionActive.current || !tabGranted || unresolved(journalRef.current?.get())) { setPullError("Resolve the local recovery copy before pulling."); return; }
    setPullStatus("pulling");
    setPullError("");
    try {
      const result = await pullLatestMatchState({
        deviceId,
        tournamentId: activeTournament?.id,
        dispatch: action => { if (sessionActive.current) dispatch(action); },
        onHydrate: (hydratedState) => {
          suppressAutoSyncRevisionRef.current = Number(hydratedState?.revision);
        },
      });
      if (!sessionActive.current) return;
      setPullDetails(result);
      setPullStatus("pulled");
    } catch (error) {
      console.error("Latest match Pull failed:", error);
      setPullError(error.message || "Unable to Pull the latest match state");
      setPullStatus("failed");
    }

    });
  }

  async function confirmPulledState() {
    return protectUpdateOperation("restored-state confirmation", async () => {
    if (!sessionActive.current || !tabGranted || pullStatus !== "pulled") return;
    setPullStatus("confirming");
    try {
      await confirmLatestMatchState({
        deviceId,
        tournamentId: activeTournament?.id,
        authorityEpoch: pullDetails?.authorityEpoch,
      });
      setPullStatus("confirmed");
      setStaleLocalWarning("");
    } catch (error) {
      setPullError(error.message || "Unable to confirm the restored match state");
      setPullStatus("failed");
    }

    });
  }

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

  useEffect(() => {
    if (!canScore) return;
    return subscribeGameMutations((state, before) => {
      const journal = journalRef.current;
      if (!journal || recoveryStageRef.current !== "ready") return;
      const operation = state.matchFinished && !before.matchFinished
        ? resultIntent("save", getResultDocumentId(state), journal.get().epoch, resultExpectation(buildMatchResultPayload(state, null)))
        : journal.get()?.resultOperation;
      journal.capture(state, operation);
    });
  }, [canScore]);

  const queueMatchState = useCallback(state => {
    if (!primaryReady) return;
    journalRef.current?.capture(state);
    void matchSyncRef.current.sync.enqueue({ ...state, syncAuthorityEpoch: Number(liveAuthority?.epoch) }).catch((error) => {
      console.error("Match synchronization failed:", error);
    });
  }, [primaryReady, liveAuthority?.epoch]);

  function retryMatchSynchronization() {
    if (!primaryReady) return;
    const latestGame = store.getState().game;
    journalRef.current?.capture(latestGame);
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
    if (device?.mode !== "primary" || !primaryReady || !journalRef.current?.get()?.pendingLive) return;
    if (game.matchStatus === "idle") {
      // Publish a selected preparation once so the verified public and private views can bind
      // to the actual intended match. Position/format edits remain local until start.
      const scope = audioScope(game);
      if (!scope || remotePreparationRef.current === scope) return;
      remotePreparationRef.current = scope;
    } else if (!["live", "paused"].includes(game.matchStatus) && !game.matchFinished) return;
    queueMatchState(game);
  }, [game, hydrated, device?.mode, primaryReady, queueMatchState]);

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

  /* Standby watches assignment only, except while validating unresolved recovery. */
  useEffect(() => {
    let cancelled = false;
    if (!activeTournament?.id) {
      authorityRef.current = null;

      setHydrated(false);
      return undefined;
    }
    authorityRef.current = null;
    if (passiveStandby) {
      remoteRecoveryRef.current = null;
      remotePreparationRef.current = null;
      setLiveAuthority(null);
      setVerifiedLiveTournament(null);
      setHydrated(false);
      setLiveRead(null);
      setRecoveryServerInfo(null);
      // Never discard the durable journal. A clean former Primary must
      // revalidate it under the next authority epoch before scoring.
      if (recoveryLoaded && recoveryStageRef.current === "ready" && !unresolved(journalRef.current?.get())) recoveryStage("clean");
      return undefined;
    }
    if (device?.mode === "standby" && recoveryStageRef.current === "ready") {
      matchSyncRef.current?.sync.cancelPending();
      recoveryStage("waiting");
    }
    let lastRemoteGameKey = null;
    let lastRemoteFromCache = null;
    const unsubscribe = subscribeToLiveMatch({
      subscribe: onSnapshot,
      ref: tournamentLiveDoc(activeTournament.id),
      mode: device?.mode,
      recoveryPending,
      tabGranted,
      onData: (snap) => {
        if (cancelled) return;
        const currentDevice = deviceRef.current;
        receiveAudio(snap, activeTournament.id);
        setLiveRead({ tournamentId: activeTournament.id, status: liveSnapshotStatus(snap) });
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
        const journal = journalRef.current;
        const verified = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites &&
          Boolean(currentDevice?._serverVerified && activeTournament?._serverVerified);
        remoteRecoveryRef.current = { remoteGame, nextAuthority, verified, fromCache: snap.metadata.fromCache };
        if (snap.metadata.fromCache && recoveryStageRef.current === "ready") recoveredWriteRef.current = true;
        if (tabGranted === true && !recoveryLoaded) return;
        if (tabGranted && journal?.get()?.pendingCancellation) {
          recoveryStage("cancellation");
          setHydrated(true);
          return;
        }
        if (tabGranted === true && journal && recoveryStageRef.current !== "ready" &&
            recoveryStageRef.current !== "storage-error") {
          const record = journal.get();
          const verdict = inspectRecovery(record, {
            remote: remoteGame, authority: nextAuthority, device: currentDevice, scope: journal.scope,
            verified, pullConfirmed: isPrimaryPullConfirmed(currentDevice, activeTournament.id),
          });
          if (verdict !== "clean") {
            if (verdict === "equal" && record.pendingLive) journal.acknowledge(remoteGame);
            const stage = verdict === "equal" && !unresolved(journal.get()) ? "clean" : verdict;
            recoveryStage(stage);
            if (stage !== "clean") {
              setRecoveryServerInfo(verified ? { revision: remoteGame?.revision, score: remoteGame?.score, match: remoteGame?.prematch?.matchLabel, epoch: nextAuthority?.epoch } : null);
              setHydrated(true);
              return;
            }
          }
          if (verified && isCurrentPrimary({ device: { ...currentDevice, id: deviceId }, deviceId, authority: nextAuthority, tournamentId: activeTournament.id }) &&
              isPrimaryPullConfirmed(currentDevice, activeTournament.id)) {
            if (remoteGame) {
              suppressAutoSyncRevisionRef.current = Number(remoteGame.revision);
              dispatch(loadFullState(remoteGame));
            } else dispatch(reset());
            remotePreparationRef.current = audioScope(remoteGame);
            journal.initialize(store.getState().game, nextAuthority.epoch, remoteGame ?? null, true);
            recoveryStage("ready");
            setHydrated(true);
            return;
          }
        }
        if (journal && recoveryStageRef.current === "ready" && verified) {
          const record = journal.get();
          const currentOwner = isCurrentPrimary({ device: { ...currentDevice, id: deviceId }, deviceId, authority: nextAuthority, tournamentId: activeTournament.id });
          if (!currentOwner || !isPrimaryPullConfirmed(currentDevice, activeTournament.id) || Number(nextAuthority?.epoch) !== record?.epoch) {
            recoveryStage(unresolved(record) ? "authority-conflict" : "clean");
            matchSyncRef.current?.sync.cancelPending();
            if (unresolved(record)) { setHydrated(true); return; }
          } else if (unresolved(record)) {
            const token = stateToken(remoteGame);
            if (![record.baseline, record.inFlight, stateToken(record.game)].includes(token) && !(remoteGame && Number(remoteGame.revision) < Number(record.baselineRevision) && remoteGame.preparationSessionId === record.game.preparationSessionId)) {
              recoveryStage("conflict");
              setRecoveryServerInfo({ revision: remoteGame?.revision, score: remoteGame?.score, match: remoteGame?.prematch?.matchLabel, epoch: nextAuthority?.epoch });
              matchSyncRef.current?.sync.cancelPending();
              setHydrated(true);
              return;
            }
            // A remote acknowledgement can arrive before the local transaction
            // promise. Never hydrate an older snapshot over local pending points.
            if (connectionChanged) setSyncStatus("connected");
            setHydrated(true);
            return;
          }
        }
        if (journal && recoveryStageRef.current === "ready" && unresolved(journal.get()) && !verified) {
          setSyncStatus("cached");
          return;
        }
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
        const localIsPrimary = tabGranted === true && isCurrentPrimary({
          device: { ...currentDevice, id: deviceId },
          deviceId,
          authority: nextAuthority,
          tournamentId: activeTournament?.id,
        });
        const localAheadWhileDisconnected = !localIsPrimary && syncStatusRef.current === "failed" && local.matchStatus !== "idle" && Number(local.revision) > Number(remoteGame.revision);
        if (localAheadWhileDisconnected && remoteGame.lastCancellationRevision === local.lastCancellationRevision) {
          setStaleLocalWarning("This device has unsynchronized local points. They were not discarded. Verify the former Primary before continuing.");
          setHydrated(true);
          return;
        }
        const pullConfirmed = isPrimaryPullConfirmed(currentDevice, activeTournament.id);
        if (localIsPrimary && pullConfirmed && localIdentity && remoteIdentity === localIdentity && hasConflictingRallyRevision(remoteGame, local, remoteGame.revision)) {
          setStaleLocalWarning("The server has a different rally history at the same revision. Local history was retained. Verify the match and Pull before continuing.");
          setSyncStatus("failed");
          setHydrated(true);
          return;
        }
        const shouldHydrate = !localIsPrimary || (pullConfirmed && (local.matchStatus === "idle" && (!localIdentity || Number(remoteGame.revision) >= Number(local.revision)) || !localIdentity && local.matchStatus !== "idle" || remoteIdentity === localIdentity && Number(remoteGame.revision) >= Number(local.revision)));
        if (shouldHydrate && (tabGranted !== true || remoteGame.matchStatus !== "finished" || (currentDevice?.mode && currentDevice.mode !== "primary"))) {
          suppressAutoSyncRevisionRef.current = Number(remoteGame.revision);
          dispatch(loadFullState(remoteGame));
          if (verified && localIsPrimary && journal && recoveryStageRef.current === "ready" && !unresolved(journal.get()) && journal.get()?.baseline !== stateToken(remoteGame)) journal.initialize(store.getState().game, nextAuthority.epoch, remoteGame, true);
        }
        setSyncStatus(snap.metadata.fromCache ? "cached" : "connected");
        setHydrated(true);
      },
      onError: (error) => {
        invalidateAudio();
        remoteRecoveryRef.current = { ...remoteRecoveryRef.current, verified: false };
        setVerifiedLiveTournament(null);
        console.error("Live match listener failed:", error);
        if (!cancelled) {
          setLiveRead({ tournamentId: activeTournament.id, status: liveErrorStatus(error) });
          setSyncStatus("failed");
          setHydrated(true);
        }
      },
    });
    return () => { cancelled = true; invalidateAudio(); unsubscribe(); };
  }, [dispatch, activeTournament?.id, activeTournament?._serverVerified, device?.mode, device?._serverVerified, primaryAssignmentPending, authorityMatchesDevice, receiveAudio, invalidateAudio, recoveryLoaded, tabGranted, deviceId, recoveryStage, passiveStandby, recoveryPending]);

  /* ✅ 💓 HEARTBEAT (Only Active + Live Match) */
  useEffect(() => {
    const deviceRef = doc(db, "devices", deviceId);

    let intervalId;

    // ✅ Heartbeat allowed only when device participates in scoring
    const shouldHeartbeat =
      (device?.mode === "primary" || device?.mode === "active") && tabGranted === true &&
      game.matchStatus === "live";

    if (!shouldHeartbeat) {
      console.log("🛑 Heartbeat OFF (not needed)");
      return;
    }

    console.log("💓 Heartbeat ON");

    intervalId = setInterval(async () => {
      try {
        await protectUpdateOperation("device heartbeat", () => updateDoc(deviceRef, { lastHeartbeat: serverTimestamp() }));
        console.log("💓 Heartbeat sent");
      } catch (error) { console.error("Device heartbeat failed:", error); }
    }, 90000);

    // Cleanup when paused/ended or device becomes standby
    return () => {
      clearInterval(intervalId);
      console.log("🛑 Heartbeat stopped");
    };
  }, [device?.mode, game.matchStatus, tabGranted, deviceId]);

  /* 🏆 SET POPUP + ANNOUNCE */
  useEffect(() => {
    if (!game.lastSetResult) return


    setSetPopup(game.lastSetResult)

  }, [game.lastSetResult])

  function score(courtSide) {
    if (pendingResultDeleteRef.current || !canScore || game.matchFinished || !game.started || game.matchStatus !== "live") return;
    dispatch(addPoint(courtSide));
  }
  function saveMatchResult(state = game) {
    if (!sessionActive.current || tabGranted !== true) return;
    if (resultWritePromiseRef.current || pendingResultDeleteRef.current) return resultWritePromiseRef.current;
    const promise = persistMatchResult(state).finally(() => {
      if (resultWritePromiseRef.current === promise) resultWritePromiseRef.current = null;
    });
    resultWritePromiseRef.current = promise;
    return promise;
  }

  async function persistMatchResult(state) {
    return protectUpdateOperation("result persistence", async () => {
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
    const pending = journalRef.current?.get()?.resultOperation;
    if (pending?.type === "save" && pending.expected?.fingerprint && pending.expected.fingerprint !== resultExpectation(payload).fingerprint) { setResultSyncStatus("failed"); return; }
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

    if ((!journalRef.current?.get()?.resultOperation || sameResultPayload(existingResultSnap.data(), payload)) && isExistingResultAcknowledged({
      exists: existingResultSnap.exists(),
      fromCache: existingResultSnap.metadata.fromCache || existingResultSnap.metadata.hasPendingWrites,
      data: existingResultSnap.data(),
      resultDocumentId,
      documentId: matchRef.id,
      // Existing legacy completions have no recoverable rally records. Keep
      // their previous acknowledgement unless we actually have new history.
      expectedHistory: payload.rallyHistory.length || payload.gameInitialStates?.length ? payload : undefined,
    })) {
      tournamentData.cache.expect(tournamentId, "results", matchRef.id, compactResult({ ...existingResultSnap.data(), id: matchRef.id }));
      savedResultKeyRef.current = resultKey;
      if (primaryReady && journalRef.current?.get()?.resultOperation?.type === "save") { journalRef.current.setResult(null); recoveredResultRef.current = false; }
      setResultSyncStatus("saved");
      return;
    }
    if ((existingResultSnap.data()?.historyComplete && !payload.historyComplete) ||
        (existingResultSnap.data()?.stateHistoryComplete && !payload.stateHistoryComplete)) {
      setResultSyncStatus("failed");
      return;
    }
    if (!primaryReady || recoveryStageRef.current !== "ready") {
      setResultSyncStatus("pending");
      return;
    }

    setResultSyncStatus("syncing");
    const journal = journalRef.current;
    if (!journal?.get() || journal.scope.tournamentId !== tournamentId) return;
    const generation = journal.generation();
    if (recoveredResultRef.current && journal?.get()?.resultOperation?.id !== matchRef.id) { setResultSyncStatus("failed"); return; }
    const intent = resultIntent("save", matchRef.id, journal.get().epoch, resultExpectation(payload));
    if (recoveredResultRef.current && journal.get()?.resultOperation?.operationId && journal.get().resultOperation.operationId !== intent.operationId) {
      setResultSyncStatus("failed"); return;
    }
    journal.setResult(intent);
    try { await journal?.flush(); } catch { setResultSyncStatus("failed"); return; }
    if (journalRef.current !== journal || recoveryStageRef.current !== "ready") return;
    try {
      if (journal.get()?.pendingLive) {
        await matchSyncRef.current.sync.enqueue({ ...state, syncAuthorityEpoch: journal.get().epoch });
        await matchSyncRef.current.sync.flush();
      }
      if (journal.get()?.pendingLive || journalRef.current !== journal || recoveryStageRef.current !== "ready") throw new Error("Completed live state must be acknowledged before saving");
    } catch (error) { console.error(error); setResultSyncStatus("failed"); return; }
    const writePromise = savePermanentMatchResult({
      resultRef: matchRef,
      payload,
      tournamentId,
      resultDocumentId,
      guardExisting: true,
      recoveryGuard: { allowed: [journal?.get()?.baseline, journal?.get()?.inFlight, stateToken(state), stateToken(journal?.get()?.game)], recovered: recoveredResultRef.current },
      deviceId,
      expectedEpoch: Number(liveAuthority?.epoch),
    });

    try {
      await writePromise;
      if (resultOperationRef.current === operation) {
        tournamentData.cache.expect(tournamentId, "results", matchRef.id, compactResult({ ...payload, id: matchRef.id, resultDocumentId }));
        journal?.setResult(null, generation);
        recoveredResultRef.current = false;
        savedResultKeyRef.current = resultKey;
        setResultSyncStatus("saved");
      }
    } catch (error) {
      console.error("Failed to save match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("failed");
    }

    });
  }

  async function deleteMatchResult(resultRef) {
    return protectUpdateOperation("result deletion", async () => {
    if (!primaryReady || !resultRef || resultRef === true) return;
    const journal = journalRef.current;
    const generation = journal?.generation();
    const intent = journal?.get()?.resultOperation;
    if (intent?.type !== "delete") return;
    const operation = ++resultOperationRef.current;
    pendingResultDeleteRef.current = resultRef;
    setResultSyncStatus("syncing");
    try {
      await journal.flush();
      if (journalRef.current !== journal || recoveryStageRef.current !== "ready") return;
      if (journal.get()?.pendingLive) {
        await matchSyncRef.current.sync.enqueue({ ...journal.get().game, syncAuthorityEpoch: journal.get().epoch });
        await matchSyncRef.current.sync.flush();
      }
      if (journal.get()?.pendingLive || journalRef.current !== journal || recoveryStageRef.current !== "ready") throw new Error("Undo must be acknowledged before deleting its permanent result");
      await deletePermanentMatchResult({
        recoveryGuard: { allowed: [journal.get().baseline], recovered: recoveredResultRef.current },
        expectedResult: intent.expected,
        resultRef,
        tournamentId: activeTournament?.id,
        deviceId,
        expectedEpoch: Number(liveAuthority?.epoch),
      });
      if (resultOperationRef.current === operation) {
        tournamentData.cache.expect(activeTournament?.id, "results", resultRef.id, null);
        journal.setResult(null, generation);
        recoveredResultRef.current = false;
        pendingResultDeleteRef.current = null;
        setResultDeletePending(false);
        setResultSyncStatus("deleted");
      }
    } catch (error) {
      console.error("Failed to remove match result:", error);
      if (resultOperationRef.current === operation) setResultSyncStatus("delete-failed");
    }

    });
  }

  useEffect(() => {
    if (tabGranted !== true || device?.mode === "standby" || !hydrated || !game.matchFinished || store.getState().game !== game || (tabGranted && (!recoveryLoaded || (!recoveryReady && unresolved(journalRef.current?.get()))))) return;
    let resultKey;
    try {
      resultKey = getResultKey(activeTournament?.id, game);
    } catch (error) {
      console.error(error);

      setResultSyncStatus("failed");
      return;
    }
    if (savedResultKeyRef.current === resultKey || pendingResultDeleteRef.current) return;
    saveMatchResult(game);
  // Result attempts are driven by completion/authority transitions, not render-time callback identity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.matchFinished, game.prematch?.tournamentMatchId, activeTournament?.id, primaryReady, recoveryLoaded, recoveryReady, tabGranted, hydrated, device?.mode]);

  useEffect(() => {
    if (game.matchFinished && primaryReady && resultSyncStatus === "pending") saveMatchResult(game);
  // A retry is triggered by a genuine pending-to-ready transition.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryReady, resultSyncStatus, game.matchFinished]);

  useEffect(() => {
    if (!primaryReady || !retryRecoveredDeleteRef.current) return;
    retryRecoveredDeleteRef.current = false;
    void deleteMatchResult(pendingResultDeleteRef.current);
  // A recovered deletion is attempted once, not on every failed status update.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryReady]);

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
    return protectUpdateOperation("Undo and result recovery", async () => {
        if (pendingResultDeleteRef.current) return;
        if (game.matchStatus !== "live" && game.matchStatus !== "finished") return;
        if (!game.history?.length) return;
        if (!canScore) return;          // 🔒
        if (!confirmAction('Undo last point?')) return
        const wasFinished = game.matchFinished;
        let resultRef = null;
        let expectedDelete = wasFinished ? buildMatchResultPayload(game, null) : null;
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
            if (canonicalSnap.exists() && !canonicalSnap.metadata.fromCache && !canonicalSnap.metadata.hasPendingWrites && !expectedDelete.rallyHistory.length &&
                canonicalSnap.data()?.tournamentMatchId === getTournamentMatchIdentity(game) &&
                sameResultPayload(canonicalSnap.data(), { setResults: expectedDelete.setResults, gamesWon: expectedDelete.gamesWon })) expectedDelete = canonicalSnap.data();
            if (!canonicalSnap.exists()) {
              const legacyId = getLegacyResultDocumentId(game);
              if (legacyId && legacyId !== resultDocumentId) {
                const legacyRef = tournamentSubDoc(activeTournament.id, "matchResults", legacyId);
                const legacySnap = await getDoc(legacyRef);
                const legacyIdentity = legacySnap.data()?.tournamentMatchId || legacySnap.data()?.matchId;
                if (legacySnap.exists() && legacyIdentity === getTournamentMatchIdentity(game)) {
                  resultRef = legacyRef;
                  if (!legacySnap.metadata.fromCache && !legacySnap.metadata.hasPendingWrites && !expectedDelete.rallyHistory.length && sameResultPayload(legacySnap.data(), { setResults: expectedDelete.setResults, gamesWon: expectedDelete.gamesWon })) expectedDelete = legacySnap.data();
                }
              }
            }
          } catch (error) {
            console.error("Failed to resolve completed match result:", error);
          }
          const current = store.getState().game;
          if (previousTournamentIdRef.current !== activeTournament?.id || recoveryStageRef.current !== "ready" || Number(authorityRef.current?.epoch) !== Number(liveAuthority?.epoch) || !current.matchFinished || current.prematch?.tournamentMatchId !== game.prematch?.tournamentMatchId) {
            return;
          }
        }

        if (wasFinished && resultRef) {
          journalRef.current?.setResult(resultIntent("delete", resultRef.id, Number(liveAuthority?.epoch), resultExpectation(expectedDelete)));
          try { await journalRef.current?.flush(); } catch { pendingResultDeleteRef.current = null; setResultDeletePending(false); setResultSyncStatus("failed"); return; }
        }
        if (!sessionActive.current || !journalRef.current) return;
        dispatch(undo())
        if (wasFinished) journalRef.current?.capture(store.getState().game);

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

    });
  }

  function handleSwap(team) {
    if (!canScore) return;
    dispatch(swapPlayers(team));
  }

  function reviewFor(kind) {
    const journal = journalRef.current;
    const record = journal?.get();
    const current = store.getState().game;
    const remote = remoteRecoveryRef.current;
    const owner = deviceRef.current;
    if (!canScore || !sessionActive.current || !primaryReady || recoveryStageRef.current !== "ready" ||
        !record || record.pendingCancellation || record.epoch !== authorityRef.current?.epoch ||
        !isCurrentPrimary({ device: { ...owner, id: deviceId }, deviceId, authority: authorityRef.current, tournamentId }) ||
        !isPrimaryPullConfirmed(owner, tournamentId) || tournamentError ||
        journal.key !== recoveryKeyValue || record.scope.userId !== auth.currentUser?.uid ||
        record.resultOperation || pendingResultDeleteRef.current || resultWritePromiseRef.current ||
        !["none","deleted"].includes(resultSyncStatus) || localSaveStatus !== "saved" ||
        current !== game || stateToken(current) !== stateToken(record.game)) return null;

    const local = kind === "start" && [2, 3].includes(current.gameNumber) &&
      (navigator.onLine === false || remote?.fromCache === true);
    const queue = matchSyncRef.current?.sync.getStatus();
    if (local) {
      // A delayed publication is normal offline. Never treat a rejected
      // owner, attempt or recovery lineage as a connectivity failure.
      if (!queue || (queue.state === "failed" && !["unavailable", "deadline-exceeded"].includes(queue.error?.code)) ||
          !["cached", "connected"].includes(liveReadStatus) ||
          owner.deviceId !== deviceId || owner.userId !== record.scope.userId ||
          record.key !== journal.key || recoveryKey(record.scope) !== journal.key ||
          !continuationMatches(current, record, remote?.remoteGame)) return null;
    } else if (!owner._serverVerified || !remote?.verified || verifiedLiveTournament !== tournamentId ||
        navigator.onLine === false || record.inFlight || queue?.state !== "synced" ||
        record.baseline !== stateToken(remote.remoteGame)) return null;
    const details = kind === "start" ? startReview(current, activeTournament, tournamentData.cache.read(tournamentId), local) : null;
    if (kind === "start" ? !details || remote.remoteGame?.preparationSessionId !== game.preparationSessionId :
        cancellationReason(current) || journal.updateBlocked() || record.baseline !== stateToken(current)) return null;
    return { kind, local, details, key: journal.key, epoch: record.epoch, generation: journal.generation(),
      token: stateToken(current), baseline: record.baseline };
  }

  function openReview(kind) {
    const next = reviewFor(kind);
    setNotice(next ? "" : kind === "start" && game.gameNumber > 1
      ? "Wait for local recovery to save. Verify the current match, Primary and Pull before retrying. Reconnect if blocked."
      : "Verify match setup, Primary Pull, connectivity and synchronization, then try again.");
    setReview(next);
  }

  function handleStartGame() { openReview("start"); }

  function confirmReview() {
    setReview(null);
    if (!review || JSON.stringify(reviewFor(review.kind)) !== JSON.stringify(review)) {
      setNotice(review?.kind === "cancel" && navigator.onLine === false
        ? "Cancellation not sent. Reconnect and wait for synchronization before retrying."
        : "Setup, authority or synchronization changed. Verify Primary Pull and review again.");
      return;
    }
    if (review.kind === "start") { setNotice(""); dispatch(startMatch()); }
    else void processCancellation(false);
  }

  async function processCancellation(reconcile) {
    if (cancellationLock.current || !sessionActive.current) return;
    if (navigator.onLine === false) { setNotice("Reconnect before checking cancellation."); return; }
    const journal = journalRef.current;
    const active = () => sessionActive.current && journalRef.current === journal && journal.key === recoveryKeyValue;
    cancellationLock.current = true;
    setCancelling(true);
    setNotice("Verifying cancellation with the server...");
    try {
      await protectUpdateOperation("match cancellation", async () => {
        const record = reconcile ? journal.get() : journal.beginCancellation(cancellationSession());
        if (!record?.pendingCancellation || record.key !== journal.key || recoveryKey(record.scope) !== journal.key || record.scope.userId !== auth.currentUser?.uid) throw Error("Missing cancellation intent.");
        recoveryStage("cancellation");
        matchSyncRef.current?.sync.cancelPending();
        await journal.flush();
        if (!active()) return;
        let next, outcome, authority, denial;
        if (reconcile) {
          const snapshot = await getDocFromServer(tournamentLiveDoc(tournamentId));
          if (!active() || snapshot.data()?.tournamentId !== tournamentId || snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache ||
              snapshot.data()?.revision !== snapshot.data()?.gameState?.revision) throw Error("Unverified snapshot.");
          next = snapshot.data().gameState;
          authority = snapshot.data().authority;
          outcome = cancellationOutcome(record, next, authority);
          if (outcome === "blocked") throw Error("The server score or authority differs. Verify the match and Primary before retrying.");
          if (outcome === "retry") {
            if (!isPrimaryPullConfirmed(deviceRef.current,tournamentId) ||
                !window.confirm("The original score is still on the server. Retry the same cancellation?")) {
              setNotice("Cancellation is unresolved. Recheck online before continuing.");
              return;
            }
          }
        }
        if (!reconcile || outcome === "retry") {
          let submissions = 0;
          try {
            next = await cancelMatch({ db, auth, record, onSubmit: () => { submissions++; }, active: () => active() && navigator.onLine !== false &&
              deviceRef.current?._serverVerified && deviceRef.current.mode === "primary" &&
              authorityRef.current?.epoch === record.epoch && isPrimaryPullConfirmed(deviceRef.current,tournamentId) });
            outcome = "committed";
            authority = authorityRef.current;
          } catch (error) {
            // An earlier transmission may have committed even if a retry fails.
            if (!active() || reconcile || submissions > 1 ||
                (submissions === 1 && error.code !== "permission-denied")) throw error;
            next = record.game;
            outcome = "rejected";
            denial = error.code === "permission-denied"
              ? "Server denied cancellation. Verify Primary Pull, permissions, deployed cancellation rules and existing results before retrying."
              : operationErrorMessage(error, "cancel the match");
            authority = authorityRef.current;
          }
        }
        if (!active()) return;
        const observed = remoteRecoveryRef.current;
        if (observed?.verified && observed.remoteGame?.revision > next.revision) {
          next = observed.remoteGame;
          authority = observed.nextAuthority;
          outcome = "superseded";
        }
        if (outcome === "committed") invalidateAudio();
        await journal.resolveCancellation(record, next, authority?.epoch ?? record.epoch);
        if (!active()) return;
        // The blocked audio controller and new preparation retire queued speech.
        // Keep the received idle snapshot as the baseline for the restart.
        remotePreparationRef.current = audioScope(next);
        suppressAutoSyncRevisionRef.current = next.revision;
        dispatch(loadFullState(next));
        setShowHistory(false);
        setInspectLocal(false);
        const owner = authorityRef.current?.epoch === record.epoch && authority?.epoch === record.epoch &&
          authority?.deviceId === deviceId && deviceRef.current?.mode === "primary" &&
          isPrimaryPullConfirmed(deviceRef.current,tournamentId);
        recoveryStage(owner ? "ready" : "clean");
        setNotice(outcome === "rejected" ? "Score preserved. " + denial :
          outcome === "committed" && restartSetup(next) ? "Match cancelled. Prematch Setup is ready. Review the same fixture before restarting." :
          "Server state has advanced. Verify the latest match and Primary assignment.");
      });
    } catch (error) {
      if (active()) {
        const pending = journal.get()?.pendingCancellation;
        const reason = error.name === "QuotaExceededError" || journal.updateBlocked() && !pending
          ? "Local recovery is not saved. Check browser storage and keep this tab open."
          : operationErrorMessage(error, "verify cancellation");
        setNotice(pending ? reason + " Keep this browser’s data and select Check cancellation when online."
          : "Cancellation not sent. Score preserved. " + reason);
      }
    } finally {
      cancellationLock.current = false;
      setCancelling(false);
    }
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
    return protectUpdateOperation("new match preparation", async () => {
    if (preparationLock.current) return;
    setOperatorMessage(feedback("", "error", "new"));
    if (pendingResultDeleteRef.current || unresolved(journalRef.current?.get())) { setOperatorMessage(feedback("Finish result deletion and resolve local recovery before preparing another match.", "error", "new")); return; }
    if (!authorityMatchesDevice || !isPrimaryPullConfirmed(device, activeTournament?.id)) {
      setOperatorMessage(feedback("Pull and confirm the latest match state before starting a new match.", "error", "new"));
      return;
    }
    if (!canStartNewMatch) {
      setOperatorMessage(feedback("The previous match result is not confirmed yet. Retry saving it before starting the next match.", "error", "new"));
      return;
    }
    preparationLock.current = true;
    try {
    try { await journalRef.current?.flush(); } catch { setOperatorMessage(feedback("Local recovery storage is not confirmed.", "error", "new")); return; }
    if (!sessionActive.current || !journalRef.current || !primaryReady || unresolved(journalRef.current?.get())) { setOperatorMessage(feedback("Primary or recovery safety changed. Verify the assignment and resolve recovery.", "error", "new")); return; }
    const completedIdentity = game.prematch?.tournamentMatchId || game.prematch?.matchId || null;
    obsoleteRemoteIdentityRef.current = completedIdentity;
    // reset local scoring engine
    invalidateAudio();
    dispatch(startNewMatch());
    queueMatchState(store.getState().game);
    savedResultKeyRef.current = null;
    setResultSyncStatus("none");
    setOperatorMessage(feedback("New match preparation started locally. Wait for synchronization.", "info", "new"));
    } finally { preparationLock.current = false; }
    });
  }

  useEffect(() => {
    if (game.matchStatus === "idle" && game.prematch?.matchId) {
      obsoleteRemoteIdentityRef.current = null;
    }
  }, [game.matchStatus, game.prematch?.matchId]);

  async function manualPull() {
    return protectUpdateOperation("manual Pull", async () => {
    setOperatorMessage(feedback("", "error", "pull"));
    const journal = journalRef.current;
    if (!primaryReady || unresolved(journal?.get())) {
      setOperatorMessage(feedback("Resolve pending local recovery and verify Primary authority before pulling.", "error", "pull"));
      return;
    }
    try {
      const result = await pullLatestMatchState({
        deviceId, tournamentId: activeTournament.id, dispatch: action => { if (sessionActive.current) dispatch(action); },
        onHydrate: state => { suppressAutoSyncRevisionRef.current = Number(state.revision); },
      });
      if (journalRef.current !== journal) return;
      journal.initialize(store.getState().game, result.authorityEpoch, result.game, true);
      setOperatorMessage(feedback("Latest match state pulled from the server.", "success", "pull"));
    } catch (error) { setOperatorMessage(feedback(operationErrorMessage(error, "pull the latest state"), "error", "pull")); }

    });
  }

  async function resolveRecovery(discard = false) {
    return protectUpdateOperation("recovery resolution", async () => {
    setOperatorMessage(feedback("", "error", "recovery"));
    const journal = journalRef.current;
    const record = journal?.get();
    const remote = remoteRecoveryRef.current;
    if (!journal || !remote?.verified || !tabGranted || !navigator.onLine) { setOperatorMessage(feedback("Recovery requires a verified server state, connection and authorized tab.", "error", "recovery")); return; }
    if (discard) {
      if (!confirmAction("Discard this local recovery copy? Unsynchronized points or result operations will be lost.")) return;
      await journal.discard();
      recoveryStage("clean");
      // Reload the validated server state, not the discarded local copy.
      window.location.reload();
      return;
    }
    const verdict = inspectRecovery(record, {
      remote: remote.remoteGame, authority: remote.nextAuthority, device, scope: journal.scope,
      verified: remote.verified && device?._serverVerified && activeTournament?._serverVerified,
      pullConfirmed: isPrimaryPullConfirmed(device, activeTournament.id),
    });
    if (!["resume", "equal"].includes(verdict)) { setOperatorMessage(feedback("Recovery cannot be restored because its lineage or authority is not verified. Review the local and server states.", "error", "recovery")); return; }
    // A journaled deletion before Undo was committed must not delete a result
    // while the local match is still completed.
    if (record.resultOperation?.type === "delete" && record.game.matchFinished) {
      journal.setResult(null);
    }
    suppressAutoSyncRevisionRef.current = Number(record.game.revision);
    dispatch(loadFullState(record.game));
    recoveredWriteRef.current = true;
    recoveredResultRef.current = Boolean(record.resultOperation);
    recoveryStage("ready");
    if (record.resultOperation?.type === "delete" && !record.game.matchFinished) {
      pendingResultDeleteRef.current = tournamentSubDoc(activeTournament.id, "matchResults", record.resultOperation.id);
      setResultDeletePending(true);
      retryRecoveredDeleteRef.current = true;
      setResultSyncStatus("delete-failed");
    }
    if (journal.get()?.pendingLive && !(record.game.matchStatus === "idle" &&
        audioScope(record.game) === audioScope(remote.remoteGame))) {
      void matchSyncRef.current.sync.enqueue({ ...record.game, syncAuthorityEpoch: record.epoch }).catch(console.error);
    }

    });
  }

  const reviewInvalid = review && !reviewStillCurrent(review, {
    key: recoveryKeyValue, token: stateToken(game), epoch: liveAuthority?.epoch,
    ready: canScore && !tournamentError && (review.local
      ? ["cached", "connected"].includes(liveReadStatus)
      : liveReadStatus === "connected" && device?._serverVerified),
    details: review.details && startReview(game,activeTournament,tournamentData.data,review.local),
  });
  useEffect(() => {
    if (reviewInvalid) { setReview(null); setNotice("Setup or authority changed. Review again."); }
  }, [reviewInvalid]);

  const tournamentMessage = tournamentWaitingMessage(activeTournament, tournamentError, device?.permissions?.includes("admin"));
  if (!activeTournament) return <div><div className="round-info" role={tournamentError ? "alert" : "status"}>{tournamentMessage}<GuideHelp sectionId="display-connection" label="Troubleshoot tournament connection" /></div>
    <AudioPlaybackStatus audio={audio} />
    <PrimaryPullSteps device={device} primaryAssignmentPending={false} tabGranted={tabGranted} />
  </div>;
  if (!hydrated && device?.mode !== "standby") {
    return <div><div role={["error", "permission-denied"].includes(liveReadStatus) ? "alert" : "status"}>{liveConnectionMessage(liveReadStatus) || "Verifying local recovery and restoring match state…"}</div>
      <AudioPlaybackStatus audio={audio} />
      <PrimaryPullSteps device={device} primaryAssignmentPending={false} tabGranted={tabGranted} />
    </div>
  }
  const readOnlyDevice = device?.mode !== "primary";
  const restriction = readOnlyDescription(device);
  const waiting = device?.mode === "standby" ? (passiveStandby ? "" : liveConnectionMessage(liveReadStatus)) : readOnlyDevice ? readOnlyWaitingMessage(liveReadStatus, liveAuthority, game) : liveConnectionMessage(liveReadStatus, hasDisplayedMatch(game));
  const cancelUnavailable = cancellationReason(game) ||
    (!canScore || !isPrimaryPullConfirmed(device, tournamentId) ? "Confirm Primary Pull and resolve recovery." :
      liveReadStatus !== "connected" || !device?._serverVerified || !activeTournament._serverVerified || tournamentError
        ? "Reconnect and verify the active tournament." :
      localSaveStatus !== "saved" || unresolved(localRecord) || localRecord?.inFlight ||
      !["none","deleted"].includes(resultSyncStatus) || syncStatus === "failed" || syncStatus === "syncing"
        ? "Wait for scoring, local recovery and result synchronization." : "");
  const showCourt = device?.mode !== "standby" && (readOnlyDevice ? hasDisplayedMatch(game) : primaryReady || Boolean(primaryAssignmentPending && pullDetails?.hasLiveMatch) || (tabGranted !== true && hasDisplayedMatch(game)));

  return (
    <div className="app-root">
      <ActiveTournamentBanner compact />
      {review && !reviewInvalid && <MatchReview details={review.details} onBack={() => setReview(null)} onConfirm={confirmReview} />}
      {notice && <div ref={noticeRef} className="primary-pull-panel" role="status">{notice}</div>}
      {localRecord?.pendingCancellation && tabGranted && !cancelling && <section className="primary-pull-panel error" role="alert">
        <p>Cancellation pending for {localRecord.game.prematch.matchLabel}. Scoring is locked. Reconnect to check the server. Keep this browser's data.</p>
        <button onClick={() => processCancellation(true)}>Check cancellation</button>
      </section>}
      {restarting && <p role="status">Waiting for the server to confirm the new 0-0 start.</p>}
      <GuideHelp sectionId={device?.mode === "primary" ? "scoring" : device?.mode === "standby" ? "standby-referee" : device?.mode === "active" ? "active-mode" : "projector"} label="Scoreboard help" />
      {device?.mode === "standby" && <section className="primary-pull-panel info" role="status">
        <h2>Standby Mode</h2>
        <p>{device?._serverVerified && activeTournament?._serverVerified ? "Device and tournament server confirmed." : "Waiting for device and tournament server verification."}</p>
        <p>Waiting for Primary assignment. {passiveStandby ? "Continuous score synchronization is inactive." : "Only outstanding local recovery is being validated; scoring is locked."}</p>
        <p>After promotion, open Scoreboard (or stay here), Pull Latest Match State, review it and select Confirm Restored State before scoring.</p>
        {!recoveryLoaded && tabGranted === true && <p>Checking local recovery storage.</p>}
      </section>}
      <AudioPlaybackStatus audio={audio} />
      <GuideHelp sectionId="primary-audio" label="Audio playback help" />
      {tournamentError && <div className="primary-pull-panel error" role="alert">{tournamentMessage}</div>}
      {waiting && <div className="primary-pull-panel info" role={["error", "permission-denied"].includes(liveReadStatus) ? "alert" : "status"}>{waiting}</div>}
      {tabGranted !== true && !hasPendingPrimaryPull(device) && !primaryAssignmentPending && <div role="alert">Scoring is read-only in this tab. Close the other scoring tab and reload. A supported browser lock is required.</div>}
      {tabGranted && device?.mode === "primary" && recoveryView.stage === "clean" && !primaryAssignmentPending && <div role="status">Waiting for server-verified device, active tournament and live state.</div>}
      {tabGranted && recoveryLoaded && <div role="status">Local recovery: {localSaveStatus} · Cloud: {localRecord?.pendingLive ? "pending local state" : passiveStandby ? "score synchronization inactive" : syncStatus}{localRecord?.resultOperation ? " · Pending result " + localRecord.resultOperation.type : ""}</div>}
      {localSaveStatus === "failed" && <div role="alert">Local recovery could not be saved. Do not close or refresh. <button onClick={() => journalRef.current?.flush().catch(console.error)}>Retry local storage</button></div>}
      {blockedRecovery && !localRecord?.pendingCancellation && <div className="primary-pull-panel error" role="alert">
        <strong>Local recovery: {recoveryView.stage}. Scoring and publishing are locked.</strong>
        <GuideHelp sectionId="recovery-conflict" label="Recovery conflict help" />
        <p>{recoveryView.stage === "authority-conflict" ? "Primary ownership, epoch or mandatory Pull no longer matches the local copy." :
          recoveryView.stage === "conflict" ? "The server match/session or revision differs from the recorded lineage. Automatic merging is unsafe." :
          recoveryView.stage === "waiting" ? "Awaiting fresh server confirmation." :
          recoveryView.stage === "storage-error" ? "Recovery storage could not be verified. Reload after restoring browser storage access." :
          "Server state is compatible with this local copy. Confirm restoration to continue."}</p>
        {recoveryServerInfo && <p>Server match: {recoveryServerInfo.match || "Unselected"} · Score {recoveryServerInfo.score?.teamA ?? "-"}–{recoveryServerInfo.score?.teamB ?? "-"} · Revision {recoveryServerInfo.revision ?? "none"} · Epoch {recoveryServerInfo.epoch ?? "none"}</p>}
        <button onClick={() => setInspectLocal(value => !value)}>Inspect local recovery</button>
        {inspectLocal && localRecord?.game && <><p>Local score: {localRecord.game.score?.teamA}–{localRecord.game.score?.teamB} · Revision {localRecord.game.revision} · Epoch {localRecord.epoch}</p>{localRecord.game.score && <MatchHistoryView game={localRecord.game} />}</>}
        {["resume", "equal"].includes(recoveryView.stage) && <button onClick={() => resolveRecovery().catch(error => setOperatorMessage(feedback(operationErrorMessage(error, "restore recovery"), "error", "recovery")))}>Restore and resume verified recovery</button>}
        {recoveryView.stage !== "storage-error" && <button onClick={() => resolveRecovery(true).catch(error => setOperatorMessage(feedback(operationErrorMessage(error, "resolve recovery"), "error", "recovery")))}>Discard local copy</button>}
        {operatorMessage?.target === "recovery" && <Message severity={operatorMessage.severity}>{operatorMessage.text}</Message>}
      </div>}
      <PrimaryPullSteps device={device} primaryAssignmentPending={primaryAssignmentPending} primaryReady={primaryReady}
        pullDetails={pullDetails} pullStatus={pullStatus} pullError={pullError} tabGranted={tabGranted}
        recoveryBlocked={blockedRecovery || unresolved(localRecord)} onPull={handlePullLatestMatch} onConfirm={confirmPulledState} />
      {authorityConflict && authorityInitializationError && (
        <div className="primary-pull-panel error" role="alert">Primary authority initialization failed: {authorityInitializationError}. Check the connection or ask Admin to verify the assignment.</div>
      )}
      {authorityConflict && verifiedLiveTournament === activeTournament.id && (
        <div className="primary-pull-panel error" role="alert">
          {liveAuthority?.deviceId ? "Primary authority does not match this device. Verify the assignment with Admin." : "No Primary authority for this tournament yet. Wait for initialization or ask Admin to verify the assignment."}
        </div>
      )}
      {!authorityConflict && device?.mode && device.mode !== "primary" && (
        <div className="primary-pull-panel info" role="status">
          <strong>{restriction.title}</strong> {restriction.guidance}
        </div>
      )}
      {operatorMessage?.target === "new" && operatorMessage.severity !== "error" && game.matchStatus === "idle" && !game.prematch?.matchId && <Message severity={operatorMessage.severity}>{operatorMessage.text}</Message>}
      {staleLocalWarning && <Message severity="warning">{staleLocalWarning}</Message>}

        {!blockedRecovery && showCourt && <ScoreboardLayout
          game={game}
          device={device}
          scoreboardRoute
          canScore={canScore}
          canPrepareMatch={canScore && device?._serverVerified && verifiedLiveTournament === activeTournament.id}
          tournamentData={{ ...tournamentData, restartLocked }}
          score={score}
          undo={undoLast}
          announceScore={announceCurrentScore}
          canAnnounce={audio.selected && audio.initialized}
           pause={handlePause}
           resume={handleResume}
          manualSync={manualPull}
          operatorMessage={operatorMessage}
          syncStatus={syncStatus}
          resultSyncStatus={resultSyncStatus}
          onRetrySync={retryMatchSynchronization}
          onRetryResult={() => saveMatchResult(store.getState().game)}
          onRetryResultDelete={() => deleteMatchResult(pendingResultDeleteRef.current)}
          setPopup={setPopup}
          setSetPopup={setSetPopup}
          announceMatchResult={announceMatchResult}
          readOnly={!recoveryReady && device?.mode === "primary"}
          onSwap={handleSwap}
           onStartGame={handleStartGame}
          onSetPopupClose={handleSetPopupClose}
          onStartNewMatch={handleStartNewMatch}
          canStartNewMatch={canStartNewMatch}
          showHistory={showHistory}
          setShowHistory={setShowHistory}
        />}

        {authorityMatchesDevice && tabGranted && !blockedRecovery && ["live","paused"].includes(game.matchStatus) &&
          <section className="cancel-controls">
            <span>{cancelUnavailable || "Discard Game 1 and correct the setup."}</span>
            <button className="cancel-match" disabled={Boolean(cancelUnavailable)} onClick={() => openReview("cancel")}>Cancel Match</button>
          </section>}

        {!blockedRecovery && showCourt && showHistory && (
          <MatchHistoryView
            game={game}
            isPopup={true}
            onClose={()=>setShowHistory(false)}
          />
        )}

        {!blockedRecovery && showCourt && swapPopup && (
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
