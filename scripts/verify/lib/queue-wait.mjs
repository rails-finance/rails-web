// How a watched read ended (scripts/verify/verify-preview-singles.mjs).

/** How a read ended: `done` (its answer), `aborted` or `broke` (the network
 *  failed it), each in ms from the page's start. */
export function settleRead(read, { at, failure = null }) {
  if (read.done != null || read.aborted != null || read.broke != null) return;
  if (failure == null) read.done = at;
  else if (/ERR_ABORTED/.test(failure)) read.aborted = at;
  else read.broke = at;
}
