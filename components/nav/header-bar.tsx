"use client";

import { useIsHome } from "@/hooks/useIsHome";

import { BrandToggle } from "@/components/nav/brand-toggle";
import { ProfileMenu } from "@/components/nav/profile-menu";
import { useSlashToSearch } from "@/components/shared/front-door-search";

export function HeaderBar() {
  // `/` reaches the search from every page; the bar is mounted on all of them.
  useSlashToSearch();

  // Home alone paints its own top-section gradient from the very top of the
  // viewport, so there the header floats over it (absolute, no reserved band)
  // instead of stacking above it — otherwise the body background shows through
  // the header strip and breaks the gradient. HomeHero's top padding reserves
  // the room.
  const isHome = useIsHome();

  return (
    <header
      data-anatomy="H2"
      // Below md the bar is the chrome: the Rails glyph at the left, which
      // opens the wallet panel (H15.1), and H20 at the right. From md the
      // same two stand in the column's corners (components/nav/page-shell.tsx),
      // so the header reads the same at every width (ui-jobs 1140).
      className={`${isHome ? "absolute inset-x-0 top-0 z-40" : "relative z-40 mb-2"} md:hidden`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between py-4 pl-[11px] pr-4">
        {/* Left: the glyph, its mark on the page's 16px edge. Right: H20,
            with the inspector indicator (H7.4) left of it while the
            inspector is armed on a page with a traced value (ui-jobs 651);
            the way into /start and the theme are in its menu. */}
        <BrandToggle placement="header" />
        <div className="flex items-center gap-2" data-header-cluster="">
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}
