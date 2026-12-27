// The tie between a scrolled timeline and the strip and charts beside it
// (components/shared/event-pane.tsx): one mapping, read both ways, from the
// place on the list that stands at the reading line to a moment, in days (a
// whole number is that UTC day's close, a fraction a point between two).
// Rows stand evenly and their dates do not. So a row holds its own day while
// it stands near the line, and the stretch between two rows runs the time
// between them, eased at both ends. In that stretch the state is the older
// row's: the newer event has not happened yet.

/** A row of the list, newest first: where its top stands, and its newest and
 *  oldest day (a group's differ). */
export interface PaneRow {
  y: number;
  top: number;
  bottom: number;
}
export interface PaneMap {
  /** Where the line stands when the strip docks: the list is at `today`. */
  y0: number;
  today: number;
  rows: PaneRow[];
}

/** A scroll stops on a whole device pixel, up to one past the place asked. */
const ROUNDING = 1;
/** The share of the gap to the next row over which a row holds its day. */
const HOLD = 0.15;
/** The least way between two rows that crowd the line, px. */
const LEAST = 12;

const ease = (x: number) => x * x * (3 - 2 * x);
const unease = (v: number) => 0.5 - Math.sin(Math.asin(1 - 2 * v) / 3);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** The rows as a line that only runs back in time: a row's oldest day is
 *  never before the next row's newest. */
export function paneMap(y0: number, today: number, rows: PaneRow[]): PaneMap {
  const out: PaneRow[] = [];
  let ceil = today;
  rows.forEach((r, i) => {
    const top = Math.min(r.top, ceil);
    const next = rows[i + 1]?.top ?? -Infinity;
    const bottom = clamp(r.bottom, Math.min(next, top), top);
    ceil = bottom;
    out.push({ y: Math.max(r.y, out[i - 1]?.y ?? y0), top, bottom });
  });
  // Where the first row is far from the next as the strip docks, today gives way
  // to it there. Where short rows crowd the line, they share the way to the next
  // row evenly, so each is chosen in turn.
  const over = out.filter((r) => r.y <= y0).length;
  const way = (out[over]?.y ?? Infinity) - y0;
  if (over > 1 || (over === 1 && way < 3 * LEAST)) {
    const step = Number.isFinite(way) ? way / (over + 1) : LEAST;
    let last = y0;
    for (const [i, r] of out.entries()) {
      const y = Math.max(i < over ? y0 + step * (i + 1) : r.y, last + LEAST);
      if (i >= over && y === r.y) break;
      r.y = last = y;
    }
  }
  return { y0, today, rows: out };
}

/** The stretch before row `i`: where it opens and closes, and its two days. */
function stretch(m: PaneMap, i: number) {
  const r = m.rows[i];
  const p = m.rows[i - 1];
  const from = p ? p.y : m.y0;
  const gap = r.y - from;
  return { open: p ? from + gap * HOLD : from, close: r.y - gap * HOLD, newer: p ? p.bottom : m.today, older: r.top };
}

/** The moment and the row at a place on the list. Null: the list is at today,
 *  over its first row. */
export function paneAt(m: PaneMap, y: number): { day: number; row: number } | null {
  const n = m.rows.length;
  if (n === 0 || y <= m.y0 + ROUNDING) return null;
  for (let i = 0; i < n; i++) {
    const s = stretch(m, i);
    if (y < s.close) {
      const x = s.close > s.open ? clamp((y - s.open) / (s.close - s.open), 0, 1) : 1;
      return { day: s.newer + (s.older - s.newer) * ease(x), row: i };
    }
    const r = m.rows[i];
    const end = i + 1 < n ? stretch(m, i + 1).open : r.y;
    if (y <= end || i === n - 1) {
      const x = end > r.y ? clamp((y - r.y) / (end - r.y), 0, 1) : 0;
      return { day: r.top + (r.bottom - r.top) * x, row: i };
    }
  }
  return null;
}

/** Where the list stands at a moment: the newest row of that day at the line,
 *  or the place between two rows. */
export function paneY(m: PaneMap, day: number): { y: number; row: number } {
  const n = m.rows.length;
  if (n === 0 || day >= m.today) return { y: m.y0, row: 0 };
  const i = m.rows.findIndex((r) => r.bottom <= day);
  if (i < 0) return { y: m.rows[n - 1].y, row: n - 1 };
  const r = m.rows[i];
  if (day === r.top) return { y: r.y, row: i };
  if (day < r.top) {
    const end = i + 1 < n ? stretch(m, i + 1).open : r.y;
    return { y: r.y + ((r.top - day) / (r.top - r.bottom)) * (end - r.y), row: i };
  }
  const s = stretch(m, i);
  return { y: s.open + unease((s.newer - day) / (s.newer - s.older)) * (s.close - s.open), row: i };
}
