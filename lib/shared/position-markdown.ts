// Shared formatters for the per-protocol position → Markdown serializers
// (lib/<proto>/position-to-markdown.ts). Numbers are emitted at full precision
// (no compact "60K" notation) because an LLM reasons better over exact values
// than over rounded display strings.

import { formatExact } from "@/lib/utils/format";

export function num(n: number, maxDecimals = 2): string {
  if (!Number.isFinite(n)) return "—";
  const s = n.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
  // A non-zero amount below the rounding states every digit, never a false 0.
  return n !== 0 && parseFloat(s.replace(/,/g, "")) === 0 ? formatExact(n) : s;
}

export function amt(n: number): string {
  return num(n, 6);
}

export function usd(n: number): string {
  return "$" + num(n, 2);
}

/** "2026-06-21 06:53 UTC" — unambiguous for an LLM reader. */
export function fmtUtc(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const pad = (x: number) => String(x).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  );
}

/** A linked short tx hash for the timeline table. */
export function txCell(e: { txHash: string; etherscanUrl?: string }): string {
  const short = e.txHash.slice(0, 10) + "…";
  return e.etherscanUrl ? `[${short}](${e.etherscanUrl})` : short;
}

// A copy made on a position page links each event's action to its Rails event
// page, and its timeline table has no Transaction column (Miles, 21 Dec 2026).
// The page hands the link for one synchronous build (`withEventLinks`, from
// components/shared/export-menu.tsx); a build without one (a unit test, a
// script) keeps the Transaction column.
let eventLink: ((id: string) => string) | null = null;

/** Runs `build` with each event's Rails event page at `link(id)`. */
export function withEventLinks<T>(link: ((id: string) => string) | null, build: () => T): T {
  const before = eventLink;
  eventLink = link;
  try {
    return build();
  } finally {
    eventLink = before;
  }
}

/** The timeline table's Transaction header cell, or nothing in a linked copy. */
export function txHead(): string {
  return eventLink ? "" : " Transaction |";
}

/** The Transaction column's rule under `txHead`. */
export function txRule(): string {
  return eventLink ? "" : "-------------|";
}

/** The Action cell: the action linked to its event page in a linked copy,
 *  with any note after it there. */
export function actionCell(e: { id: string }, label: string, note?: string | null): string {
  if (!eventLink) return label;
  return `[${label}](${eventLink(e.id)})${note ? ` — ${note}` : ""}`;
}

/** The Transaction cell and the cell's closing bar, or nothing in a linked
 *  copy; an unlinked copy keeps any note after the hash. */
export function txTail(e: { txHash: string; etherscanUrl?: string }, note?: string | null): string {
  return eventLink ? "" : ` ${txCell(e)}${note ? ` — ${note}` : ""} |`;
}
