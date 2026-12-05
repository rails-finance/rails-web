// One read per key at a time (rails-ops ui-jobs 971).
// ----------------------------------------------------------------------------
// The vault directories sit behind `unstable_cache`, which shares neither a
// miss nor a stale entry's background revalidation between requests: each
// request that misses, or finds the entry stale, starts a multi-megabyte
// multicall read. Each directory passes `unstable_cache` a callback that goes
// through `sharedFill`, keyed by directory and chain, so those reads share one
// promise. The entry is dropped when the read settles, success or failure, so
// the next miss reads again.
//
// The map is per process. A Vercel function instance is one process, so the
// share holds among the renders one instance serves; two instances read once
// each.
//
// Next keeps each request's cache write alive (`withExecuteRevalidates` awaits
// the store's pending revalidations). The read is also handed to `after()`, so
// the instance stays up until it settles when the request that started it ends
// first while a joiner from another request still waits on it. Where there is
// no work store (a script, a unit test) `after()` throws and the read runs
// without it.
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
    // No work store: nothing to register with.
  }
  return fill;
}
