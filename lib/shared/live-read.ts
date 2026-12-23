// A page's live chain read, and the end of its wait. The wait ends on a fresh
// answer, on a stale one (`chainStale`: the page keeps its indexed figures)
// and on a read that throws, so no figure stays pending.

/** Starts `read`. `on.answer` takes a fresh answer alone; `on.settled` runs
 *  once whatever came. Returns the cancel, after which neither runs. */
export function startLiveRead<T extends { chainStale?: boolean }>(
  read: () => Promise<T>,
  on: { answer: (data: T) => void; settled: () => void },
): () => void {
  let cancelled = false;
  read()
    .then((data) => {
      if (!cancelled && !data.chainStale) on.answer(data);
    })
    .catch(() => {
      // The indexed figures stand.
    })
    .finally(() => {
      if (!cancelled) on.settled();
    });
  return () => {
    cancelled = true;
  };
}
