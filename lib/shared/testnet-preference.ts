"use client";

// "Include testnets" (rails-ops ui-jobs 952): one switch in the profile menu's
// Advanced section (H20), off by default (ui-jobs 1040), held in this browser as the standing
// inspector's choice is (lib/shared/prov-preference.ts). Off, testnets (chains
// with `testnet: true` in lib/shared/chains.ts) are hidden from the site nav's
// chooser, the home page's directory, the wallet positions menu and the wallet
// page's sections. A direct link to a testnet page still opens it. Every
// surface reads the choice through `useIncludeTestnets` and `chainShownUnder` (lib/shared/chains.ts),
// so none can disagree.

import { useSyncExternalStore } from "react";

export const TESTNETS_PREFERENCE_KEY = "rails-include-testnets";
const CHANGE = "rails:testnets-preference";

// Only an explicit "1" turns testnets on, so a missing, unreadable or "0"
// value (the off value stored while they were on by default) leaves them off.
function read(): boolean {
  try {
    return localStorage.getItem(TESTNETS_PREFERENCE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(fn: () => void) {
  window.addEventListener(CHANGE, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CHANGE, fn);
    window.removeEventListener("storage", fn);
  };
}

/** Include or hide testnets in this browser. */
export function setIncludeTestnets(on: boolean) {
  try {
    if (on) localStorage.setItem(TESTNETS_PREFERENCE_KEY, "1");
    else localStorage.removeItem(TESTNETS_PREFERENCE_KEY);
  } catch {}
  window.dispatchEvent(new Event(CHANGE));
}

/** Whether testnets show; false on the server and until hydration. */
export function useIncludeTestnets(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
