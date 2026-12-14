import UiIcon from "./UiIcon";

export default function RoundDisclosure({ id, title, count, expanded, onToggle, children }) {
  return <section className="round-group">
    <h3 className="round-header">
      <button type="button" className="round-toggle" aria-expanded={expanded} aria-controls={id} id={`${id}-toggle`} onClick={onToggle}>
        <UiIcon name="chevron" className="round-chevron" />
        <span>{title}</span>
        <span className="round-count">{count} {count === 1 ? "match" : "matches"}</span>
      </button>
    </h3>
    <div id={id} className="match-grid-wrapper" aria-labelledby={`${id}-toggle`} hidden={!expanded}>
      {count ? <div className="match-grid">{children}</div> : <p className="round-empty">No matches created for this round.</p>}
    </div>
  </section>;
}
