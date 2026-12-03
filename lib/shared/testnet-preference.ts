"use client";

// "Include testnets" (rails-ops ui-jobs 952): one switch in the profile menu's
// Advanced section (H20), on by default, held in this browser as the standing
// inspector's choice is (lib/shared/prov-preference.ts). Off, testnets (chains
// with `testnet: true` in lib/shared/chains.ts) are hidden from the site nav's
// chooser, the home page's chain tabs, the wallet positions menu and the wallet
// page's sections. A direct link to a testnet page still opens it. Every
// surface reads the choice through `useIncludeTestnets` and `chainShownUnder`,
// so none can disagree.

import { useSyncExternalStore } from "react";
import { CHAINS, type ChainId } from "@/lib/shared/chains";

export const TESTNETS_PREFERENCE_KEY = "rails-include-testnets";
const CHANGE = "rails:testnets-preference";

// Only an explicit "0" turns testnets off, so a missing or unreadable value
// leaves them on.
function read(): boolean {
  try {
    return localStorage.getItem(TESTNETS_PREFERENCE_KEY) !== "0";
  } catch {
    return true;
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
    if (on) localStorage.removeItem(TESTNETS_PREFERENCE_KEY);
    else localStorage.setItem(TESTNETS_PREFERENCE_KEY, "0");
  } catch {}
  window.dispatchEvent(new Event(CHANGE));
}

/** Whether testnets show; true on the server and until hydration. */
export function useIncludeTestnets(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}

/** Whether a chain shows under the choice: a mainnet always, a testnet while included. */
export function chainShownUnder(includeTestnets: boolean, chainId: ChainId): boolean {
  return includeTestnets || CHAINS[chainId]?.testnet !== true;
}
