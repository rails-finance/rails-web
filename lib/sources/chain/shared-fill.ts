// One read per cache fill, kept alive until it lands (rails-ops ui-jobs 971).
// ----------------------------------------------------------------------------
// The vault directories sit behind `unstable_cache`, which does not share a
// miss: every render that misses at once starts its own multi-megabyte
// multicall read. `sharedFill` keys the load by directory and chain, so
// concurrent callers await one promise, and the entry is dropped when it
// settles, success or failure, so the next miss reads again.
//
// The map is per process. A Vercel function instance is one process, so the
// share holds among the renders one instance serves; two instances still read
// once each.
//
// The read is handed to `after()`, so the instance stays up until the answer
// reaches the cache even when the response that asked for it has already
// ended. Outside a request scope (build, a script) `after()` throws and the
// promise runs on by itself.
//
// The read runs outside any `withReadDeadline` scope: its answer is shared by
// every render waiting on it, so no one render's deadline may abandon it.

import { after } from "next/server";
import { outsideReadScope } from "./read-scope";

/** One map for the process, kept on globalThis so every bundle that loads this
 *  module (a page's, a route handler's) shares it. */
const inFlight = ((globalThis as { [k: symbol]: unknown })[Symbol.for("rails.chain.sharedFill")] ??= new Map<
  string,
  Promise<unknown>
>()) as Map<string, Promise<unknown>>;

/** `load()`'s answer, shared with every caller that asks for `key` while it runs. */
export function sharedFill<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const fill = outsideReadScope(() => Promise.resolve().then(load)).finally(() => inFlight.delete(key));
  inFlight.set(key, fill);
  try {
    after(() => fill.catch(() => undefined));
  } catch {
    // No request scope: nothing to keep alive.
  }
  return fill;
}
