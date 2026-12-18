"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Check } from "lucide-react";
import { FrontDoorSearch } from "@/components/shared/front-door-search";
import { RailsGlyphFull } from "@/components/nav/rails-glyph";
import { glyphHasSettled, markGlyphSettled } from "@/lib/home/glyph-gather";

// The inline blocking script in app/layout.tsx flips `data-hero-seen` on <html>
// before paint on hard loads, but it can't run on App Router soft navigations.
// Mirror that here with a layout effect (runs before paint, so no replay flash)
// and fall back to useEffect during SSR.
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Home hero — the site's front door (rails-ops decision 0051, ui-jobs 498): the
 * h1 naming the place (the mark, "Rails"), the strapline under it, the search
 * (H15) landing on the wallet view, the ticked terms (no login / chain
 * verified) (Miles, 15 Dec 2026). The way into /start
 * is in the profile control's menu (H20, ui-jobs 509). The explorer directory
 * lives further down the page under "Protocols on Rails"
 * (ProtocolRow), and the rail's chooser (H4) reaches it too.
 *
 * Entrance animation runs once per browser via the `data-hero-seen` flag set
 * on <html> by the inline blocking script in app/layout.tsx (matching CSS in
 * globals.css disables the keyframes once flipped). Stored in localStorage so
 * the flag persists across tabs and sessions. Doing the gate purely in CSS
 * keeps SSR markup identical to post-hydration markup so there's no flicker.
 *
 * The blocking script only runs on hard loads, so on soft navigations back to
 * the home page we replay the gate here: if the flag is already stored, set the
 * <html> attribute synchronously before paint so the animation stays suppressed.
 * On the genuine first play the flag is absent, so we leave the attribute alone
 * and let the animation finish, then store the flag for next time.
 *
 * The roster-wide position count is NOT here — it reads as evidence rather than
 * headline, so it heads the explorer directory (directory-heading.tsx).
 */
export function HomeHero() {
  const glyphRef = useRef<SVGSVGElement>(null);
  // The gather plays once per page load: a soft navigation back to home
  // settles the glyph before paint. Decided once per mount, so React's dev
  // double-run of effects reads the same answer. When the last stroke's
  // gather ends (at once under reduced motion, which runs none), or home is
  // left before it does, the live sample may mount (lib/home/glyph-gather.ts).
  const glyphSettles = useRef<boolean | null>(null);
  useIsomorphicLayoutEffect(() => {
    const svg = glyphRef.current;
    if (glyphSettles.current === null) glyphSettles.current = glyphHasSettled();
    if (glyphSettles.current) {
      svg?.setAttribute("data-settled", "");
      return;
    }
    const gather = svg?.lastElementChild?.getAnimations()[0];
    if (!gather) {
      markGlyphSettled();
      return;
    }
    let live = true;
    gather.finished.then(
      () => live && markGlyphSettled(),
      () => live && markGlyphSettled(),
    );
    return () => {
      live = false;
      // Leaving home mid-gather settles it, so a soft navigation back does
      // not replay it. Read after the commit: React's dev double-run unmounts
      // without removing the node, a real unmount removes it.
      setTimeout(() => {
        if (!svg?.isConnected) markGlyphSettled();
      });
    };
  }, []);
  useIsomorphicLayoutEffect(() => {
    try {
      if (localStorage.getItem("rails-hero-seen")) {
        document.documentElement.dataset.heroSeen = "1";
      } else {
        localStorage.setItem("rails-hero-seen", "1");
      }
    } catch {
      /* ignore */
    }
  }, []);

  return (
    // 128px above, 64px below (design round, 15 Dec 2026); below md the
    // header bar floats over the top of that band (HeaderBar's isHome branch).
    // overflow-x-clip: the glow is clipped at the sides.
    <section className="flex flex-col items-center text-center pt-32 pb-16 overflow-x-clip relative" data-anatomy="S1">
      <div className="absolute top-22 left-1/2 -translate-x-1/2 w-[500px] h-[220px] bg-[var(--marketing)]/[0.07] rounded-full blur-[80px] pointer-events-none" />
      {/* Design round (Miles, 15 Dec 2026): the full glyph, centred, over one
          line of one size: "Rails" (the h1, foreground, medium), then a middle
          dot and the strapline, muted. Both inline, so they share the line's
          baseline and the spaces round the dot are real spaces. */}
      <RailsGlyphFull ref={glyphRef} gather className="relative mb-8 h-auto w-[90px] overflow-visible sm:w-[120px]" />
      <div
        className="relative mb-10 px-4 text-center text-xl leading-tight sm:text-2xl animate-hero-fade-up"
        style={{ animationDelay: "0.05s" }}
      >
        <h1 className="inline font-medium tracking-tight text-foreground" data-hero-title="">
          Rails
        </h1>{" "}
        <p className="inline font-normal tracking-normal text-rb-500" data-hero-subtitle="">
          <span aria-hidden="true">·</span> Read-only UI for DeFi
        </p>
      </div>
      <div
        className="relative z-20 mb-12 w-full max-w-2xl px-4 text-left animate-hero-fade-up"
        style={{ animationDelay: "0.2s" }}
      >
        {/* No placeholder: the strapline above says what the field is for
            (Miles, 5 Nov 2026). The field keeps its accessible name. */}
        <FrontDoorSearch size="lg" suggest focusOnLoad placeholder="" />
      </div>
      {/* The terms, ticked, under the search (Miles, 5 Nov 2026); the checks
          carry the separation. */}
      <p className="relative mx-auto mb-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 min-[400px]:gap-x-4 min-[400px]:px-4 min-[520px]:gap-x-5 text-xs font-medium uppercase tracking-[0.1em] min-[400px]:tracking-[0.14em] text-rb-500 animate-hero-fade-up">
        {TERMS.map((term) => (
          <span key={term} className="inline-flex items-center gap-1.5">
            <Check className="h-3.5 w-3.5 text-green-500" strokeWidth={3} aria-hidden="true" />
            {term}
          </span>
        ))}
      </p>
    </section>
  );
}

// Rendered uppercase by the class on the <p>; the Check icon before each one
// is the separator.
/** The ticked terms; "Read-only" is left out because the strapline says it. */
const TERMS = ["No login", "Chain verified"];
