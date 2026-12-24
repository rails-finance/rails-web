// Reads whose answer never changes (a past block, a mined transaction), kept
// for the page's life: one request a URL, shared by every card that asks while
// it is in flight. A failed read is forgotten, so a later visit asks again.
// hooks/usePageRead.ts draws one.

export interface PageRead<T> {
  /** The kept answer. */
  get: (url: string) => T | undefined;
  /** Whether the read is on its way. */
  pending: (url: string) => boolean;
  /** The kept answer, the read under way or a new one; null where it failed. */
  load: (url: string) => Promise<T | null>;
}

/** Fetches `url` once; null for a refusal, a failure or an answer `parse` turns down. */
export const fetchParsed =
  <T>(parse: (body: unknown) => T | null) =>
  (url: string): Promise<T | null> =>
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d == null ? null : parse(d)))
      .catch(() => null);

export function pageRead<T>(ask: (url: string) => Promise<T | null>): PageRead<T> {
  const kept = new Map<string, T>();
  const flying = new Map<string, Promise<T | null>>();
  return {
    get: (url) => kept.get(url),
    pending: (url) => flying.has(url),
    load: (url) => {
      const held = kept.get(url);
      if (held !== undefined) return Promise.resolve(held);
      const under = flying.get(url);
      if (under) return under;
      const p = ask(url)
        .catch(() => null)
        .then((v) => {
          flying.delete(url);
          if (v != null) kept.set(url, v);
          return v;
        });
      flying.set(url, p);
      return p;
    },
  };
}

/** Calls `start` once the reader has stood on one place for `ms`: each move
 *  of `at` (a row the scroll reaches) starts the wait again, so passing rows
 *  without resting starts nothing. Returns the stop, which cancels the wait. */
export function startAtRest(
  place: { at: () => unknown; subscribe: (heard: () => void) => () => void },
  start: () => void,
  ms: number,
): () => void {
  let at = place.at();
  let timer = setTimeout(fire, ms);
  const leave = place.subscribe(() => {
    if (place.at() === at) return;
    at = place.at();
    clearTimeout(timer);
    timer = setTimeout(fire, ms);
  });
  function fire() {
    leave();
    start();
  }
  return () => {
    leave();
    clearTimeout(timer);
  };
}
