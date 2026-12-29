"use client";

// A position page's placeholder. The heading stands from the first HTML, and
// under it the page is laid out unseen behind a drawing of its shape until its
// events, live figures, flows and chart are in (lib/shared/page-wait.ts); then
// it shows in one step. The rules that hide the page are in globals.css
// (`data-page-wait`): they ask for scripting, so the server's page shows
// without it.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useEventPane } from "@/components/shared/event-pane";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import type { LifeCount } from "@/lib/shared/life-count-store";
import { LIVE_WAIT_MS } from "@/lib/shared/live-read";
import { historyReadsOut, pageReady, waitNote, waitShare, type PageHas } from "@/lib/shared/page-wait";
import { useLandingEvent } from "@/hooks/useOnEventPage";
import { LANDING_MISSED, useEventAddress } from "@/components/shared/position-page/event-address";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { FLOWS_PARTS } from "@/lib/shared/pane-tabs";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";

/** How long a page may take before the placeholder shows, as the CSS has it. */
const SHOWS_MS = 300;
const LOOK_MS = 50;

// When the placeholder on screen first stood, so a page that draws one while it
// reads its events and another while it is built shows one wait.
let since: { path: string; at: number } | null = null;

const never = () => () => {};

/** The scroll as the browser takes over the server's page: a reload's place. 0
 *  on a page reached by a link. */
function useReloadPlace(): number {
  const served = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  const [place] = useState(() => (served && typeof window !== "undefined" ? window.scrollY : 0));
  return place;
}

/** Whether the page is still held back, and what it has so far. */
export function usePageWait(
  page: RefObject<HTMLElement | null>,
  { still, bare }: { still: boolean; bare: boolean },
): { waiting: boolean; has: PageHas | null } {
  const pane = useEventPane();
  const landing = useLandingEvent();
  const [waiting, setWaiting] = useState(!still);
  const [has, setHas] = useState<PageHas | null>(null);
  const isBare = useRef(bare);
  isBare.current = bare;
  const place = useReloadPlace();
  useEventAddress(landing, waiting);
  useLayoutEffect(() => {
    const root = page.current;
    if (!waiting || !pane || !root) return;
    const from = performance.now();
    const asked = new URLSearchParams(window.location.search).get("at");
    const at = landing ?? (asked && decodeEventId(asked));
    // An event's address opens the pane on its figures.
    if (landing) pane.set({ tab: "figures" });
    let touched = false;
    const touch = () => (touched = true);
    // A dragged scroll bar sends none of the events below. The browser's move
    // leaves one other place; a reader's leaves several.
    const places = new Set<number>();
    const scrolled = () => {
      if (window.scrollY !== place) places.add(window.scrollY);
    };
    let was = "";
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const { parts, tab } = pane.get();
      const now: PageHas = {
        history: historyReadsOut() === 0,
        overview: root.querySelector("[data-first-view-pending], [data-positions-leg='pending']") == null,
        // What the overview tells from the life is read with the flows.
        flows:
          isBare.current ||
          (parts.flows !== FLOWS_PARTS.reading.flows && root.querySelector('[data-first-view-pending="life"]') == null),
        // A link to a tab of Figures opens the pane there, and no chart is drawn.
        chart:
          isBare.current ||
          tab !== "chart" ||
          parts.chart !== "drawn" ||
          root.querySelector('[data-pane-slot="chart"] canvas') != null,
        landed:
          !at ||
          // A page with no event has no row to land on.
          (landing != null && isBare.current && historyReadsOut() === 0) ||
          (landing ? pane.get().landed === landing : !new URLSearchParams(window.location.search).has("at")) ||
          root.querySelector(LANDING_MISSED) != null,
      };
      setHas((h) => (h && (Object.keys(now) as (keyof PageHas)[]).every((k) => h[k] === now[k]) ? h : now));
      // The page is shown once its parts have stood where they are for a look.
      const stands = [...root.children].map((c) => Math.round(c.getBoundingClientRect().height)).join();
      const ready = pageReady(now, performance.now() - from, LIVE_WAIT_MS);
      if (ready && stands === was) {
        if (at && !touched) pane.land(at);
        // The page was shorter for a moment while its parts went in, and near its
        // foot the browser moved the scroll up.
        else if (!touched && places.size < 2 && window.scrollY < place)
          window.scrollTo({ top: place, behavior: "instant" });
        return setWaiting(false);
      }
      was = stands;
      timer = setTimeout(look, ready ? 0 : LOOK_MS);
    };
    const moves = ["wheel", "touchstart", "keydown"] as const;
    for (const m of moves) window.addEventListener(m, touch, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    timer = setTimeout(look, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", scrolled);
      for (const m of moves) window.removeEventListener(m, touch);
    };
  }, [page, pane, waiting, landing, place]);
  return { waiting, has };
}

/** What a screen reader hears of the wait: nothing where the page is quick. It
 *  stands outside the busy region, whose changes are not read out. */
export function PageWaitStatus({ waiting, count }: { waiting: boolean; count: LifeCount | null }) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setSaid(true), SHOWS_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  return (
    <p className="sr-only" role="status" data-page-wait-status="">
      {!said ? "" : waiting ? (waitNote(count) ?? "The position is loading.") : "The position is loaded."}
    </p>
  );
}

/** The page's shape. It takes no room, so the page under it stands where it
 *  will be seen, and it stays in the window wherever the page is scrolled. */
export function PageCover({ has = null, count = null }: { has?: PageHas | null; count?: LifeCount | null }) {
  const [early] = useState(() =>
    typeof window !== "undefined" && since?.path === window.location.pathname ? performance.now() - since.at : 0,
  );
  useEffect(() => {
    const path = window.location.pathname;
    if (since?.path !== path) since = { path, at: performance.now() };
    // The next placeholder at this path carries on from this one where it
    // follows at once.
    return () => {
      const mine = since;
      setTimeout(() => {
        if (since === mine) since = null;
      }, 0);
    };
  }, []);
  const note = waitNote(count);
  return (
    <div data-page-cover="" data-anatomy="Z1.3" aria-hidden>
      <div data-page-cover-shape="" style={early > 0 ? { animationDelay: `${SHOWS_MS - early}ms` } : undefined}>
        <div className="h-20 max-w-3xl sm:h-16">
          <div
            data-page-cover-bar={note ? "long" : ""}
            style={early > 0 && !note ? { animationDelay: `${2000 - early}ms` } : undefined}
          >
            <div
              data-page-cover-track=""
              className="relative h-1 overflow-hidden rounded-full bg-rb-200 dark:bg-rb-700"
            >
              <div
                className="h-full rounded-full bg-blue-500 transition-[width] duration-300 ease-out motion-reduce:transition-none"
                style={{ width: `${waitShare(has)}%` }}
                data-page-wait-share={waitShare(has)}
              />
            </div>
            {note && <p className="mt-3 text-sm text-rb-500">{note}</p>}
          </div>
        </div>
        <Shape />
      </div>
    </div>
  );
}

/** The placeholder under the heading of a page that has no events in hand yet. */
export function PositionLoading() {
  return (
    <>
      <PageWaitStatus waiting count={null} />
      <div className="min-h-svh" aria-busy="true">
        <PageCover />
      </div>
    </>
  );
}

const row = (n: number) => Array.from({ length: n }, (_, i) => i);

function Shape() {
  return (
    <>
      <div className={FIRST_VIEW.headlines}>
        <div className={FIRST_VIEW.headlinePair}>
          {row(2).map((i) => (
            <div key={i} className="flex flex-col gap-4">
              <SkeletonBar width={64} wait={false} />
              <SkeletonBar width="60%" figure wait={false} />
            </div>
          ))}
        </div>
        <div className="flex max-w-3xl flex-col gap-4">
          <SkeletonBar width={72} wait={false} />
          <SkeletonBar width="100%" figure wait={false} />
        </div>
      </div>
      <div className={`mt-12 grid gap-x-12 gap-y-8 ${FIRST_VIEW.split}`}>
        <div className="flex max-w-3xl flex-col gap-4">
          <SkeletonBar width="92%" wait={false} />
          <SkeletonBar width="78%" wait={false} />
          <SkeletonBar width="40%" wait={false} />
        </div>
        <div className="grid max-w-3xl grid-cols-2 gap-x-6 gap-y-8">
          {row(4).map((i) => (
            <div key={i} className="flex flex-col gap-3">
              <SkeletonBar width={88} wait={false} />
              <SkeletonBar width={56} figure wait={false} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-16 flex items-center justify-between">
        <SkeletonBar width={112} wait={false} />
        <SkeletonBar width={160} wait={false} />
      </div>
      <div className="mt-8 md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-x-6 lg:grid-cols-2 lg:gap-x-10">
        <div className="flex flex-col gap-3">
          {row(6).map((i) => (
            <div
              key={i}
              className="flex h-16 items-center justify-between rounded-xl border border-[var(--edge-raised)] px-5"
            >
              <SkeletonBar width="24%" wait={false} />
              <SkeletonBar width="30%" wait={false} />
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          <div className="flex gap-6 pb-8">
            {row(4).map((i) => (
              <SkeletonBar key={i} width={56} wait={false} />
            ))}
          </div>
          <div className="h-80 rounded-xl border border-[var(--edge-raised)]" />
        </div>
      </div>
    </>
  );
}
