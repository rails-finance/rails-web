"use client";

// A long list's rows, drawn where the reader is. Every row has its place in the
// list: one near the window is drawn, and any other is a stand-in of its
// height that holds its words, so find in page and a screen reader meet it in
// order. A row stays drawn while it is chosen, holds the focus or stands open.
// Which rows are drawn is `lib/shared/near-rows.ts`.

import {
  Fragment,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { TIMELINE_ROW_GAP } from "@/lib/shared/spine-metrics";
import { firstPast, nextSpan, type Span } from "@/lib/shared/near-rows";

/** Rows drawn each side of one asked for. */
const ROUND = 8;
/** Rows one stand-in holds where none of them is drawn. */
const BLOCK = 16;
/** The most rows a selection keeps drawn. */
const SELECTED = 120;
/** Rows a print draws. */
export const PRINTED = 400;
/** A row's height before any of its kind has been measured. */
const FIRST_GUESS = 64;

export interface NearRowsHandle {
  /** The rows drawn, in the list's order. */
  drawn: () => number[];
  isDrawn: (i: number) => boolean;
  /** Draws a row and the ones round it; `onDrawn` follows. */
  draw: (i: number) => void;
  /** The first row in the window. */
  first: () => number;
  /** Before rows go in or out: the page stays on the chosen row where it is in
   *  the window, else on the first row there, or, once that one is gone, on the newest row left that is no later. */
  hold: () => void;
  onDrawn: (() => void) | null;
}

export interface NearRow {
  key: string;
  /** The row's newest moment. */
  at: number;
  /** Rows of one kind are about one height. Its first word names a wider kind,
   *  whose height stands for one not drawn yet. */
  kind: string;
  words: string;
  /** The rows it opens to, where it is drawn as several. */
  holds?: number;
  /** What stands over the row and under it, always drawn. */
  over: ReactNode;
  under: ReactNode;
  draw: () => ReactNode;
  find: () => HTMLElement | null;
}

/** Where a row stands on the screen. */
interface Box {
  top: number;
  bottom: number;
}
/** A stand-in's element, and its rows' tops in it. */
interface StandIn {
  el: HTMLElement;
  tops: number[];
  heights: number[];
}

/** Rows not drawn: their height, with their words where they stand. */
function Stand({
  stands,
  from,
  heights,
  words,
}: {
  stands: RefObject<Map<number, StandIn>>;
  from: number;
  heights: number[];
  words: string[];
}) {
  const tops: number[] = [];
  let y = 0;
  for (const h of heights) {
    tops.push(y);
    y += h + TIMELINE_ROW_GAP;
  }
  return (
    <div
      ref={(el) => {
        const map = stands.current;
        if (!el) return;
        const mine = { el, tops, heights };
        for (let k = 0; k < tops.length; k++) map.set(from + k, mine);
        return () => {
          for (let k = 0; k < tops.length; k++) if (map.get(from + k) === mine) map.delete(from + k);
        };
      }}
      className="shrink-0 whitespace-nowrap text-xs text-transparent print:hidden"
      style={{ height: y - TIMELINE_ROW_GAP, contain: "strict" }}
      data-row-stand={from}
      data-row-stand-of={heights.length}
    >
      {heights.every((h) => h === heights[0]) ? (
        // One block of text, a line to a row.
        <div className="whitespace-pre" style={{ lineHeight: `${heights[0] + TIMELINE_ROW_GAP}px` }}>
          {words.map((w) => w.replace(/\n/g, " ")).join("\n")}
        </div>
      ) : (
        words.map((w, k) => (
          <div key={k} style={{ height: heights[k] + TIMELINE_ROW_GAP }}>
            {w}
          </div>
        ))
      )}
    </div>
  );
}

const sortOf = (kind: string) => kind.split(" ", 1)[0];

export function NearRows({
  count,
  row,
  on,
  upTo,
  handle,
  onCount,
  must = -1,
  start = 0,
  inGroup = false,
}: {
  count: number;
  /** A new function each time the rows could draw differently. */
  row: (i: number) => NearRow;
  /** Off, the rows up to `upTo` are drawn. */
  on: boolean;
  upTo: number;
  handle: Ref<NearRowsHandle>;
  /** How many rows are drawn, each time they change while `on`. */
  onCount: (n: number) => void;
  /** A row always drawn: the one a link lands on. */
  must?: number;
  /** The first of the rows drawn before the window is measured. */
  start?: number;
  /** A group's members, whose list stands in the page's: the page keeps what
   *  follows the list where all of it is over the window. */
  inGroup?: boolean;
}) {
  const [span, setSpan] = useState<Span>({ from: start, to: start + upTo });
  const [printing, setPrinting] = useState(false);
  const [aim, setAim] = useState<Span | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(() => new Map());
  // A row's height as it was last drawn, by its key.
  const heights = useRef(new Map<string, number>());
  const stands = useRef(new Map<number, StandIn>());
  // What was in the window when the rows last changed, and where.
  const anchor = useRef<{ i: number; key: string; at: number; top: number; el?: Element } | null>(null);
  // The list's foot, where all of it is over the window.
  const foot = useRef<{ i: number; bottom: number } | null>(null);
  // The row the page shows while rows go in or out, and the place it had.
  const [held, setHeld] = useState<{ i: number; key: string; at: number } | null>(null);
  const onDrawn = useRef<(() => void) | null>(null);

  const drawnAt = (i: number, key: string) =>
    printing
      ? i < PRINTED
      : on
        ? i === 0 ||
          i === count - 1 ||
          i === must ||
          (i >= span.from && i < span.to) ||
          (aim != null && i >= aim.from && i < aim.to) ||
          kept.has(key)
        : i < upTo;

  // Drawn rows and stand-ins, kept until the list draws differently.
  const made = useMemo(() => {
    void row;
    return {
      rows: [] as (NearRow | undefined)[],
      real: [] as ReactNode[],
      stand: [] as ReactNode[],
      block: [] as ReactNode[],
      sizes,
    };
  }, [row, sizes]);
  const rowAt = (i: number) => (made.rows[i] ??= row(i));
  const guess = (kind: string) => {
    for (const k of [kind, sortOf(kind), ""]) if (sizes.has(k)) return sizes.get(k)!;
    return FIRST_GUESS;
  };
  const heightOf = (r: NearRow) =>
    heights.current.get(r.key) ??
    (r.holds ? r.holds * (guess("event") + TIMELINE_ROW_GAP) - TIMELINE_ROW_GAP : guess(r.kind));
  if (held) {
    // The rows drawn are named by their places, which moved with the row.
    const i = placeOf(held);
    setHeld(null);
    setAim(null);
    if (i != null && i !== held.i) setSpan({ from: Math.max(0, span.from + i - held.i), to: span.to + i - held.i });
  }
  /** Where a row stands now, from where it stood. */
  function placeOf(was: { i: number; key: string; at: number }): number | null {
    if (was.i < count && rowAt(was.i).key === was.key) return was.i;
    for (let i = 0; i < count; i++) if (rowAt(i).key === was.key) return i;
    for (let i = 0; i < count; i++) if (rowAt(i).at <= was.at) return i;
    return count > 0 ? count - 1 : null;
  }
  const real: number[] = [];
  const out: ReactNode[] = [];
  const last = printing ? Math.min(count, PRINTED) : on ? count : Math.min(count, upTo);
  for (let from = 0; from < last; from += BLOCK) {
    const to = Math.min(last, from + BLOCK);
    const n = from / BLOCK;
    let idle = on;
    for (let i = from; i < to && idle; i++) {
      const r = rowAt(i);
      idle = !drawnAt(i, r.key) && r.over == null && r.under == null;
    }
    // None of the block's rows is drawn: one stand-in for them all.
    if (idle) {
      for (let i = from; i < to; i++) made.real[i] = made.stand[i] = undefined;
      out.push((made.block[n] ??= blockOf(from, to)));
      continue;
    }
    made.block[n] = undefined;
    for (let i = from; i < to; i++) {
      const r = rowAt(i);
      if (drawnAt(i, r.key)) {
        real.push(i);
        made.stand[i] = undefined;
        out.push(
          (made.real[i] ??= (
            <Fragment key={r.key}>
              {r.over}
              {r.draw()}
              {r.under}
            </Fragment>
          )),
        );
      } else {
        made.real[i] = undefined;
        out.push(
          (made.stand[i] ??= (
            <Fragment key={r.key}>
              {r.over}
              <Stand stands={stands} from={i} heights={[heightOf(r)]} words={[r.words]} />
              {r.under}
            </Fragment>
          )),
        );
      }
    }
  }
  function blockOf(from: number, to: number) {
    const rows = Array.from({ length: to - from }, (_, k) => rowAt(from + k));
    return (
      <Stand
        key={`stand ${rows[0].key}`}
        stands={stands}
        from={from}
        heights={rows.map(heightOf)}
        words={rows.map((r) => r.words)}
      />
    );
  }

  // What is measured is the rows drawn or stood in for: the rest have no place.
  const live = useRef({ count: last, rowAt, placeOf, real, span, kept, sizes, printing });
  useLayoutEffect(() => {
    live.current = { count: last, rowAt, placeOf, real, span, kept, sizes, printing };
  });

  const drawnNow = real.length;
  useEffect(() => {
    if (on) onCount(drawnNow);
  }, [on, onCount, drawnNow]);

  const tools = useMemo(() => {
    /** A drawn row's element in the list. */
    const elOf = (i: number): HTMLElement | null => {
      let el = live.current.rowAt(i).find();
      while (el?.parentElement && !el.parentElement.matches("[data-spine-list], [data-group-members]"))
        el = el.parentElement;
      return el;
    };
    const rectOf = (i: number): Box | undefined => {
      const stand = stands.current.get(i);
      if (!stand) return elOf(i)?.getBoundingClientRect();
      const k = i - Number(stand.el.dataset.rowStand);
      const top = stand.el.getBoundingClientRect().top + stand.tops[k];
      return { top, bottom: top + stand.heights[k] };
    };
    /** The rows in the window. */
    const seen = (): Span => {
      const { count } = live.current;
      const foot = (i: number) => rectOf(i)?.bottom ?? -Infinity;
      const from = firstPast(count, foot, 0);
      return { from, to: Math.min(count, firstPast(count, foot, window.innerHeight) + 1) };
    };
    /** In an open group whose row starts over the window, the member there: the
     *  group's list keeps its place, so the row's top does not say it. */
    const memberIn = (i: number): Element | undefined => {
      const list = elOf(i)?.querySelector("[data-group-members]");
      if (!list || list.getBoundingClientRect().top >= 0) return undefined;
      const own = [...list.children];
      const at = own[firstPast(own.length, (k) => own[k].getBoundingClientRect().bottom, 0)];
      return at ?? list;
    };
    /** Before the rows drawn change: what is in the window, the heights of the
     *  rows drawn, and which of them stay. */
    const note = (next: Span | null, first: number) => {
      const { real, rowAt, kept, sizes, count } = live.current;
      const el = first < count ? memberIn(first) : undefined;
      const top = el ? el.getBoundingClientRect().top : first < count ? rectOf(first)?.top : undefined;
      anchor.current = top != null ? { i: first, key: rowAt(first).key, at: rowAt(first).at, top, el } : null;
      const end = inGroup && first >= count && count > 0 ? rectOf(count - 1)?.bottom : undefined;
      foot.current = end != null ? { i: count - 1, bottom: end } : null;
      const stay = new Set<string>();
      let learnt: Map<string, number> | null = null;
      for (const i of real) {
        const el = elOf(i);
        if (!el) continue;
        const { key, kind, holds } = rowAt(i);
        const open = el.querySelector('[aria-expanded="true"]') != null;
        heights.current.set(key, el.offsetHeight);
        if (!sizes.has(kind) && !open && !holds) {
          learnt ??= new Map(sizes);
          for (const k of [kind, sortOf(kind), ""]) if (!learnt.has(k)) learnt.set(k, el.offsetHeight);
        }
        if (next && i >= next.from && i < next.to) continue;
        if (open || el.querySelector("[data-pane-at]") || el.contains(document.activeElement)) stay.add(key);
      }
      if (learnt) setSizes(learnt);
      if (stay.size !== kept.size || [...stay].some((k) => !kept.has(k))) setKept(stay);
    };
    /** The chosen row, where it is in the window. */
    const chosen = (): number | null => {
      const at = document.querySelector("[data-spine-list] [data-pane-at]")?.getBoundingClientRect();
      if (!at || at.bottom <= 0 || at.top >= window.innerHeight) return null;
      return live.current.real.find((i) => elOf(i)?.querySelector("[data-pane-at]") != null) ?? null;
    };
    return { rectOf, seen, chosen, note };
  }, [inGroup]);

  useImperativeHandle(
    handle,
    () => ({
      drawn: () => live.current.real,
      isDrawn: (i) => live.current.real.includes(i),
      draw: (i) => {
        tools.note(live.current.span, tools.seen().from);
        setAim({ from: i - ROUND, to: i + ROUND + 1 });
      },
      first: () => tools.seen().from,
      hold: () => {
        tools.note(live.current.span, tools.chosen() ?? tools.seen().from);
        const a = anchor.current;
        if (a) setHeld({ i: a.i, key: a.key, at: a.at });
      },
      get onDrawn() {
        return onDrawn.current;
      },
      set onDrawn(fn) {
        onDrawn.current = fn;
      },
    }),
    [tools],
  );

  // The rows changed above the window: the page stays on what it showed.
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const f = foot.current;
    foot.current = null;
    if (a) {
      const i = a.el ? null : live.current.placeOf(a);
      const top = a.el?.isConnected ? a.el.getBoundingClientRect().top : i == null ? undefined : tools.rectOf(i)?.top;
      const by = (top ?? a.top) - a.top;
      if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
    } else if (f && f.i === last - 1) {
      const by = (tools.rectOf(f.i)?.bottom ?? f.bottom) - f.bottom;
      if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
    }
    onDrawn.current?.();
  }, [tools, last, span, aim, kept, sizes, printing]);

  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let width = window.innerWidth;
    const go = () => {
      frame = 0;
      const { span, count, printing } = live.current;
      if (printing) return;
      const seen = tools.seen();
      let next = nextSpan(span, seen, count);
      // A selection may reach rows out of the window.
      const reach = { from: Math.min(next.from, span.from), to: Math.max(next.to, span.to) };
      if (reach.to - reach.from <= SELECTED && document.getSelection()?.isCollapsed === false) next = reach;
      if (next.from === span.from && next.to === span.to) return;
      // Drawn at once: a scroll in between would count as the rows having moved.
      flushSync(() => {
        tools.note(next, seen.from);
        setSpan(next);
      });
      if (seen.from >= next.from && seen.to <= next.to) ask();
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(go);
    };
    const onResize = () => {
      if (window.innerWidth === width) return ask();
      width = window.innerWidth;
      heights.current.clear();
      setSizes(new Map());
      ask();
    };
    const beforePrint = () => flushSync(() => setPrinting(true));
    const afterPrint = () => {
      flushSync(() => setPrinting(false));
      ask();
    };
    ask();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, [on, count, tools]);

  return out;
}
