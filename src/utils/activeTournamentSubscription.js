// Keep the existing active-pointer listener and replace the one-shot
// configuration load with a scoped document listener. Metadata-only changes
// ensure cached configuration cannot authorize a new match.
export function watchActiveTournament({ watchPointer, watchConfig, onChange, onError }) {
  let closed = false, generation = 0, activeId, stopConfig, config, pointerVerified = false;
  function publish() {
    if (!closed && config) onChange({ ...config.data, id: activeId, _serverVerified: pointerVerified && config.verified });
  }
  function verified(snap) { return !snap.metadata.fromCache && !snap.metadata.hasPendingWrites; }
  const stopPointer = watchPointer(snap => {
    if (closed) return;
    const id = snap.data()?.tournamentId || null;
    pointerVerified = verified(snap);
    if (activeId && !pointerVerified && id !== activeId) { publish(); return; }
    if (id === activeId) {
      if (!id) onChange(pointerVerified ? null : undefined);
      else publish();
      return;
    }
    generation++;
    stopConfig?.(); stopConfig = null;
    config = null;
    activeId = id;
    if (!id) { onChange(pointerVerified ? null : undefined); return; }
    // Hide obsolete data before the newly selected configuration arrives.
    onChange(undefined);
    const current = generation;
    stopConfig = watchConfig(id, tournament => {
      if (closed || current !== generation) return;
      if (!tournament.exists()) {
        if (!verified(tournament) && config) { config.verified = false; publish(); return; }
        config = null; onChange(verified(tournament) ? null : undefined); return;
      }
      config = { data: tournament.data(), verified: verified(tournament) };
      publish();
    }, error => {
      if (closed || current !== generation) return;
      if (config) { config.verified = false; publish(); }
      onError?.(error);
    });
  }, error => {
    if (closed) return;
    pointerVerified = false;
    if (config) publish();
    onError?.(error);
  });
  return () => { closed = true; generation++; stopConfig?.(); stopPointer(); };
}
