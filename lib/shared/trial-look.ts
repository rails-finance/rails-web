"use client";

// The heading trial (ui-jobs 1193, 26 Dec 2026): today's look against the new
// one, and today's blue-grey dark against a black one, on <html> as
// `data-look` ("today" | "new") and `data-ground` ("blue" | "black"). The
// address sets them (`?look=`, `?ground=`), else the last choice kept in
// localStorage, else the new look on black. A script in the root layout sets
// them before the first paint, so the colours never flash; the heading's
// layout reads them through `useTrialLook`.

import { useSyncExternalStore } from "react";
import { TRIAL_KEY } from "@/lib/shared/trial-look-script";

export type TrialLook = "today" | "new";
export type TrialGround = "blue" | "black";

const watch = (fn: () => void) => {
  const seen = new MutationObserver(fn);
  seen.observe(document.documentElement, { attributeFilter: ["data-look", "data-ground"] });
  return () => seen.disconnect();
};

/** The look in force; the new one on the server. Today's where the trial is
 *  off (no `data-look`, as on production). */
export function useTrialLook(): TrialLook {
  return useSyncExternalStore(
    watch,
    () => (document.documentElement.dataset.look === "new" ? "new" : "today"),
    () => "new",
  );
}

export function useTrialGround(): TrialGround {
  return useSyncExternalStore(
    watch,
    () => (document.documentElement.dataset.ground === "blue" ? "blue" : "black"),
    () => "black",
  );
}

/** Sets one flag, keeps it, and writes it into the address so a copied link
 *  opens the same view. */
export function setTrial(key: "look" | "ground", value: string) {
  const d = document.documentElement.dataset;
  d[key] = value;
  try {
    localStorage.setItem(TRIAL_KEY, JSON.stringify({ look: d.look, ground: d.ground }));
  } catch {}
  if (key === "ground")
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][media*="dark"]'))
      m.content = value === "black" ? "#000000" : "#171b24";
  const url = new URL(window.location.href);
  url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url);
}
