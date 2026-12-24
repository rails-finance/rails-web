"use client";

import { useEffect, useLayoutEffect } from "react";
import { Check } from "lucide-react";
import { FrontDoorSearch } from "@/components/shared/front-door-search";
import { RailsGlyph } from "@/components/nav/rails-glyph";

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
 * (ProtocolRow), and the wallet panel's chooser (H4) reaches it too.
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
    // site header floats over the top of that band (SiteHeader draws no spacer there).
    // overflow-x-clip: the glow is clipped at the sides.
    <section className="flex flex-col items-center text-center pt-32 pb-16 overflow-x-clip relative" data-anatomy="S1">
      <div className="absolute top-22 left-1/2 -translate-x-1/2 w-[500px] h-[220px] bg-[var(--marketing)]/[0.07] rounded-full blur-[80px] pointer-events-none" />
      {/* Design round (Miles, 15 Dec 2026; glyph 23 Dec 2026): the glyph,
          60px tall, centred, still, over one line of one size: "Rails" (the h1, foreground, medium), then a middle
          dot and the strapline, muted. Both inline, so they share the line's
          baseline and the spaces round the dot are real spaces. */}
      <RailsGlyph className="relative mb-8 h-[60px] w-auto" />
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
