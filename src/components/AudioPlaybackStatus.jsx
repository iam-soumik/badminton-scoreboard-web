import Message from "./Message.js";
import AudioVoiceSelector from "./AudioVoiceSelector.jsx";

// Native local toggle is available even in a secondary tab so the same
// device's preference can be changed without requesting scoring ownership.
export default function AudioPlaybackStatus({ audio }) {
  const { enabled, initialized, activating, supported, usable, selected, reason } = audio;
  const status = !supported ? "Audio unavailable" : !enabled ? "Audio OFF"
    : !usable ? "Audio ON - announcements unavailable"
    : !initialized ? "Audio ON - browser activation required"
    : selected ? "Audio ON - ready" : "Audio ON - activated, waiting for match";
  return <section className="audio-playback-status" aria-label="Device audio controls">
    <button type="button" className={`utility-btn audio-toggle ${enabled ? "audio-on" : "audio-off"}`}
      aria-label={enabled ? "Mute audio on this device" : "Enable audio on this device"} aria-pressed={Boolean(enabled)} onClick={audio.toggle}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9v6h4l5 4V5L7 9H3z" />
        {enabled ? <><path d="M16 9a4 4 0 0 1 0 6"/><path d="M19 5a9 9 0 0 1 0 14"/></> : <path d="m16 9 5 6m0-6-5 6" />}
      </svg>
      Audio {enabled ? "ON" : "OFF"}
    </button>
    <div className="audio-local-status" role="status"><strong>{status}</strong>{enabled && reason && <small>{reason}</small>}</div>
    {enabled && supported && usable && <>
      <button type="button" className={initialized ? "utility-btn" : "utility-btn audio-initialize-required"} disabled={activating}
        onClick={initialized ? audio.test : audio.initialize}>{activating ? "Activating audio..." : initialized ? "Test Audio" : "Tap to activate audio"}</button>
      <AudioVoiceSelector preference={audio.voicePreference} />
    </>}
    {audio.error && <Message>{audio.error}</Message>}
  </section>;
}
