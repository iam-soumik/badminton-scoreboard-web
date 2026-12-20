import { useLayoutEffect, useRef, useState } from "react";
import { createAppNavigation } from "./navigationSafety.js";
import { updateGate } from "./useUpdateGate.js";

export function useAppNavigation(scope, allowed) {
  const [screen, setScreen] = useState(() => { try { return localStorage.getItem(scope) || "menu"; } catch { return "menu"; } });
  const [confirmation, setConfirmation] = useState(null);
  const current = useRef(screen), controller = useRef(null), access = useRef(allowed);
  useLayoutEffect(() => {
    access.current = allowed;
    controller.current?.restrict();
  });
  useLayoutEffect(() => {
    const instance = createAppNavigation({ win: window, scope, initialScreen: current.current,
      commit: next => { current.current = next; setScreen(next); try { localStorage.setItem(scope, next); } catch { /* navigation still works without storage */ } },
      present: setConfirmation, reasons: () => updateGate.navigationReasons(), allowed: next => access.current(next) });
    controller.current = instance;
    return () => { instance.dispose(); controller.current = null; };
  }, [scope]);
  return { screen, navigate: next => controller.current?.navigate(next), confirmation,
    cancel: () => controller.current?.cancel(), confirm: () => controller.current?.confirm() };
}
