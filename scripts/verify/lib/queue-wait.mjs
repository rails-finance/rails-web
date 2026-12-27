// Whether a page's first grouped read waited behind a read of the page left
// before it (scripts/verify/verify-preview-singles.mjs, case 1). One queue
// serves the tab (lib/shared/level-reads.ts `turn`), and leaving a page aborts
// its group in flight: that abort is the queue giving up the turn, so a read
// that starts on it waited for no answer.

/** How a read ended: `done` (its answer), `aborted` or `broke` (the network
 *  failed it), each in ms from the page's start. */
export function settleRead(read, { at, failure = null }) {
  if (read.done != null || read.aborted != null || read.broke != null) return;
  if (failure == null) read.done = at;
  else if (/ERR_ABORTED/.test(failure)) read.aborted = at;
  else read.broke = at;
}

/** The page can act on an answer before the browser reports it finished, so a
 *  read may be seen to start this many ms before the end that released it. */
const SKEW_MS = 200;

/** `{ waited, why }`: true where `first` started within `releaseMs` of the end
 *  of any of `befores`, the first page's groups, whichever of them it sent
 *  last. Else what the last one sent says: false where `first` did not wait,
 *  null where the times cannot say. */
export function queueWait({ befores, first, releaseMs }) {
  const said = [...befores].sort((a, b) => a.at - b.at).map((before) => waitOn({ before, first, releaseMs }));
  return said.find((x) => x.waited) ?? said.at(-1);
}

function waitOn({ before, first, releaseMs }) {
  const s = (ms) => `${(ms / 1000).toFixed(1)} s`;
  if (before.aborted != null)
    return { waited: false, why: `the first page's group was aborted at ${s(before.aborted)}, on leaving it` };
  const end = before.done ?? before.broke;
  const ended = before.done != null ? "answered" : "failed";
  if (end == null || first.at < end - SKEW_MS)
    return { waited: false, why: "it started with the first page's group still in flight" };
  if (first.at - end < releaseMs)
    return { waited: true, why: `it started as the first page's group ${ended} (${first.at - end} ms from it)` };
  return { waited: null, why: `it started ${s(first.at - end)} after the first page's group ${ended}` };
}
