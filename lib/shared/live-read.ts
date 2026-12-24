// A page's live chain read, and the end of its wait. The wait ends on a fresh
// answer, on a stale one (`chainStale`: the page keeps its indexed figures),
// on a read that throws and after `LIVE_WAIT_MS`, so no figure stays pending.

/** A live read that takes longer than this no longer holds a figure or the
 *  page back (lib/shared/page-wait.ts). */
export const LIVE_WAIT_MS = 8_000;

/** Starts `read`. `on.answer` takes a fresh answer alone; `on.settled` runs
 *  once whatever came, and after `waitMs` where nothing has; an answer that
 *  lands later is still taken. Returns the cancel, after which neither runs. */
export function startLiveRead<T extends { chainStale?: boolean }>(
  read: () => Promise<T>,
  on: { answer: (data: T) => void; settled: () => void },
  waitMs = LIVE_WAIT_MS,
): () => void {
  let cancelled = false;
  let settled = false;
  const settle = () => {
    clearTimeout(late);
    if (!cancelled && !settled) on.settled();
    settled = true;
  };
  const late = setTimeout(settle, waitMs);
  read()
    .then((data) => {
      if (!cancelled && !data.chainStale) on.answer(data);
    })
    .catch(() => {
      // The indexed figures stand.
    })
    .finally(settle);
  return () => {
    cancelled = true;
    clearTimeout(late);
  };
}
