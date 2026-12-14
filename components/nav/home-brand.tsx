"use client";

// The Rails mark, the link home, centred in the phone header bar (H2) on
// every page (ui-jobs 514); the beta mark (H25) is at the window's foot.

import Link from "next/link";

import { RailsMark } from "@/components/nav/rails-mark";

export function HomeBrand() {
  return (
    <Link
      href="/"
      className="flex h-[38px] items-center gap-1.5 rounded-lg pr-1 text-foreground focus-ring"
      aria-label="Rails home"
      data-home-brand=""
    >
      <span className="flex h-[38px] w-[38px] items-center justify-center">
        <RailsMark size={30} />
      </span>
    </Link>
  );
}
