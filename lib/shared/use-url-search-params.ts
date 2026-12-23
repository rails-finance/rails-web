"use client";

// Self-contained replacement for next/navigation's useSearchParams for the
// chain-state listing pages.
//
// Why not the framework hook: reading useSearchParams() forces the subtree that
// reads it behind a streamed Suspense boundary. On these force-dynamic listing
// routes that boundary's dehydrated copy (`<div hidden id="S:0">`) is left in the
// DOM on hydration, duplicating the whole listing subtree (2× cards, hidden).
// Reading the URL ourselves — seeded from the server (initialSearch), then synced
// to window.location on the client — keeps the listing out of any Suspense
// boundary, so the shell renders inline with no leftover copy.
//
// These pages navigate with the History API (window.history.pushState) rather than
// router.push, to avoid re-running the route's force-dynamic server fetch on every
// filter toggle. pushState doesn't emit `popstate`, so a caller MUST invoke
// notifyUrlChanged() after it for subscribers to re-read the URL.

import { useEffect, useMemo, useRef, useState } from "react";

const URL_CHANGE_EVENT = "rails:url-change";

/** Nudge useUrlSearchParams subscribers to re-read the URL. Call immediately after
 *  a window.history.pushState / replaceState (which don't fire `popstate`). */
export function notifyUrlChanged(): void {
  window.dispatchEvent(new Event(URL_CHANGE_EVENT));
}

/** The two query strings name the same params in the same order. */
export const sameParams = (a: string, b: string): boolean =>
  a === b || new URLSearchParams(a).toString() === new URLSearchParams(b).toString();

/** URL query params as a reactive URLSearchParams, without next/navigation's
 *  Suspense-forcing useSearchParams.
 *
 *  First render (server + client hydration) uses `initialSearch` verbatim so the
 *  markup matches; a mount effect then reconciles with the live URL and subscribes
 *  to back/forward (popstate) + our own pushState signal (notifyUrlChanged).
 *
 *  A SEPARATE effect re-adopts `initialSearch` whenever it changes after mount.
 *  Reason: an in-app Next.js navigation to this same route with different search
 *  params (e.g. a wallet pill elsewhere that `router.push`es `/ethereum/aave-v4?q=…`) hands
 *  the page.tsx server component a fresh `searchParams` and re-renders this client
 *  component with a new `initialSearch` prop — but React keeps the SAME component
 *  instance (same type, same position), so it does not remount. `popstate` never
 *  fires for a pushState-driven navigation, and `notifyUrlChanged` is only ever
 *  dispatched by this driver's OWN history.pushState calls (facet/search pushes),
 *  not by the Next router — so without this effect, `search` would keep whatever
 *  value it held before the navigation and the new query would never be read. */
export function useUrlSearchParams(initialSearch: string): URLSearchParams {
  const [search, setSearch] = useState(initialSearch);
  useEffect(() => {
    // The server writes a list's commas as %2C where the address bar keeps them:
    // the same params in another spelling keep the string held, so a listing
    // does not read its first page again.
    const sync = () => {
      const live = window.location.search.replace(/^\?/, "");
      setSearch((held) => (sameParams(held, live) ? held : live));
    };
    sync(); // reconcile the first-paint value with the real URL after mount
    window.addEventListener("popstate", sync);
    window.addEventListener(URL_CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(URL_CHANGE_EVENT, sync);
    };
  }, []);
  // Re-adopt only on a CHANGE after mount, never on the mount itself. On the
  // way back from a position page the listing remounts from the router's cached
  // render of the URL it was first opened at, so `initialSearch` is that first
  // URL while window.location carries every facet, search and page pushed
  // since; running this on mount after `sync()` put the first URL back and the
  // listing came back to page 1, unfiltered, under a URL that said otherwise
  // (Miles, 16 Oct 2026; ui-jobs 357).
  const adopted = useRef(initialSearch);
  useEffect(() => {
    if (adopted.current === initialSearch) return;
    adopted.current = initialSearch;
    setSearch(initialSearch);
  }, [initialSearch]);
  return useMemo(() => new URLSearchParams(search), [search]);
}
