import { useLayoutEffect, useRef } from "react";
import { createUpdateGate } from "./updateSafety.js";
import { inMemoryRecoveryUpdateReason } from "./durableRecovery.js";

export const updateGate = createUpdateGate({
  online: () => typeof navigator !== "undefined" && navigator.onLine,
  localReason: inMemoryRecoveryUpdateReason,
  audioBusy: () => Boolean(globalThis.speechSynthesis?.speaking || globalThis.speechSynthesis?.pending),
});

// Layout effects publish committed state before the operator can click Update.
// No listener or network operation, and no per-rally state notification if the
// interlock reason is unchanged. The reader can also consult synchronous refs.
export function useUpdateGuard(name, read) {
  const token = useRef(Symbol(name));
  useLayoutEffect(() => { updateGate.set(name, token.current, read); });
  useLayoutEffect(() => { const owner = token.current; return () => updateGate.remove(name, owner); }, [name]);
}

// These readers are local, committed screen state only. Update and navigation
// policies deliberately differ: an idle management screen is not a critical
// unload condition, but a changed form or in-flight mutation is.
export function useNavigationRisk(name, read) {
  const token = useRef(Symbol(name));
  useLayoutEffect(() => { updateGate.setNavigation(token.current, read); });
  useLayoutEffect(() => { const owner = token.current; return () => updateGate.removeNavigation(owner); }, []);
}
export function beginUpdateOperation(label) { return updateGate.begin(label); }
export async function protectUpdateOperation(label, run) {
  const done = beginUpdateOperation(label);
  try { return await run(); } finally { done(); }
}
