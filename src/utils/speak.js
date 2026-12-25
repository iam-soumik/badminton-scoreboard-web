import { createVoicePreference } from "./voicePreference.js";

const MAX_SPEECH_MS = 12000;

// Browser-only output adapter. The controller never queues historical speech.
export function createSpeechOutput({ identity, onError = () => {}, onActivity = () => {}, onPlaybackBlocked = () => {} } = {}) {
  let timer;
  let current;
  const voicePreference = createVoicePreference({ identity });
  function cancel() {
    if (!current) return; // Never cancel another session's speech.
    clearTimeout(timer);
    current = undefined;
    globalThis.window?.speechSynthesis?.cancel();
    onActivity();
  }
  function play(text, { onStarted = () => {}, onFailed = () => {} } = {}) {
    const synthesis = globalThis.window?.speechSynthesis;
    if (!synthesis || !globalThis.SpeechSynthesisUtterance) {
      onError("Speech synthesis is unavailable in this browser."); onFailed();
      return;
    }
    cancel();
    const utterance = new globalThis.SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    const voice = voicePreference.resolve();
    // Leave both properties untouched for System Default, exactly as before.
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }
    current = utterance;
    let started = false;
    const startedPlayback = () => {
      if (current !== utterance || started) return;
      started = true; onStarted(); onActivity();
    };
    const finished = () => {
      if (current === utterance) { current = undefined; clearTimeout(timer); }
      onActivity();
    };
    const failed = (error, blocked = false) => {
      if (current !== utterance) return;
      if (blocked) onPlaybackBlocked();
      onFailed(); onError(error); finished();
    };
    utterance.onend = () => { startedPlayback(); finished(); };
    utterance.onstart = startedPlayback;
    utterance.onerror = event => {
      if (event.error === "not-allowed") { failed("Browser blocked audio playback. Tap to activate audio again.", true); return; }
      if (["canceled", "interrupted"].includes(event.error)) { if (current === utterance) onFailed(); finished(); }
      else failed("Speech playback failed: " + event.error);
    };
    timer = setTimeout(() => {
      if (current !== utterance) return;
      if (!started) { onFailed(); onError("Audio did not start. Tap to activate audio and check the speaker."); }
      cancel();
    }, MAX_SPEECH_MS);
    try { synthesis.resume?.(); synthesis.speak(utterance); }
    catch (error) {
      failed(error?.name === "NotAllowedError" ? "Browser blocked audio playback. Tap to activate audio again." : "Speech playback failed: " + (error?.message || "unavailable"), error?.name === "NotAllowedError");
      return;
    }
    onActivity();
  }
  function isBusy() {
    const synthesis = globalThis.window?.speechSynthesis;
    return Boolean(current || synthesis?.speaking || synthesis?.pending);
  }
  return { play, cancel, cancelOwn: cancel, isBusy, voicePreference };
}
