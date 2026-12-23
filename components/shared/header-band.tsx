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
// On a page whose timeline has a strip that docks (event-pane.tsx), the heading
// goes up out of the band as the strip comes to it, and the strip docks under
// the group: the heading's line is the events' (Miles, 23 Dec 2026). The page
// scrolled back to its strip brings it back.
// The band's place and the flag are written to the DOM in one animation
// frame per scroll, with no render. `?header=full|1|compact` holds one
// static stage instead.
//
// The server paints the heading in flow. After hydration, in one layout
// effect, the band goes fixed and an in-flow spacer takes its place, measured
// by a ResizeObserver into `--header-full-h`. The band's content takes the
// spacer's left edge and width, so the facehash stays on the cards' sidebar
// column whatever the page's padding. While it is fixed, the root's
// `--header-compact-h` (app/globals.css) is the stuck band's height, less the
// heading where a strip docks; anchors scroll clear of it
// and the profile control holds its place over it (`html[data-header-fixed]`
// in app/globals.css). A phone has no band: the heading scrolls as before.

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  HEADER_BAND,
  HEADER_SCROLL,
  HEADER_STAGE_NAMES,
  HEADER_STAGES,
  type HeaderStage,
} from "@/lib/shared/ui-grammar";

/** The query parameter naming the stage. */
const PARAM = "header";

/** The width the band stands from, the rail's breakpoint. */
const WIDE = "(min-width: 768px)";

/** The heading's root, which carries the compact flag. */
const ROOT = "[data-position-wallet-row]";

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

interface Box {
  /** The spacer's left edge, less the band's, and its width. */
  left: number;
  width: number;
}

export function HeaderBand({ stage, children }: { stage: HeaderStage; children: ReactNode }) {
  const v = HEADER_STAGES[stage];
  const wide = useWide();
  const on = v.fixed && wide;
  const moving = stage === "scroll";
  const spacer = useRef<HTMLDivElement>(null);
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
    const heightOf = (selector: string) => n.querySelector(selector)?.getBoundingClientRect().height ?? 0;
    // The stuck band's height with the heading in it.
    let stuck = 0;
    const measure = () => {
      const r = s.getBoundingClientRect();
      const left = r.left - b.getBoundingClientRect().left;
      if (moving) {
        // The spacer holds the full layout, so the page never moves with
        // the docking.
        const group = heightOf(GROUP);
        const title = heightOf(TITLE);
        s.style.setProperty("--header-full-h", `${group + (title && HEADER_SCROLL.titleGap + title)}px`);
        stuck = HEADER_SCROLL.stuckTop + group + title + HEADER_SCROLL.bottom;
        root.style.setProperty("--header-stuck-h", `${stuck}px`);
        root.style.setProperty("--header-title-h", `${title}px`);
      } else {
        const height = b.getBoundingClientRect().height;
        const top = r.top + window.scrollY;
        s.style.setProperty("--header-full-h", `${Math.max(0, height - top)}px`);
        root.style.setProperty("--header-stuck-h", `${height}px`);
      }
      setBox((was) => (was && was.left === left && was.width === r.width ? was : { left, width: r.width }));
      // A heading that has arrived moves the docking: judge the flag again.
      place();
    };
    let frame = 0;
    /** How far the docked strip has pushed the heading up out of the band. */
    const pushed = (title: HTMLElement | null) => {
      const strip = title && document.querySelector("[data-pane-strip]");
      if (!strip) return 0;
      return Math.min(title.offsetHeight, Math.max(0, stuck - strip.getBoundingClientRect().top));
    };
    const place = () => {
      frame = 0;
      if (!moving) return;
      const title = n.querySelector<HTMLElement>(TITLE);
      const up = pushed(title);
      if (title) {
        // Cut at the group's foot, so it never crosses the group.
        title.style.marginBottom = up ? `${-up}px` : "";
        title.style.transform = up ? `translateY(${-up}px)` : "";
        title.style.clipPath = up ? `inset(${up}px 0 0)` : "";
      }
      const past = window.scrollY - HEADER_SCROLL.travel;
      n.style.paddingTop = `${HEADER_SCROLL.stuckTop + Math.max(0, -past)}px`;
      // The ground under the heading opens once the page slides beneath it, so
      // at the top it covers nothing that follows the heading.
      n.style.paddingBottom = `${Math.min(HEADER_SCROLL.bottom, Math.max(0, past))}px`;
      const gap = title ? HEADER_SCROLL.titleGap : 0;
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
    // A key that reaches the heading while it is up brings the page back to it.
    const onFocus = (e: FocusEvent) => {
      const title = n.querySelector<HTMLElement>(TITLE);
      const dock = document.querySelector("[data-pane-dock]");
      if (!dock || !(e.target instanceof Element) || !title?.contains(e.target)) return;
      if (e.target.matches(":focus-visible") && pushed(title) > 0)
        window.scrollTo({ top: dock.getBoundingClientRect().top + window.scrollY - stuck, behavior: "instant" });
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(b);
    seen.observe(s);
    if (row) seen.observe(row);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, { passive: true });
    n.addEventListener("focusin", onFocus);
    root.dataset.headerFixed = "";
    return () => {
      seen.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", onScroll);
      n.removeEventListener("focusin", onFocus);
      delete root.dataset.headerFixed;
      if (row) delete row.dataset.headerCompact;
      n.style.removeProperty("padding-top");
      n.style.removeProperty("padding-bottom");
      n.style.removeProperty("--header-title-gap");
      root.style.removeProperty("--header-stuck-h");
      root.style.removeProperty("--header-title-h");
      n.querySelector(TITLE)?.removeAttribute("style");
    };
  }, [on, moving]);

  if (!on) return <div data-header-band="flow">{children}</div>;
  return (
    <>
      <div ref={spacer} className="h-[var(--header-full-h)]" aria-hidden="true" data-header-spacer="" />
      <div ref={band} className={`${HEADER_BAND.band} ${v.bottom} ${v.ground}`} data-header-band="fixed">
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
    </>
  );
}
