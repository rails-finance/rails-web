"use client";

// The Show all N / Hide control under a closed list's summary
// (lib/shared/list-summary.ts): muted, foreground on hover and focus, its
// chevron turning with it. The protocol map's boxes and the pETH page's
// places panel draw it.

import { disclosureProps } from "@/components/shared/disclosure";

export function ListToggle({
  open,
  count,
  panelId,
  onToggle,
}: {
  open: boolean;
  /** The lines the list holds. */
  count: number;
  /** The id of the list it opens. */
  panelId: string;
  onToggle: () => void;
}) {
  const n = count.toLocaleString("en-US");
  return (
    <button
      {...disclosureProps(open, panelId, onToggle)}
      className="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded text-rb-500 hover:text-foreground focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      aria-label={open ? `Hide the ${n} places` : `Show all ${n} places`}
      data-list-toggle=""
      onClick={onToggle}
    >
      {open ? "Hide" : `Show all ${n}`}
      <svg
        className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}
