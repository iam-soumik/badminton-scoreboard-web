// Pure local navigation safety. No remote requests or journal modifications.
export function matchNavigationReasons({ game, primary, recovery, pull, localSaveStatus, syncStatus, queueStatus, resultStatus, resultDeletePending, resultInFlight }) {
  const reasons = [];
  if (game?.matchStatus === "live") reasons.push("A match is live. Leaving does not pause or complete it.");
  if (game?.matchStatus === "paused") reasons.push("A match is paused. Resume or finish it from the scoring device.");
  if (recovery) reasons.push("Local recovery is unresolved. Resolve it before leaving; leaving does not discard recovery records.");
  if (primary && pull) reasons.push("Primary handover is incomplete. Complete mandatory Pull and confirmation on Scoreboard.");
  if (primary && localSaveStatus === "failed") reasons.push("Local recovery could not be durably saved. Leaving may lose unacknowledged changes.");
  if (primary && (["pending", "failed", "offline", "syncing", "conflict", "cached", "error"].includes(syncStatus) || ["pending", "failed", "offline", "syncing", "conflict"].includes(queueStatus))) reasons.push("Live-state synchronization is pending or failed. Leaving may interrupt acknowledgement.");
  if (primary && (resultDeletePending || resultInFlight || (resultStatus && !["none", "saved"].includes(resultStatus)))) reasons.push("Result saving or deletion is unacknowledged. Finish synchronization before leaving.");
  return reasons;
}

export function installCriticalUnload(win, gate) {
  let attached = false;
  const warn = event => {
    if (!gate.navigationReasons().length) return;
    event.preventDefault();
    event.returnValue = "";
  };
  const update = () => {
    const needed = gate.navigationReasons().length > 0;
    if (needed === attached) return;
    attached = needed;
    if (needed) win.addEventListener("beforeunload", warn);
    else win.removeEventListener("beforeunload", warn);
  };
  const stop = gate.subscribeNavigation(update);
  update();
  return () => { stop(); if (attached) win.removeEventListener("beforeunload", warn); };
}

// At most one app history entry above the menu. Browser Back from a screen
// restores that entry while asking; Cancel leaves the mounted screen intact.
// Menu Back is not trapped. Never push on confirmation.
export function createAppNavigation({ win, scope, initialScreen, commit, present, reasons, allowed }) {
  const history = win.history;
  const marker = screen => ({ ...(history.state || {}), badmintonNavigation: { scope, screen } });
  const own = state => state?.badmintonNavigation?.scope === scope;
  let screen = allowed(initialScreen) ? initialScreen : "menu";
  if (screen !== initialScreen) commit(screen);
  let pending = null, confirmedPop = false, closed = false, historySafe = Boolean(history?.pushState && history?.replaceState && history?.back);
  const write = (method, next) => {
    if (!historySafe) return;
    try { history[method](marker(next), ""); }
    catch { historySafe = false; }
  };
  if (historySafe && (!own(history.state) || history.state.badmintonNavigation.screen !== screen)) {
    write("replaceState","menu");
    if (screen !== "menu") write("pushState",screen);
  }
  const apply = next => { screen = next; commit(next); };
  function navigate(next) {
    if (closed || !allowed(next) || next === screen || pending || confirmedPop) return;
    if (screen === "menu") {
      write("pushState",next); apply(next);
    } else if (next === "menu" || reasons().length) ask(next);
    else { write("replaceState",next); apply(next); }
  }
  function ask(next) {
    if (pending) return;
    pending = next;
    present({ reasons: reasons() });
  }
  function cancel() { if (!pending) return; pending = null; present(null); }
  function confirm() {
    if (!pending) return;
    const next = pending;
    pending = null; present(null);
    if (next === "menu") {
      apply("menu");
      if (historySafe) { confirmedPop = true; try { history.back(); } catch { confirmedPop = false; historySafe = false; } }
    } else if (allowed(next)) { write("replaceState",next); apply(next); }
  }
  function pop(event) {
    if (closed || !historySafe) return;
    if (confirmedPop) { confirmedPop = false; return; }
    if (screen !== "menu") {
      if (!own(event.state)) { cancel(); apply("menu"); return; }
      // Browser Back has already moved the pointer. Restore only our screen,
      // preserving the existing menu entry; a second Back while open creates
      // no second prompt or extra history depth.
      write("pushState",screen);
      if (!pending && !win.document?.querySelector("dialog[open]")) ask("menu");
    } else if (own(event.state)) {
      const next = event.state.badmintonNavigation.screen;
      if (allowed(next)) apply(next);
      else write("replaceState","menu");
    }
  }
  win.addEventListener("popstate", pop);
  return { navigate, cancel, confirm, restrict() {
    if (allowed(screen)) return;
    cancel();
    // Authorization overrides navigation confirmation, not vice versa.
    apply("menu"); if (historySafe) { confirmedPop = true; try { history.back(); } catch { confirmedPop = false; historySafe = false; } }
  }, dispose() { closed = true; win.removeEventListener("popstate", pop); } };
}
