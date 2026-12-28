// The fetch options of a GET of the api kept for `seconds`: the web's copy is
// never older than that. An answer rails-server itself holds comes on top (an
// owner's Uniswap or Balancer positions: five minutes).
//
// Next's fetch cache serves an answer past its `revalidate` to one more reader,
// whatever its age, while it asks again, and Vercel keeps it across deployments.
// So the interval's number goes into the key, as a header the api ignores: the
// next interval looks for an entry that is not there and waits for the read. A
// read that fails is not kept.

/** The longest a page waits for a read. */
export const READ_WAIT_MS = 15_000;

/** The interval `now` stands in, for a key. */
export const keptInterval = (seconds: number, now = Date.now()): string =>
  `${seconds}:${Math.floor(now / (seconds * 1000))}`;

/** `signal`: the caller's limit on the wait, where it has one. */
export const keptRead = (
  seconds: number,
  { now, signal = AbortSignal.timeout(READ_WAIT_MS) }: { now?: number; signal?: AbortSignal } = {},
) => ({
  next: { revalidate: seconds },
  headers: { "X-Rails-Kept": keptInterval(seconds, now) },
  signal,
});
