// A read the backend asks to wait: 429 (this reader's budget for the minute is
// used) and 503 with `Retry-After` (too much is being worked out at once). It
// is asked again once that time has passed; a wait longer than a reader would
// stay for (the day's budget) stands as the answer.

export const TRIES = 3;
export const LONGEST_S = 60;

/** What a caller hears of a read under way. */
export interface Asking {
  /** The asks it may make, `TRIES` at most. */
  tries?: number;
  /** Called as each ask is sent, and as each wait starts, with its end in ms. */
  onAsk?: () => void;
  onWait?: (until: number) => void;
}

/** Seconds to wait before asking again, or null where the answer stands. */
function waitOf(res: Response): number | null {
  if (res.status !== 429 && res.status !== 503) return null;
  const s = Number(res.headers.get("Retry-After") ?? NaN);
  return Number.isFinite(s) && s >= 0 && s <= LONGEST_S ? Math.max(s, 1) : null;
}

export async function fetchPatiently(
  ask: () => Promise<Response>,
  signal?: AbortSignal,
  { tries = TRIES, onAsk, onWait }: Asking = {},
): Promise<Response> {
  for (let i = 1; ; i++) {
    onAsk?.();
    const res = await ask();
    const wait = i < tries ? waitOf(res) : null;
    if (wait == null) return res;
    // Readers refused together do not all come back together.
    const ms = wait * 1000 + Math.random() * 500;
    onWait?.(Date.now() + ms);
    await new Promise((r) => setTimeout(r, ms));
    signal?.throwIfAborted();
  }
}
