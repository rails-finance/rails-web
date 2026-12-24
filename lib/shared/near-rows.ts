// Which of a long list's rows are drawn (components/shared/near-rows.tsx).

/** Rows `from` up to, not including, `to`. */
export interface Span {
  from: number;
  to: number;
}

/** Rows drawn past each edge of the window. */
export const AHEAD = 12;
/** Rows added at an edge in one frame, so a scroll never waits for a screenful. */
export const STEP = 2;

const clamp = (s: Span, count: number): Span => {
  const from = Math.max(0, Math.min(count, s.from));
  return { from, to: Math.max(from, Math.min(count, s.to)) };
};

/** The next span to draw, a frame on from `now`, with `seen` in the window.
 *  Rows in the window are drawn at once; the ones ahead of it a few a frame;
 *  the ones left well behind go. */
export function nextSpan(now: Span, seen: Span, count: number): Span {
  const want = clamp({ from: seen.from - AHEAD, to: seen.to + AHEAD }, count);
  // Out of reach of what is drawn: a new start round the window.
  if (seen.from >= now.to || seen.to <= now.from) return clamp({ from: seen.from - 1, to: seen.to + 1 }, count);
  const from = now.from > want.from ? Math.min(seen.from, Math.max(want.from, now.from - STEP)) : now.from;
  const to = now.to < want.to ? Math.max(seen.to, Math.min(want.to, now.to + STEP)) : now.to;
  return clamp(
    {
      from: from < want.from - AHEAD ? want.from : from,
      to: to > want.to + AHEAD ? want.to : to,
    },
    count,
  );
}

/** The first of `count` rows whose foot is past `y`, by halves. */
export function firstPast(count: number, foot: (i: number) => number, y: number): number {
  let [lo, hi] = [0, count];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (foot(mid) > y) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
