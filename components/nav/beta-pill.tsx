// The release-stage mark (H25; Miles 14 Dec 2026, sketch E): a solid orange
// "BETA" pill fixed at the window's foot on the left, its middle level with
// the feedback button's (H26) on the right, linking to what beta means. From
// 768px the theme switch (H1.1) stands 16px above it on the same left edge.
// Its orange is the mark's alone: the caution scale's orange means adverse.

import Link from "next/link";

/** The pill's colours: dark ink on orange, 5.9:1. */
const BETA_ORANGE = "#e8782e";
const BETA_INK = "#2a1606";

export function BetaPill() {
  return (
    <Link
      href="/about"
      prefetch={false}
      aria-label="Rails is in beta: what that means"
      title="Rails is in beta: what that means"
      // The feedback button is 48px from max(16px, the safe area): a 28px
      // pill 10px up from there shares its middle.
      className="fixed bottom-[calc(max(1rem,env(safe-area-inset-bottom))+10px)] left-4 z-40 flex h-7 items-center rounded-full px-3 text-[11px] font-bold uppercase leading-none tracking-wider shadow-md focus-ring md:left-3 print:hidden"
      style={{ backgroundColor: BETA_ORANGE, color: BETA_INK }}
      data-beta-pill=""
      data-anatomy="H25"
    >
      Beta
    </Link>
  );
}
