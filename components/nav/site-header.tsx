"use client";

// The site header (H2): the Rails glyph (H15.1) at the page's top left and
// the profile control (H20) at its top right, one row at every width (Miles,
// 24 Dec 2026). It rises `SITE_HEADER.rise` px with the page and then sticks
// at the window's top, where its glass and hairline come on
// (`html[data-site-stuck]`, app/globals.css). From 1440px the glyph stands in
// the window's corner; below, on the column's left edge.
//
// A sticky head in the page's content takes the top from it: the header is
// sticky in a frame that ends where the first head stands in the flow, so the
// head pushes it off as it arrives and brings it back on the way down, the
// browser moving both with the scroll. A head marks its place in the flow
// with `data-sticky-head`, on an element that does not itself stick (the
// wallet band's spacer, the strip's dock); a page with no head keeps the
// header all the way down. The frame's end is measured on layout change
// only. Before it is measured, and on a page with no head, the frame runs the
// page's whole height, so the server's paint is already right there.
//
// The profile control does not leave with the row (Miles, 27 Dec 2026): it is
// sticky in a frame of its own and stays at the top right, over the heading,
// until the timeline's strip takes the top.
//
// Below md the row stands in a band of its own height at the page's top (a
// spacer holds its place in the flow); from md it stands over the column's
// first 61px, which the column leaves free (`APP_FIRST_ROW`), and 8px more
// where the glyph stands over the heading. On the home page
// it floats over the hero's band at every width.

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

import { BrandToggle } from "@/components/nav/brand-toggle";
import { ProfileMenu } from "@/components/nav/profile-menu";
import { useSlashToSearch } from "@/components/shared/front-door-search";
import { useIsHome } from "@/hooks/useIsHome";

/** A head's place in the flow. */
const HEAD = "[data-sticky-head]";

/** The strip that docks, before it does. */
const STRIP = "[data-pane-dock]";

/** Writes the frame's height, from its place to the first head's top, to the
 *  root's `--site-run`; with no head the frame runs to the page's end.
 *  A heading stands right under the header and pushes it off before the page
 *  passes beneath, so it wears no glass there (`data-site-led`).
 *  The profile control's frame ends at the strip (`--profile-run`). */
function useHeadRun() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const was: Record<string, string> = {};
    const measure = () => {
      frame = 0;
      const page = document.body.getBoundingClientRect();
      // Under a notice strip the frames begin at its foot.
      const top = document.querySelector("[data-site-header-frame]")?.getBoundingClientRect().top ?? page.top;
      const rest = top - page.top > 0.5 ? `${page.bottom - top}px` : "";
      const put = (name: string, run: string) => {
        if (run === (was[name] ?? "")) return;
        was[name] = run;
        if (run) root.style.setProperty(name, run);
        else root.style.removeProperty(name);
      };
      const head = [...document.querySelectorAll<HTMLElement>(HEAD)].find((h) => h.getClientRects().length > 0);
      root.toggleAttribute("data-site-led", !!head && !head.matches(STRIP));
      put("--site-run", head ? `${Math.round(head.getBoundingClientRect().top - top)}px` : rest);
      const dock = document.querySelector<HTMLElement>(STRIP);
      const strip = dock?.nextElementSibling;
      const under = strip ? parseFloat(getComputedStyle(strip).marginTop) || 0 : 0;
      put("--profile-run", dock ? `${dock.getBoundingClientRect().bottom + under - top}px` : rest);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const seen = new ResizeObserver(soon);
    seen.observe(document.body);
    window.addEventListener("resize", soon);
    return () => {
      seen.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", soon);
      root.removeAttribute("data-site-led");
      root.style.removeProperty("--site-run");
      root.style.removeProperty("--profile-run");
    };
  }, [pathname]);
}

/** Marks the root `data-site-stuck` once the page has scrolled past the
 *  header's rise, read off a sentinel at that depth. */
function useStuck() {
  useEffect(() => {
    const mark = document.querySelector("[data-site-header-sentinel]");
    if (!mark) return;
    const root = document.documentElement;
    const seen = new IntersectionObserver(([e]) => root.toggleAttribute("data-site-stuck", !e.isIntersecting));
    seen.observe(mark);
    return () => {
      seen.disconnect();
      root.removeAttribute("data-site-stuck");
    };
  }, []);
}

export function SiteHeader() {
  // `/` reaches the search from every page.
  useSlashToSearch();
  useHeadRun();
  useStuck();
  const isHome = useIsHome();
  return (
    <>
      {/* Of no height: the frames, out of the flow, begin where it stands. */}
      <div>
        <div data-site-header-frame="" data-site-home={isHome ? "" : undefined}>
          <i aria-hidden="true" data-site-header-sentinel="" />
          <header data-anatomy="H2" data-site-header="" className="header-glass">
            <div className="relative mx-auto h-full max-w-7xl">
              <div data-brand-corner="">
                <BrandToggle />
              </div>
            </div>
          </header>
        </div>
        <div data-profile-frame="" data-site-home={isHome ? "" : undefined}>
          <div data-profile-stick="">
            <div className="relative mx-auto max-w-7xl">
              <div data-profile-corner="">
                <ProfileMenu />
              </div>
            </div>
          </div>
        </div>
      </div>
      {!isHome && <div aria-hidden="true" data-site-header-spacer="" />}
    </>
  );
}
