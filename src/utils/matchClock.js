// Persist only epoch milliseconds. Each continuous browser session anchors
// once, including any elapsed time before hydration. Never transfer a tick
// reading across processes or use the wall clock for subsequent intervals.
export function matchClock(start, wall = Date.now()) {
  const ticks = performance.now();
  return () => {
    const delta = performance.now() - ticks;
    if (!Number.isFinite(start) || wall < start || !Number.isFinite(delta) || delta < 0) return null;
    return wall + Math.floor(delta);
  };
}

export function durationSeconds(start, end) {
  return Number.isFinite(start) && Number.isFinite(end) && end >= start
    ? Math.floor((end - start) / 1000) : null;
}
