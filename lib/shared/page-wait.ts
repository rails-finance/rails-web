// When a position page is ready to be shown whole, and how far its placeholder's
// bar has got (components/shared/position-page/position-wait.tsx). Pure, and
// imports nothing through `@/`, so scripts/test/page-wait.test.mjs runs it.

/** From this many events the placeholder states the count. */
export const LONG_FROM = 1000;
/** Nothing holds the page back longer than this. */
export const WAIT_MS = 45_000;

/** What the page has so far. */
export interface PageHas {
  /** Each read of the event history the page made has answered or failed. */
  history: boolean;
  /** The overview has no figure still waiting for its live read. */
  overview: boolean;
  /** The flows and the scrubber are built, or are not to be drawn, and the
   *  overview has the life it is told by. */
  flows: boolean;
  /** The chart is drawn, or is not to be. */
  chart: boolean;
  /** The list stands on the event the link names, or says it has none. */
  landed: boolean;
}

/** Whether the page can be shown, `ms` after it started. After `liveMs` it no
 *  longer waits for a live read (lib/shared/live-read.ts). */
export function pageReady(has: PageHas, ms: number, liveMs: number): boolean {
  if (ms >= WAIT_MS) return true;
  const live = ms >= liveMs;
  return has.flows && has.chart && (has.overview || live) && (has.landed || (live && has.history));
}

/** The bar's share for each part, in hundredths: the page running, the events
 *  in, the live figures in, the flows built, the chart drawn. */
const SHARE = { running: 10, history: 40, overview: 10, flows: 30, chart: 10 };

export function waitShare(has: PageHas | null): number {
  if (!has) return 0;
  // The flows are built from the history, so built flows say it is in.
  const history = has.history || has.flows;
  return (
    SHARE.running +
    (history ? SHARE.history : 0) +
    (has.overview ? SHARE.overview : 0) +
    (has.flows ? SHARE.flows : 0) +
    (has.flows && has.chart ? SHARE.chart : 0)
  );
}

/** The placeholder's line, where the position is long. */
export function waitNote(count: { n: number; atLeast: boolean } | null): string | null {
  if (!count || count.n < LONG_FROM) return null;
  const n = count.n.toLocaleString("en-US");
  return `This position has ${count.atLeast ? "at least " : ""}${n} events, so it takes a little longer to load.`;
}

let out = 0;

/** Counts a read of the event history the browser makes. Call it as the read
 *  starts, and what it returns as the read ends. */
export function historyRead(): () => void {
  if (typeof window === "undefined") return () => {};
  out++;
  let ended = false;
  return () => {
    if (!ended) out--;
    ended = true;
  };
}

export const historyReadsOut = (): number => out;
