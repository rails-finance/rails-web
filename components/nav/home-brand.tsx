"use client";

// The Rails mark, the link home, centred in the phone header bar (H2) on every
// page (ui-jobs 514). The beta badge is per explorer (ui-jobs 1036).

import Link from "next/link";

import { RailsGlyphFull } from "@/components/nav/rails-glyph";

export function HomeBrand() {
  return (
    <Link
      href="/"
      className="flex h-[38px] items-center rounded-lg text-foreground focus-ring"
      aria-label="Rails home"
      data-home-brand=""
    >
      <span className="flex h-[38px] w-[38px] items-center justify-center">
        <RailsGlyphFull className="h-auto w-[32.4px]" />
      </span>
    </Link>
  );
}
