export default function AudioPlaybackStatus({ audio }) {
  return <div className="audio-playback-status" role="status">
    {audio.selected ? (audio.initialized ? "🔊 Audio selected — playback initialized" : "🔊 Audio selected — initialize playback on this device") : "🔇 Match audio muted"}
    {audio.selected && <button className="utility-btn" onClick={audio.initialize}>{audio.initialized ? "Test Audio" : "Initialize Audio"}</button>}
    {audio.error && <span>{audio.error}</span>}
  </div>;
}
