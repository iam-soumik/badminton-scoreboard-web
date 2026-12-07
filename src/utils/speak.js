const MAX_SPEECH_MS = 12000;

// Browser-only output adapter. The controller never queues historical speech.
export function createSpeechOutput({ onError = () => {} } = {}) {
  let timer;
  function cancel() {
    clearTimeout(timer);
    globalThis.window?.speechSynthesis?.cancel();
  }
  function play(text) {
    const synthesis = globalThis.window?.speechSynthesis;
    if (!synthesis || !globalThis.SpeechSynthesisUtterance) {
      onError("Speech synthesis is unavailable in this browser.");
      return;
    }
    cancel();
    const utterance = new globalThis.SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    utterance.onerror = event => {
      if (!["canceled", "interrupted"].includes(event.error)) onError("Speech playback failed: " + event.error);
    };
    synthesis.speak(utterance);
    timer = setTimeout(cancel, MAX_SPEECH_MS);
  }
  return { play, cancel };
}
