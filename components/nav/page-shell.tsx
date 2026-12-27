// The shell every page stands in (ui-jobs 67, 480, 498, 1140): the page
// column centred on the window. app/(app) draws the app column and AppFooter
// in it; app/(site) and the root 404 draw the site column, whose pages set
// their own widths and full-bleed bands, and SiteFooter. The site header
// (H2, components/nav/site-header.tsx) stands over the top of either; from md
// `min-[90rem]:mt-[29px]` starts the app column so a page's first row begins
// under it, 61px down (`APP_FIRST_ROW` in lib/shared/ui-grammar.ts), and 8px
// lower from md to there, where the glyph stands over the heading.
//
// The footer stands at the foot of the viewport on a short page: the body is a
// flex column (app/layout.tsx), the column fills what the strips and the header
// leave, and the page grows to push the footer down (ui-jobs 509).

import type { ReactNode } from "react";
import { AssetScopeStrip } from "@/components/shared/asset-scope-strip";
import { FocusChainGate } from "@/components/shared/aim-gate";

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
        <main className="relative mx-auto w-full max-w-7xl flex-1 px-4 md:mt-[37px] md:px-6 min-[90rem]:mt-[29px]">
          <FocusChainGate>{children}</FocusChainGate>
        </main>
      ) : (
        <main className="relative flex-1">
          <FocusChainGate>{children}</FocusChainGate>
        </main>
      )}
      {footer}
    </div>
  );
}
