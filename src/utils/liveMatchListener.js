export function subscribeToLiveMatch({ subscribe, ref, onData, onError }) {
  const unsubscribe = subscribe(ref, { includeMetadataChanges: true }, onData, onError);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    unsubscribe?.();
  };
}
