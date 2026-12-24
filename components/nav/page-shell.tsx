// The shell every page stands in from md up (ui-jobs 67, 480, 498, 1140): the
// page column centred on the window, the Rails glyph (H15.1) at its top left
// and the profile control (H20) at its top right. app/(app) draws the app
// column and AppFooter in it; app/(site) and the root 404 draw the site
// column, whose pages set their own widths and full-bleed bands, and
// SiteFooter. Below md the header bar (H2) carries the same two.
//
// The app column: the two corners stand in a header row 15px from the
// window's top (`HEADER_ROW`), and `md:mt-[29px]` starts the column so a
// page's first row begins under it, 61px down (`APP_PULL`, `APP_FIRST_ROW` in
// lib/shared/ui-grammar.ts). Each corner reaches 10px past the content edge
// at its side, as the bar's controls do; the glyph's mark stands on the
// content's left edge. From 1400px the page leaves a margin, and the glyph
// moves into it, clear of the wallet group that sticks at the row's height
// on a position page (app/globals.css, `[data-brand-corner]`).
//
// The site column has no width of its own, so the corners stand in a
// max-w-7xl frame laid over its top at the same height.
//
// The footer stands at the foot of the viewport on a short page: the body is a
// flex column (app/layout.tsx), the column fills what the strips and the header
// bar leave, and the page grows to push the footer down (ui-jobs 509).

import type { CSSProperties, ReactNode } from "react";
import { APP_PULL, HEADER_ROW, PROFILE_CORNER } from "@/lib/shared/ui-grammar";
import { BrandToggle } from "@/components/nav/brand-toggle";
import { ProfileMenu } from "@/components/nav/profile-menu";
import { AssetScopeStrip } from "@/components/shared/asset-scope-strip";
import { FocusChainGate } from "@/components/shared/aim-gate";

/** A corner frame's place in the app column: its control `PROFILE_CORNER.top`
 *  px from the column's top, the variables the sticky rules read
 *  (app/globals.css). */
const FRAME_VARS = { "--app-pull": `${APP_PULL}px` } as CSSProperties;
const CORNER_VARS = { top: PROFILE_CORNER.top, "--corner-top": `${PROFILE_CORNER.top}px` } as CSSProperties;

export function PageShell({
  column,
  footer,
  children,
}: {
  column: "app" | "site";
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      {/* Focus mode's panel and arrival dialog (ui-jobs 557), in either
          column: Focus can be turned on from the home page's search. */}
      <AssetScopeStrip />
      {column === "app" ? (
        <main className="relative mx-auto w-full max-w-7xl flex-1 px-4 md:mt-[29px] md:px-6">
          {/* Each corner in a frame of its own spanning main's padding box,
              so the control keeps its place; while the fixed header stands
              the frames stick at the viewport's top over the band
              (app/globals.css). Two corners in one frame would stack. The
              glyph stands over the band (z-40) where it scrolls away with
              the page, below 1400px. */}
          <div className="-mx-4 h-0 md:-mx-6" style={FRAME_VARS} data-brand-frame="">
            <div
              className="absolute left-[19px] z-40 hidden items-center md:flex"
              style={CORNER_VARS}
              data-brand-corner=""
            >
              <BrandToggle placement="corner" />
            </div>
          </div>
          <div className="-mx-4 h-0 md:-mx-6" style={FRAME_VARS} data-profile-frame="">
            <div
              className="absolute right-3.5 z-10 hidden items-center gap-2 md:flex"
              style={CORNER_VARS}
              data-profile-corner=""
            >
              <ProfileMenu />
            </div>
          </div>
          <FocusChainGate>{children}</FocusChainGate>
        </main>
      ) : (
        <main className="relative flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 hidden md:block">
            <div className="relative mx-auto max-w-7xl px-4 md:px-6">
              <div
                className="pointer-events-auto absolute left-[19px] flex items-center"
                style={{ top: HEADER_ROW.top }}
                data-brand-corner=""
              >
                <BrandToggle placement="corner" />
              </div>
              <div
                className="pointer-events-auto absolute right-3.5 flex items-center gap-2"
                style={{ top: HEADER_ROW.top }}
                data-profile-corner=""
              >
                <ProfileMenu />
              </div>
            </div>
          </div>
          <FocusChainGate>{children}</FocusChainGate>
        </main>
      )}
      {footer}
    </div>
  );
}
