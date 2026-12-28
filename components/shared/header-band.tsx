"use client";

// The fixed header (Miles, 18 Dec 2026): from md the wallet
// group on a wallet-keyed page stands in a band fixed to the viewport's top,
// the page scrolling under it. Its stages, and their values, are
// `HEADER_STAGES` (lib/shared/ui-grammar.ts).
//
// `scroll`, the default, moves with the page: the band rises with the scroll
// until the group is centred on the profile control (`HEADER_SCROLL`), then
// holds there. The position heading, in the band under the group, keeps its
// place in the page until it meets the group, and docks there on a line of
// its own (`--header-title-gap` closes from `HEADER_SCROLL.titleGap` to 0).
// Docked, the heading's root takes `data-header-compact`, which draws the
// band's glass, and every element keeps its size (Miles, 22 Dec 2026);
// coming back, the root lets it go `HEADER_SCROLL.slack` px before the
// heading leaves the group.
// On a page whose timeline has a strip that docks (event-pane.tsx) the strip
// pushes the band off the top and takes its place (Miles, 23 Dec 2026). The
// band is then sticky in a run that ends where the strip begins, so the
// browser moves it with the scroll. The spacer marks the band's place for the
// site header (`data-sticky-head`, components/nav/site-header.tsx), which the
// rising group pushes off the top in the same way.
// The band's place and the flag are written to the DOM in one animation
// frame per scroll, with no render. `?header=full|1|compact` holds one
// static stage instead.
//
// The server paints the heading in flow. After hydration, in one layout
// effect, the band goes fixed and an in-flow spacer takes its place, measured
// by a ResizeObserver into `--header-full-h`. The band's content takes the
// spacer's left edge and width, so the facehash stays on the cards' sidebar
// column whatever the page's padding. While it is fixed, the root's
// `--header-compact-h` is the stuck band's height and anchors scroll clear of
// it (`html[data-header-fixed]` in app/globals.css). Below md the band stands on a page whose strip docks, and
// moves the same way; on any other page a phone's heading scrolls with it.

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import {
  HEADER_BAND,
  HEADER_SCROLL,
  HEADER_STAGE_NAMES,
  HEADER_STAGES,
  HEADING_STACK,
  type HeaderStage,
} from "@/lib/shared/ui-grammar";

/** The query parameter naming the stage. */
const PARAM = "header";

/** The width the band stands from, md. */
const WIDE = "(min-width: 768px)";

/** The heading's root, which carries the compact flag. */
const ROOT = "[data-position-wallet-row], [data-wallet-heading], [data-protocol-heading]";

/** The wallet group's row in the band. */
const GROUP = "[data-header-stage]";

/** The position heading under it, or the line held for it. */
const TITLE = "[data-position-heading], [data-position-heading-reserve]";

/** The stage the address asks for, read once after hydration; `scroll` by
 *  default. */
export function useHeaderStage(): HeaderStage {
  const [stage, setStage] = useState<HeaderStage>("scroll");
  useLayoutEffect(() => {
    const asked = new URLSearchParams(window.location.search).get(PARAM);
    const found = HEADER_STAGE_NAMES.find((s) => s === asked);
    if (found) setStage(found);
  }, []);
  return stage;
}

function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const q = window.matchMedia(WIDE);
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}

/** The root's mark of a page whose strip docks, which PaneStrip sets. */
const PANE_PAGE = "data-pane-page";
const watchPanePage = (fn: () => void) => {
  const seen = new MutationObserver(fn);
  seen.observe(document.documentElement, { attributeFilter: [PANE_PAGE] });
  return () => seen.disconnect();
};
const usePanePage = () =>
  useSyncExternalStore(
    watchPanePage,
    () => document.documentElement.hasAttribute(PANE_PAGE),
    () => false,
  );

const waiting = new Map<string, string | null>();

/** Sets the band's height or flag on the page's root, or takes it off (null),
 *  once the work in hand is done, still ahead of the next paint. Every element
 *  takes its styles again after either, so one written between two
 *  measurements would cost a phone a restyle of the whole page (ui-jobs 1256).
 *  Nothing measured in this file moves with them. */
function writeRoot(name: "--header-stuck-h" | "data-header-fixed", value: string | null) {
  if (waiting.size === 0) queueMicrotask(flushRoot);
  waiting.set(name, value);
}

function flushRoot() {
  const root = document.documentElement;
  for (const [name, value] of waiting) {
    if (name.startsWith("--")) {
      if (value == null) root.style.removeProperty(name);
      else if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    } else if (value == null) root.removeAttribute(name);
    else if (root.getAttribute(name) !== value) root.setAttribute(name, value);
  }
  waiting.clear();
}

interface Box {
  /** The spacer's left edge, less the band's, and its width. */
  left: number;
  width: number;
}

export function HeaderBand({ stage, children }: { stage: HeaderStage; children: ReactNode }) {
  const v = HEADER_STAGES[stage];
  const wide = useWide();
  const panePage = usePanePage();
  const moving = stage === "scroll";
  const on = v.fixed && (wide || (panePage && moving));
  const stuckTop = wide ? HEADER_SCROLL.stuckTop : HEADER_SCROLL.phoneTop;
  const spacer = useRef<HTMLDivElement>(null);
  const run = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const s = spacer.current;
    const b = band.current;
    const n = inner.current;
    if (!on || !s || !b || !n) {
      setBox(null);
      return;
    }
    const root = document.documentElement;
    const row = b.closest<HTMLElement>(ROOT);
    // The run ends where the strip stands before it docks.
    let ends = NaN;
    // Measured off the spacer: a notice over the page moves it down.
    let travel: number = HEADER_SCROLL.travel;
    const end = () => {
      const r = run.current;
      const dock = panePage ? document.querySelector("[data-pane-dock]") : null;
      const strip = dock?.nextElementSibling;
      const from = r?.offsetParent;
      if (!r || !dock || !strip || !from) return;
      const y = window.scrollY;
      const to = dock.getBoundingClientRect().bottom + y + (parseFloat(getComputedStyle(strip).marginTop) || 0);
      const { left, top } = from.getBoundingClientRect();
      r.style.left = `${-left}px`;
      r.style.width = `${root.clientWidth}px`;
      if (Math.abs(to - ends) < 0.5) return;
      ends = to;
      r.style.top = `${-(top + y)}px`;
      r.style.height = `${to}px`;
    };
    const heightOf = (selector: string) => n.querySelector(selector)?.getBoundingClientRect().height ?? 0;
    const measure = () => {
      // The run is put in its place first: the band's edge is read off it.
      end();
      const r = s.getBoundingClientRect();
      const left = r.left - b.getBoundingClientRect().left;
      if (moving) travel = r.top + window.scrollY - stuckTop;
      if (moving) {
        // The spacer holds the full layout, so the page never moves with
        // the docking.
        const group = heightOf(GROUP);
        const title = heightOf(TITLE);
        s.style.setProperty("--header-full-h", `${group + (title && HEADER_SCROLL.titleGap + title)}px`);
        writeRoot("--header-stuck-h", `${stuckTop + group + title + HEADER_SCROLL.bottom}px`);
      } else {
        const height = b.getBoundingClientRect().height;
        const top = r.top + window.scrollY;
        s.style.setProperty("--header-full-h", `${Math.max(0, height - top)}px`);
        writeRoot("--header-stuck-h", `${height}px`);
      }
      setBox((was) => (was && was.left === left && was.width === r.width ? was : { left, width: r.width }));
      // A heading that has arrived moves the docking: judge the flag again.
      place();
    };
    let frame = 0;
    const place = () => {
      frame = 0;
      end();
      if (!moving) return;
      const past = window.scrollY - travel;
      n.style.paddingTop = `${stuckTop + Math.max(0, -past)}px`;
      // The ground under the heading opens once the page slides beneath it, so
      // at the top it covers nothing that follows the heading.
      n.style.paddingBottom = `${Math.min(HEADER_SCROLL.bottom, Math.max(0, past))}px`;
      const gap = n.querySelector(TITLE) ? HEADER_SCROLL.titleGap : 0;
      n.style.setProperty("--header-title-gap", `${Math.max(0, gap - Math.max(0, past))}px`);
      if (!row) return;
      const compact = row.dataset.headerCompact !== undefined;
      const next = past > gap - (compact ? HEADER_SCROLL.slack : 0);
      if (next !== compact) {
        if (next) row.dataset.headerCompact = "";
        else delete row.dataset.headerCompact;
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(b);
    seen.observe(s);
    if (row) seen.observe(row);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    writeRoot("data-header-fixed", "");
    return () => {
      seen.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll);
      writeRoot("data-header-fixed", null);
      if (row) delete row.dataset.headerCompact;
      n.style.removeProperty("padding-top");
      n.style.removeProperty("padding-bottom");
      n.style.removeProperty("--header-title-gap");
      writeRoot("--header-stuck-h", null);
      run.current?.removeAttribute("style");
    };
  }, [on, moving, panePage, wide, stuckTop]);

  if (!on) return <div data-header-band="flow">{children}</div>;
  return (
    <>
      <div
        ref={spacer}
        className="h-[var(--header-full-h)]"
        aria-hidden="true"
        data-header-spacer=""
        data-sticky-head=""
      />
      <div ref={run} className={panePage ? HEADER_BAND.run : "contents"}>
        <div
          ref={band}
          className={`${panePage ? HEADER_BAND.pushed : HEADER_BAND.band} ${v.bottom} ${v.ground}`}
          data-header-band="fixed"
        >
          <div
            ref={inner}
            style={
              {
                // `scroll` places the band per frame.
                ...(moving ? {} : { paddingTop: v.top }),
                marginLeft: box?.left ?? 0,
                width: box?.width ?? "100%",
              } as CSSProperties
            }
          >
            {children}
          </div>
        </div>
      </div>
    </>
  );
}

/** How far under the stack the strip is when the stack's line fades, px. */
const LEAVING = 48;

/** The last of the first row's way to the top, over which it takes its stuck
 *  form (`--stack-met`, 0 to 1), px. */
const MEETING = 24;

/** The position heading's rows, which stack as the page scrolls (Miles, 27 Dec
 *  2026): each `data-stack-row` sticks under the one before it as it meets it,
 *  at its own size, and the whole stack leaves together, pushed off by the
 *  strip that docks. On a page with no such strip the stack stays from 768px;
 *  on a phone nothing would take it away again, so there the rows, and the
 *  profile control with them (`data-heading-free` on the root), scroll with
 *  the page, unless the heading `stays` (a listing's, ui-jobs 1285). While the page's placeholder stands a strip can still come, and
 *  the rows stick.
 *
 *  Every row is sticky in one run that ends where the strip begins, so the
 *  browser moves them with the scroll. A row's bottom margin is the stack still
 *  to come under it, so all of them reach the run's end at once; the next row
 *  takes that margin back. The run's length past the rows is a filler the page
 *  takes back too, so the rows stand in the flow as the server drew them. The
 *  glass is one ground behind the stack, drawn once the page passes under the
 *  last row (`data-header-compact` on the heading's root). The first row's
 *  facehash goes from 24px to 16px as the row meets the top, tied to the scroll
 *  (Miles, 27 Dec 2026), within a row that keeps its height. */
export function HeadingStack({ stays = false, children }: { stays?: boolean; children: ReactNode }) {
  const panePage = usePanePage();
  const run = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const filler = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const r = run.current;
    const g = ground.current;
    const f = filler.current;
    if (!r || !g || !f) return;
    const root = document.documentElement;
    const head = r.closest<HTMLElement>(ROOT);
    let stack = 0;
    let firstTop: number = HEADING_STACK.top;
    let meeting = MEETING;
    /** Sets a style only where it changes, so the observer settles. */
    const put = (el: HTMLElement, name: string, value: string) => {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    };
    const measure = () => {
      const rows = [...r.querySelectorAll<HTMLElement>("[data-stack-row]")];
      // A row that shrinks as it sticks (`data-stack-lose`, px) keeps its box in
      // the flow, and sticks half the loss higher.
      const lost = rows.map((row) => (wide.matches ? Number(row.dataset.stackLose ?? 0) : 0));
      const heights = rows.map((row, i) => row.getBoundingClientRect().height - lost[i]);
      // A heading that stays leads with its larger line, centred on the profile
      // control as the wallet row's 24px is.
      const start = stays ? HEADING_STACK.top + 12 - (heights[0] ?? 24) / 2 : HEADING_STACK.top;
      firstTop = start - (lost[0] ?? 0) / 2;
      meeting = lost[0] ? MEETING * 2 : MEETING;
      stack = start + heights.reduce((a, b) => a + b, 0) + HEADING_STACK.bottom;
      let top: number = start;
      // What the row before it (first the ground) left under itself.
      let lift = stack;
      rows.forEach((row, i) => {
        const at = top - lost[i] / 2;
        const rest = stack - at - heights[i] - lost[i];
        put(row, "--stack-top", `${at}px`);
        put(row, "--stack-lift", `${lift}px`);
        put(row, "--stack-rest", `${rest}px`);
        top += heights[i];
        lift = rest;
      });
      put(f, "--stack-lift", `${lift}px`);
      put(r, "--stack-h", `${stack}px`);
      const { left, right } = r.getBoundingClientRect();
      put(r, "--stack-l", `${-left}px`);
      put(r, "--stack-r", `${right - root.clientWidth}px`);
      place();
    };
    let frame = 0;
    let length = NaN;
    const wide = window.matchMedia(WIDE);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const place = () => {
      frame = 0;
      const free = !stays && !panePage && !wide.matches && !document.querySelector("[data-page-cover]");
      root.toggleAttribute("data-heading-free", free);
      if (free) {
        writeRoot("--header-stuck-h", "0px");
        put(r, "--stack-met", "0");
        // A run measured while it stuck would leave room under a shorter page.
        put(r, "--stack-run", "0px");
        length = NaN;
        head?.removeAttribute("data-header-compact");
        return;
      }
      writeRoot("--header-stuck-h", `${stack}px`);
      const first = r.querySelector<HTMLElement>("[data-stack-row]");
      if (first) {
        const met = 1 - Math.min(1, Math.max(0, (first.getBoundingClientRect().top - firstTop) / meeting));
        put(r, "--stack-met", `${still.matches ? Math.floor(met + 0.02) : Number(met.toFixed(3))}`);
      }
      const from = f.getBoundingClientRect().top;
      const dock = panePage ? document.querySelector("[data-pane-dock]") : null;
      const strip = dock?.nextElementSibling;
      const to =
        dock && strip
          ? dock.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(strip).marginTop) || 0)
          : document.body.getBoundingClientRect().bottom;
      const next = Math.max(0, to - from);
      if (!(Math.abs(next - length) < 0.5)) {
        length = next;
        r.style.setProperty("--stack-run", `${next}px`);
      }
      // The page starts to pass under the stack.
      head?.toggleAttribute("data-header-compact", from < stack - HEADING_STACK.bottom);
      // The strip is about to push the stack off: its line goes first.
      head?.toggleAttribute("data-stack-leaving", !!strip && to < stack + LEAVING);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(r);
    seen.observe(document.body);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", soon, { passive: true });
    writeRoot("data-header-fixed", "");
    const cover = document.querySelector("[data-page-cover]");
    const lifted = new MutationObserver(() => {
      if (!cover?.isConnected) place();
    });
    if (cover?.parentElement) lifted.observe(cover.parentElement, { childList: true });
    return () => {
      seen.disconnect();
      lifted.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", soon);
      root.removeAttribute("data-heading-free");
      writeRoot("data-header-fixed", null);
      writeRoot("--header-stuck-h", null);
      head?.removeAttribute("data-header-compact");
      head?.removeAttribute("data-stack-leaving");
    };
  }, [panePage, stays]);

  return (
    <div ref={run} data-heading-stack="">
      <div ref={ground} aria-hidden="true" className="header-glass" data-stack-ground="" />
      {children}
      <div ref={filler} aria-hidden="true" data-stack-run="" />
    </div>
  );
}
