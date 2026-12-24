// A read the backend asks to wait: 429 (this reader's budget for the minute is
// used) and 503 with `Retry-After` (too much is being worked out at once). It
// is asked again once that time has passed; a wait longer than a reader would
// stay for (the day's budget) stands as the answer.

const TRIES = 3;
const LONGEST_S = 60;

/** Seconds to wait before asking again, or null where the answer stands. */
function waitOf(res: Response): number | null {
  if (res.status !== 429 && res.status !== 503) return null;
  const s = Number(res.headers.get("Retry-After") ?? NaN);
  return Number.isFinite(s) && s >= 0 && s <= LONGEST_S ? Math.max(s, 1) : null;
}

export async function fetchPatiently(ask: () => Promise<Response>, signal?: AbortSignal): Promise<Response> {
  for (let i = 1; ; i++) {
    const res = await ask();
    const wait = i < TRIES ? waitOf(res) : null;
    if (wait == null) return res;
    // Readers refused together do not all come back together.
    await new Promise((r) => setTimeout(r, wait * 1000 + Math.random() * 500));
    signal?.throwIfAborted();
  }
}
