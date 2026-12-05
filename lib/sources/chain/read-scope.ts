// A chain read a render deadline gave up on is cancelled (ui-jobs 966).
// ----------------------------------------------------------------------------
// A server render that races a read against a deadline runs the read through
// `withReadDeadline`, which opens a read scope: an AbortSignal carried in an
// AsyncLocalStorage, aborted when the deadline wins. Only the byte-budget
// batch transport (byte-batch.ts, `chainBatchClient`) reads the scope: a call
// it queues inside one is abandoned with it, dropped from its batch if still
// queued, and a POST whose every call is abandoned is aborted. Every
// abandoned call rejects with `ReadAbandonedError`, which no retry layer asks
// again. Reads through `chainClient` (viem's `http`) or an HTTP hop run in
// the scope and are not cancelled by it. A call made outside any scope is
// never abandoned.
//
// viem 2.33 passes no per-call signal from `readContract` or `multicall` down
// to the transport, so the scope travels beside the call.
//
// A promise shared between renders (a module-level in-flight cache) that was
// started inside one render's scope rejects for every render waiting on it
// once that render's deadline passes.
//
// Imports nothing through `@/` and is not server-only, so a test loads it
// directly.

import { AsyncLocalStorage } from "node:async_hooks";
import { BaseError } from "viem";

/** One scope store for the process, kept on globalThis so every bundle that
 *  loads this module (a page's, a route handler's) reads the same one. */
const scope = ((globalThis as { [k: symbol]: unknown })[Symbol.for("rails.chain.readScope")] ??=
  new AsyncLocalStorage<AbortSignal>()) as AsyncLocalStorage<AbortSignal>;

/** The signal of the read scope the caller runs in, if any. */
export function currentReadSignal(): AbortSignal | undefined {
  return scope.getStore();
}

/** `fn()` run with no read scope, so no render's deadline can abandon its
 *  calls: for a read whose answer is shared beyond the render that started it
 *  (shared-fill.ts). */
export function outsideReadScope<T>(fn: () => T): T {
  return scope.exit(fn);
}

/** What an abandoned call rejects with. A viem `BaseError`, so viem's
 *  request wrapper passes it up unwrapped, named `AbortError`, as a fetch
 *  abort is, and carrying no `code` or `status`: the retry layers
 *  (range-refusal.ts, rpc.ts) do not ask it again. */
export class ReadAbandonedError extends BaseError {
  constructor() {
    super("chain read abandoned: the render that asked for it passed its deadline", { name: "AbortError" });
  }
}

const LATE = Symbol("late");

/**
 * `read()`'s answer, or `late()`'s where `read` has not settled within `ms`.
 * `read` runs in a read scope that is aborted when the deadline wins, so its
 * batched chain calls stop with it. A rejection of `read` before the deadline
 * passes through; `late` may throw. A scope opened inside another is aborted
 * with it.
 */
export async function withReadDeadline<T, L>(ms: number, read: () => Promise<T>, late: () => L): Promise<T | L> {
  const controller = new AbortController();
  const outer = scope.getStore();
  const signal = outer ? AbortSignal.any([outer, controller.signal]) : controller.signal;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), Math.max(0, ms));
  });
  try {
    const won = await Promise.race([scope.run(signal, read), deadline]);
    if (won !== LATE) return won as T;
    controller.abort();
    return late();
  } finally {
    clearTimeout(timer);
  }
}
