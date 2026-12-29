// One read a reader waits for (TO-DO-ui-jobs 1330). With no answer after
// `SLOW_MS` it says why (`say`), and goes on to `MOST_MS`. The reader's press
// asks anew in its place, within the asks one read may make and never while the
// server has asked for a wait.

import { TRIES, type Asking } from "@/lib/api/fetch-patiently";
import { ReadLater, type ReadWait } from "@/lib/shared/read-wait";

export const SLOW_MS = 15_000;
export const MOST_MS = 60_000;

/** Where a read not answered yet stands. */
export interface OutRead {
  stop: AbortController;
  /** The asks sent for it, and for the one it took the place of. */
  asks: number;
  /** The end of the wait the server asked for, in ms; 0 while an ask is out. */
  until: number;
}

export const waitOf = (r: OutRead | undefined): ReadWait => ({
  ...(r && r.until > Date.now() ? { why: "busy", until: r.until } : { why: "slow" }),
  ...(r && r.asks >= TRIES ? { asked: true } : {}),
});

/** Why a read ended with no answer. One given up inside a wait the server
 *  asked for still owes it. */
export const failedOf = (err: unknown, r: OutRead): ReadWait =>
  err instanceof ReadLater
    ? { why: err.long ? "spent" : "busy", until: err.until, ended: true }
    : r.until > Date.now()
      ? { why: "busy", until: r.until, ended: true }
      : { why: "failed" };

/** Whether a press now may ask in place of the read. */
export const canReplace = (r: OutRead): boolean => r.until <= Date.now() && r.asks < TRIES;

/** Whether the server's wait after a read that ended is still to run. */
export const owes = (w: ReadWait | null | undefined): boolean => (w?.until ?? 0) > Date.now();

/** Whether a read that has said this has yet to end. */
export const stillOut = (w: ReadWait | undefined): boolean => w != null && !w.ended && w.why !== "failed";

/** What a read is given: its end, and what it tells of its asks. */
export interface ReadTerms {
  signal: AbortSignal;
  asking: Asking;
}

export interface WaitedRead<T> {
  /** The answer, whichever ask brings it. */
  done: Promise<T>;
  /** The reader's "Try again" while it is out. */
  press: () => void;
}

/** `say` hears why there is no answer yet, null once a press asks anew, and
 *  why the read ended without one. `signal` stops it, and says nothing. */
export function waitedRead<T>(
  read: (terms: ReadTerms) => Promise<T>,
  say: (wait: ReadWait | null) => void = () => {},
  signal?: AbortSignal,
): WaitedRead<T> {
  let over = false;
  let now: OutRead;
  let finish: (got: T) => void;
  let fail: (err: unknown) => void;
  const done = new Promise<T>((yes, no) => ((finish = yes), (fail = no)));
  const go = (asks: number) => {
    const mine: OutRead = { stop: new AbortController(), asks, until: 0 };
    now = mine;
    let late = false;
    const tell = () => {
      if (late && !over && now === mine) say(waitOf(mine));
    };
    const slow = setTimeout(() => ((late = true), tell()), SLOW_MS);
    const most = setTimeout(() => mine.stop.abort(), MOST_MS);
    const stopped = new Promise<never>((_, no) =>
      mine.stop.signal.addEventListener("abort", () => no(new Error("no answer")), { once: true }),
    );
    const end =
      <X>(then: (x: X) => void) =>
      (x: X) => {
        clearTimeout(slow);
        clearTimeout(most);
        if (now !== mine || over) return;
        over = true;
        then(x);
      };
    const asking: Asking = {
      tries: TRIES - asks,
      onAsk: () => ((mine.asks += 1), (mine.until = 0), tell()),
      onWait: (until) => ((mine.until = until), tell()),
    };
    Promise.race([read({ signal: mine.stop.signal, asking }), stopped]).then(
      end((got) => finish(got)),
      end((err) => {
        if (!signal?.aborted) say(failedOf(err, mine));
        fail(err);
      }),
    );
  };
  go(0);
  const stop = () => now.stop.abort();
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  return {
    done,
    press: () => {
      if (over || !canReplace(now)) return;
      const was = now;
      say(null);
      go(was.asks);
      was.stop.abort();
    },
  };
}

/** `got`, or false once it has gone on as long as a step waits. */
export const inStep = (got: Promise<boolean>): Promise<boolean> =>
  new Promise((go) => {
    const late = setTimeout(() => go(false), SLOW_MS);
    void got.then((ok) => (clearTimeout(late), go(ok)));
  });
