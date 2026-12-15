import { protectUpdateOperation, updateGate } from "./useUpdateGate.js";
import { useCallback, useEffect, useState, useRef } from "react";
import { getDocFromServer } from "firebase/firestore";
import { tournamentLiveDoc } from "./tournament";
import { audioScope, assignmentMatches, createAudioController } from "./audioManagement";
import { createSpeechOutput } from "./speak";
import { getDeviceId } from "./device";

export function isServerVerified(snap) {
  return Boolean(snap && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites);
}

const TEST_ANNOUNCEMENT = "This is an audio test.";
const INITIALIZATION_ANNOUNCEMENT = "Audio initialized.";
const liveRevision = data => Number(data?.revision ?? data?.gameState?.revision ?? -1);

function samePreviewState(previous, fresh) {
  return audioScope(previous?.gameState) === audioScope(fresh?.gameState) &&
    liveRevision(previous) === liveRevision(fresh) &&
    Number(previous?.audioAssignment?.revision) === Number(fresh?.audioAssignment?.revision);
}

// The existing scoreboard/projector listener feeds this hook. No listener,
// timer polling or Firestore write is introduced for audio playback.
export function useMatchAudio({ tournamentId, device, blocked = false, expectedScope, publicView = false }) {
  const [snapshot, setSnapshot] = useState(null);
  const [initialized, setInitialized] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [error, setError] = useState("");
  const [output] = useState(() => createSpeechOutput({ onError: setError, onActivity: updateGate.notify,
    // An autoplay refusal invalidates only the local playback permission, not
    // the authoritative assignment. The operator can initialize again.
    onPlaybackBlocked: () => setInitialized(false) }));
  const [controller] = useState(() => createAudioController(output));
  const latest = useRef(null);
  const activeRequest = useRef(0);

  const receive = useCallback((snap, id) => {
    const pendingOnly = Boolean(snap?.metadata.hasPendingWrites && !snap.metadata.fromCache);
    if (pendingOnly) controller.pausePending();
    else if (!isServerVerified(snap)) controller.suspend();
    setSnapshot({ tournamentId: id, data: snap?.data(), verified: isServerVerified(snap), pendingOnly });
  }, [controller]);
  const invalidate = useCallback(() => {
    activeRequest.current++;
    controller.suspend();
    setSnapshot(null);
  }, [controller]);

  useEffect(() => {
    const cancelRequest = () => { activeRequest.current++; };
    const disconnected = () => { controller.suspend(); setOnline(false); setSnapshot(null); cancelRequest(); };
    const connected = () => { setOnline(true); };
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", connected);
    return () => {
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", connected);
      controller.suspend();
      cancelRequest();
    };
  }, [controller]);

  const currentDevice = device ? { ...device, id: getDeviceId() } : null;
  // Before the active tournament loads, both IDs can be undefined. An equal
  // pair of missing IDs must not be treated as a valid audio snapshot.
  const currentSnapshot = tournamentId && snapshot?.tournamentId === tournamentId ? snapshot : null;
  const data = currentSnapshot?.data ?? null;
  const verified = Boolean(currentSnapshot?.verified && device?._serverVerified);
  const pendingOnly = Boolean(currentSnapshot?.pendingOnly && device?._serverVerified);
  const scopeBlocked = blocked || (expectedScope !== undefined && audioScope(data?.gameState) !== expectedScope);
  const selected = verified && online && !scopeBlocked && assignmentMatches({ assignment: data?.audioAssignment, game: data?.gameState, authority: data?.authority, device: currentDevice, tournamentId });

  useEffect(() => {
    const input = { data, verified, pendingOnly, online, initialized, device: device ? { ...device, id: getDeviceId() } : null, tournamentId, blocked: scopeBlocked, expectedScope };
    latest.current = input;
    controller.observe(input);
  }, [controller, data, verified, pendingOnly, online, initialized, device, tournamentId, scopeBlocked, expectedScope]);

  async function manual(text, initialize = false, preview = false) {
    return protectUpdateOperation("audio initialization or announcement", async () => {
    if (!selected || !navigator.onLine) return;
    // Assignment changes do not reset a still-initialized screen session.
    if (initialize && initialized) return;
    if (preview && !initialized) {
      setError("Initialize audio before testing the selected voice.");
      return;
    }
    if (preview && output.isBusy()) {
      setError("Wait until the current announcement finishes before testing audio.");
      return;
    }
    if (initialize) {
      if (!window.speechSynthesis || !globalThis.SpeechSynthesisUtterance) {
        setError("Speech synthesis is unavailable in this browser.");
        return;
      }
      // User gesture unlocks speech on browsers that require it; no speech
      // is produced until fresh server authorization has been verified.
      window.speechSynthesis?.resume();
    }
    const request = ++activeRequest.current;
    let timer;
    try {
      const snap = await Promise.race([
        getDocFromServer(tournamentLiveDoc(tournamentId, publicView)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Audio verification timed out")), 5000); }),
      ]);
      const input = latest.current;
      if (request !== activeRequest.current || !navigator.onLine || !input || input.tournamentId !== tournamentId) return;
      const fresh = { ...input, data: snap.data(), pendingOnly: false, verified: isServerVerified(snap) && input.device?._serverVerified, initialized: initialize || input.initialized,
        blocked: input.blocked || (input.expectedScope !== undefined && audioScope(snap.data()?.gameState) !== input.expectedScope) };
      if (preview) {
        // Preview must not start, re-baseline or cancel an authorized rally.
        // Verify the same assignment using the existing one-time server read,
        // then use the already-ready controller without advancing its revision.
        if (!fresh.verified || !fresh.online || !fresh.initialized || fresh.blocked ||
            !assignmentMatches({ assignment: fresh.data?.audioAssignment, game: fresh.data?.gameState,
              authority: fresh.data?.authority, device: fresh.device, tournamentId })) {
          controller.suspend();
          setError("Audio is no longer authorized on this device.");
        } else if (output.isBusy() || !input.verified || input.pendingOnly || !samePreviewState(input.data, fresh.data)) {
          setError("Wait until live announcements are up to date and playback is idle before testing audio.");
        } else if (controller.manual(text)) {
          setError("");
        } else {
          setError("Audio is not ready. Wait for server confirmation and try again.");
        }
        return;
      }
      if (controller.observe({ ...fresh, baselineOnly: true })) {
        if (initialize) setInitialized(true);
        setError("");
        controller.manual(typeof text === "function" ? text(snap.data()?.gameState) : text);
      } else setError("Audio is no longer authorized on this device.");
    } catch {
      if (request === activeRequest.current) {
        controller.suspend();
        setError("Audio verification failed. Reconnect and try again.");
      }
    } finally { clearTimeout(timer); }

    });
  }
  return { receive, invalidate, selected, initialized, error, voicePreference: output.voicePreference,
    initialize: () => manual(INITIALIZATION_ANNOUNCEMENT, true), test: () => manual(TEST_ANNOUNCEMENT, false, true), announce: text => manual(text) };
}
