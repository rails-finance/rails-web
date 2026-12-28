"use client";

import { LwNotice } from "@/components/shared/lw-attribution";
import { ListLink } from "@/components/shared/list-link";

/** Slim app footer used on protocol pages (/liquity-v2, /trove/*).
 *  Single row: copyright + legal. Feedback is the floating button's (H26,
 *  ui-jobs 769). No ground of its
 *  own: the page's ground runs through it, and a hairline at its top, as wide
 *  as the text, is the division (Miles, 12 Nov 2026; ui-jobs 602). The "Built
 *  with support from Liquity" credit has been retired from this surface — it
 *  lives on the marketing site footer (see SiteFooter) where the messaging
 *  context fits — and so has the Coverage link: the depth matrix is reached
 *  from the explorer's own info page, not the legal row. */
export function AppFooter() {
  return (
    <footer className="mt-32" data-anatomy="H8">
      {/* The hairline spans the text's width, in the muted text tone at half strength.
          96px under the last line keep it clear of the feedback button (H26). */}
      <div className="max-w-7xl mx-auto px-4">
        <div className="border-t border-rb-500/50 pt-6 pb-24" data-footer-foot="">
          <div className="flex flex-col md:flex-row justify-between items-center md:items-start gap-6 md:gap-4">
            <div className="flex flex-col md:flex-row items-center gap-4">
              <p className="text-xs text-rb-500">© {new Date().getUTCFullYear()} Rails</p>
              <div className="flex gap-4">
                <ListLink href="/privacy" className="text-rb-500 hover:text-foreground text-xs transition-colors">
                  Privacy Policy
                </ListLink>
                <ListLink href="/terms" className="text-rb-500 hover:text-foreground text-xs transition-colors">
                  Terms of Service
                </ListLink>
              </div>
            </div>
          </div>
          {/* The charts' attribution (Lightweight Charts' licence), on every page. */}
          <p
            className="mt-4 text-center text-[11px] text-rb-500 md:text-left"
            data-lw-attribution=""
            data-anatomy="H8.2"
          >
            <LwNotice />
          </p>
        </div>
      </div>
    </footer>
  );
}
