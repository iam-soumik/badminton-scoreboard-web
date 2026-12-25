import { protectUpdateOperation, updateGate } from "./useUpdateGate.js";
import { useCallback, useEffect, useState, useRef } from "react";
import { getDocFromServer } from "firebase/firestore";
import { tournamentLiveDoc } from "./tournament";
import { audioScope, localAudioEligible, createAudioController } from "./audioManagement";
import { createSpeechOutput } from "./speak";
import { createAudioPreference } from "./audioPreference.js";
import { getDeviceId } from "./device";

export function isServerVerified(snap) {
  return Boolean(snap && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites);
}
const TEST_ANNOUNCEMENT = "This is a test announcement. Audio is working correctly.";
const INITIALIZATION_ANNOUNCEMENT = "Audio initialized.";
const liveRevision = data => Number(data?.revision ?? data?.gameState?.revision ?? -1);

// Only existing permitted live snapshots feed the controller. Preference,
// activation and test speech are local. Explicit current-score/result speech
// retains its existing one-time fresh state verification.
export function useMatchAudio({ tournamentId, device, identity, tabGranted = false, blocked = false, expectedScope, publicView = false }) {
  const [snapshot, setSnapshot] = useState(null);
  const [initialized, setInitialized] = useState(false);
  const [activating, setActivating] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [error, setError] = useState("");
  const [preference] = useState(() => createAudioPreference(identity));
  const [enabled, setEnabled] = useState(() => preference.enabled);
  const [storageError, setStorageError] = useState(() => preference.error);
  const activationPending = useRef(false);
  const latest = useRef(null);
  const activeRequest = useRef(0);
  const [output] = useState(() => createSpeechOutput({
    identity,
    onError: message => { setError(message); if (activationPending.current) { activationPending.current = false; setActivating(false); setInitialized(false); } },
    onActivity: updateGate.notify,
    onPlaybackBlocked: () => { activationPending.current = false; setActivating(false); setInitialized(false); },
  }));
  const [controller] = useState(() => createAudioController(output));
  const supported = Boolean(window?.speechSynthesis && globalThis.SpeechSynthesisUtterance);
  const currentDevice = device ? { ...device, id: identity?.deviceId || getDeviceId() } : null;
  const currentSnapshot = tournamentId && snapshot?.tournamentId === tournamentId ? snapshot : null;
  const data = currentSnapshot?.data ?? null;
  const verified = Boolean(currentSnapshot?.verified && device?._serverVerified && (!data?.tournamentId || data.tournamentId === tournamentId));
  const pendingOnly = Boolean(currentSnapshot?.pendingOnly && device?._serverVerified);
  const owns = tabGranted === true;
  const modeAvailable = ["primary", "active", "projector"].includes(device?.mode) || (publicView && device?.mode === "standby");
  const usable = owns && modeAvailable && Boolean(device?._serverVerified && !device.deleted && !device.retired) && !blocked && (device?.mode !== "primary" || localAudioEligible({ device: currentDevice, authority: data?.authority, tournamentId, publicView }));
  const scopeBlocked = blocked || !owns || !modeAvailable || (expectedScope !== undefined && audioScope(data?.gameState) !== expectedScope);
  const selected = Boolean(enabled && verified && online && !scopeBlocked && audioScope(data?.gameState) &&
    localAudioEligible({ device: currentDevice, authority: data?.authority, tournamentId, publicView }));

  const stop = useCallback(() => {
    activeRequest.current++;
    controller.suspend();
    // Adapter cancels only its own active utterance; secondary tabs never
    // issue a synthesis cancellation for the owner's playback.
    output.cancelOwn?.();
    if (activationPending.current) {
      activationPending.current = false;
      setActivating(false);
    }
  }, [controller, output]);

  const receive = useCallback((snap, id) => {
    const pendingOnly = Boolean(snap?.metadata.hasPendingWrites && !snap.metadata.fromCache);
    const on = preference.refresh();
    setEnabled(on); setStorageError(preference.error);
    if (!on) { controller.suspend(); output.cancelOwn?.(); }
    if (pendingOnly) controller.pausePending();
    else if (!isServerVerified(snap)) controller.suspend();
    setSnapshot({ tournamentId: id, data: snap?.data(), verified: isServerVerified(snap), pendingOnly });
  }, [controller, preference, output]);
  const invalidate = useCallback(() => {
    stop();
    setSnapshot(null);
  }, [stop]);

  useEffect(() => preference.watch((on, reason) => {
    stop(); setEnabled(on); setStorageError(reason); setError("");
  }), [preference, stop]);

  useEffect(() => {
    const disconnected = () => { stop(); setOnline(false); setSnapshot(null); };
    const connected = () => { setOnline(true); };
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", connected);
    return () => {
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", connected);
      stop();
    };
  }, [stop]);

  useEffect(() => {
    const input = { data, verified, pendingOnly, online, initialized: initialized && supported, enabled: enabled && preference.refresh(), device: device ? { ...device, id: identity?.deviceId || getDeviceId() } : null,
      tournamentId, blocked: scopeBlocked, expectedScope, publicView };
    latest.current = input;
    controller.observe(input);
  }, [controller, data, verified, pendingOnly, online, initialized, supported, enabled, device, tournamentId, scopeBlocked, expectedScope, publicView, identity?.deviceId, preference]);

  useEffect(() => { if (!usable || !enabled || !online) stop(); }, [usable, enabled, online, stop]);

  function activate(override = enabled) {
    if (!override || !preference.refresh() || !usable || !supported || initialized || activationPending.current || !online) return;
    activationPending.current = true;
    setActivating(true); setError("");
    // Speak synchronously inside the trusted user gesture. Do not mark ready
    // merely on enqueue/resume; actual start/end of this utterance is required.
    output.play(INITIALIZATION_ANNOUNCEMENT, {
      onStarted: () => {
        if (!activationPending.current || !preference.refresh()) return;
        activationPending.current = false; setActivating(false); setInitialized(true); setError("");
      },
      onFailed: () => { activationPending.current = false; setActivating(false); setInitialized(false); },
    });
  }

  // An ordinary trusted click in this screen can unlock audio without a
  // separate activation step. Avoid controls that already handle the gesture.
  const autoAttempted = useRef(false);
  useEffect(() => {
    if (!enabled || initialized || !usable || !supported || !online || autoAttempted.current) return;
    const gesture = event => {
      if (!event.isTrusted || event.target?.closest?.(".audio-playback-status")) return;
      autoAttempted.current = true;
      activate();
    };
    window.addEventListener("click", gesture, true);
    return () => window.removeEventListener("click", gesture, true);
  }); // Uses current render and removes its handler before replacement.

  function toggle() {
    const next = !preference.refresh();
    stop();
    const persisted = preference.set(next);
    setEnabled(persisted); setStorageError(preference.error); setError("");
    if (persisted) activate(true);
  }

  function test() {
    if (!enabled || !preference.refresh() || !usable || !initialized || !supported || !online) return;
    if (output.isBusy()) { setError("Wait until the current announcement finishes before testing audio."); return; }
    setError(""); output.play(TEST_ANNOUNCEMENT);
  }

  async function announce(text) {
    return protectUpdateOperation("audio announcement", async () => {
      if (!selected || !initialized || !supported || !preference.refresh() || !navigator.onLine) return;
      const request = ++activeRequest.current;
      let timer;
      try {
        const snap = await Promise.race([
          getDocFromServer(tournamentLiveDoc(tournamentId, publicView)),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Audio verification timed out")), 5000); }),
        ]);
        const input = latest.current;
        if (request !== activeRequest.current || !preference.refresh() || !navigator.onLine || !input || input.tournamentId !== tournamentId) return;
        const freshData = snap.data();
        const fresh = { ...input, data: freshData, pendingOnly: false, verified: isServerVerified(snap) && input.device?._serverVerified,
          blocked: input.blocked || (input.expectedScope !== undefined && audioScope(freshData?.gameState) !== input.expectedScope) };
        if (!input.enabled || !input.initialized || !input.verified || input.pendingOnly || !fresh.verified || fresh.blocked ||
          Number(input.data?.authority?.epoch ?? 0) !== Number(freshData?.authority?.epoch ?? 0) || input.data?.authority?.deviceId !== freshData?.authority?.deviceId || audioScope(input.data?.gameState) !== audioScope(freshData?.gameState) ||
          liveRevision(input.data) !== liveRevision(freshData) || !localAudioEligible({ device: fresh.device, authority: freshData?.authority, tournamentId, publicView })) {
          setError("Wait for current verified match state before announcing the score."); return;
        }
        if (controller.manual(typeof text === "function" ? text(freshData.gameState) : text)) setError("");
        else setError("Audio is not ready. Wait for verified state and retry.");
      } catch {
        if (request === activeRequest.current) { controller.suspend(); setError("Audio verification failed. Reconnect and try again."); }
      } finally { clearTimeout(timer); }
    });
  }

  const reason = !supported ? "Speech synthesis is unavailable in this browser."
    : !owns ? "Use the owning browser tab for playback. The preference is shared across tabs."
    : !modeAvailable ? "Announcements are unavailable in passive Standby. Open Projector Display for live announcements."
    : !usable ? "Waiting for verified device authority or recovery readiness."
    : !online ? "Offline. Announcements resume with new verified events after reconnecting."
    : !selected ? "Waiting for a verified match. Historical announcements will not replay." : "";
  return { receive, invalidate, enabled, selected, initialized: initialized && supported, activating, supported, usable: usable && online,
    error: storageError || error, reason, voicePreference: output.voicePreference,
    toggle, initialize: () => activate(), test, announce };
}
