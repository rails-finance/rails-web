// Serialize a Liquity V2 trove's current state + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). The whole point of the export is that Rails has
// already done the drift-resistant computation (liquidation price, collateral
// ratio, debt-in-front), so the markdown carries those computed numbers rather
// than leaving an LLM to guess them.
//
// This is a PURE function of the data already in scope on the trove detail
// page — it does no fetching. It works out its headline figures here,
// apart from the overview's (components/trove/TroveFirstView.tsx).
//
// Numbers are emitted at full precision (no compact "60K" notation) because an
// LLM reasons better over exact values than over rounded display strings.

import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import { formatExact, orTiny } from "@/lib/utils/format";
import { actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCollSurplusClaimEvent, isLiquityEvent } from "@/lib/shared/types/event-shape";
import { claimMarkdownLabel } from "@/lib/shared/liquity-coll-surplus-claim";
import { fmtMaxLtv, liquityV2Mcr, ltvPct } from "@/lib/liquity/ltv";
import { getBatchManagerByAddress } from "@/lib/services/batch-manager-service";
import { actionLabel, getEventActionKey } from "@/lib/shared/event-filter-helpers";
import { notesMarkdown, sentencesMarkdown, sentencesNote, type ExportedEvent } from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS, markdownTimelineSlice } from "@/lib/shared/markdown-history";
import { exactDebtAfter } from "@/lib/liquity/utils/interest-calculator";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import { printCount } from "@/lib/shared/plural";

export interface TroveMarkdownArgs {
  trove: TroveSummary;
  liveState?: TroveStateData;
  prices?: OraclePricesData;
  debtInFront: number | null;
  trovesAhead: number | null;
  /** Chronologically sorted (oldest → newest) event list. */
  events: BaseActivityEvent[];
  /** When the snapshot was taken (copy time). Passed in so the serializer
   *  stays pure — `new Date()` is unavailable in some runtimes and makes the
   *  output non-deterministic to test. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: TroveExportPage;
}

export interface TroveExportPage {
  url: string;
  /** The overview's lines, and the notes its marked words open (lib/shared/overview-markdown.ts). */
  overview: string[];
  /** Its notice and the text under its "More" (`underOverview`). */
  more: string[];
  notes: string[];
  /** Every event the Trove has. */
  totalEvents: number;
  numberOf: (e: BaseActivityEvent) => number;
  /** The newest events in the page's sentences (lib/liquity/trove-export-events.ts). */
  told: ExportedEvent[];
  /** What those sentences were written without (`troveExportUnread`). */
  unread: string[];
  /** The most rows its table lists; absent, `MARKDOWN_EVENT_ROWS`. */
  most?: number;
}

// ── Local formatters (full precision, no compact notation) ──

function num(n: number, maxDecimals = 2): string {
  if (!Number.isFinite(n)) return "—";
  const s = n.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
  // A non-zero amount below the rounding states every digit, never a false 0.
  return n !== 0 && parseFloat(s.replace(/,/g, "")) === 0 ? formatExact(n) : s;
}

/** Token amount — a few more decimals than money. */
function amt(n: number): string {
  return num(n, 4);
}

function usd(n: number): string {
  return "$" + num(n, 2);
}

function bold(n: number): string {
  return `${num(n, 2)} BOLD`;
}

/** "2026-06-21 06:53 UTC" — unambiguous for an LLM reader. */
function fmtUtc(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const pad = (x: number) => String(x).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`
  );
}

function fmtUtcFromDate(d: Date): string {
  return fmtUtc(d.getTime() / 1000);
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

function statusLabel(status: TroveSummary["status"]): string {
  if (status === "open") return "Open";
  if (status === "closed") return "Closed";
  return "Liquidated";
}

export function troveToMarkdown(args: TroveMarkdownArgs): string {
  const { trove, events } = args;
  const ct = trove.collateralType;
  const lines = troveSummaryMarkdown(args);

  const { page } = args;
  if (page) lines.push(...sentencesMarkdown(page.told), ...notesMarkdown(page.notes, TERM_NOTES));

  // ── Activity timeline ──
  lines.push(...timelineTable(events, ct, page));

  return lines.join("\n");
}

/** The position's card as Markdown: the header, the headlines and the
 *  lifetime, without the timeline. The test exports
 *  (scripts/exports-liquity-v2.mjs) open each position with it. */
export function troveSummaryMarkdown(args: TroveMarkdownArgs): string[] {
  const { trove, events, generatedAt } = args;
  const ct = trove.collateralType;
  const lines: string[] = [];

  // ── Header ──
  lines.push(`# Liquity V2 trove — ${ct} #${shortId(trove.id)}`);
  lines.push("");
  const { page } = args;
  const said =
    page &&
    sentencesNote(page.told.length, Math.min(events.length, page.most ?? MARKDOWN_EVENT_ROWS), page.totalEvents);
  lines.push(
    `> Point-in-time snapshot ${page ? `of [this Rails page](${page.url}) ` : ""}generated ${fmtUtcFromDate(generatedAt)}. ` +
      `${said ? `${said} ` : ""}Balances and prices are live reads at generation time and drift as the market and position change. ` +
      `Not financial advice.`,
  );
  lines.push("");
  if (page?.unread.length) lines.push(...page.unread.flatMap((s) => [s, ""]));

  const owner = trove.status === "open" ? trove.owner : trove.lastOwner;
  lines.push(`- **Status:** ${statusLabel(trove.status)}${trove.isZombie ? " (dormant, debt below the minimum)" : ""}`);
  if (owner) lines.push(`- **Owner:** ${trove.ownerEns ? `${trove.ownerEns} (${owner})` : owner}`);
  lines.push(`- **Collateral type:** ${ct}`);
  lines.push(`- **Trove ID:** ${trove.id}`);
  lines.push("");

  // ── Status-specific headline block ──
  // Where the page draws its overview, that states the position.
  const drawn = page != null && page.overview.length > 0;
  if (drawn) lines.push("## Overview", "", ...page.overview, "", ...page.more);
  else lines.push(...(trove.status === "open" ? openHeadlines(args) : closedOrLiquidatedHeadlines(trove)));

  // ── Lifetime ──
  lines.push("## Lifetime");
  if (!drawn) {
    lines.push(`- **Peak debt:** ${bold(trove.debt.peak)}`);
    lines.push(`- **Peak collateral:** ${amt(trove.collateral.peakAmount)} ${ct}`);
  }
  if (trove.activity?.createdAt) lines.push(`- **Opened:** ${fmtUtc(trove.activity.createdAt)}`);
  if (trove.activity?.lastActivityAt) lines.push(`- **Last activity:** ${fmtUtc(trove.activity.lastActivityAt)}`);
  // The overview counts the transactions and redemptions.
  if (drawn) lines.push(`- **Events:** ${page.totalEvents.toLocaleString("en-US")}`);
  else
    lines.push(
      `- **Transactions:** ${printCount(trove.activity?.transactionCount ?? events.length)}` +
        (trove.activity?.redemptionCount ? ` · **Redemptions:** ${printCount(trove.activity.redemptionCount)}` : ""),
    );
  lines.push("");
  return lines;
}

function openHeadlines(args: TroveMarkdownArgs): string[] {
  const { trove, liveState, prices, debtInFront, trovesAhead } = args;
  const ct = trove.collateralType;
  const out: string[] = [];

  const displayDebt = liveState?.debt.entire ?? trove.debt.current;
  const displayRecordedDebt = liveState?.debt.recorded ?? trove.debt.current;
  const displayAccruedInterest = liveState?.debt.accruedInterest;
  const displayInterestRate = liveState?.rates.annualInterestRate ?? trove.metrics.interestRate;
  const displayManagementFee = liveState?.rates.accruedBatchManagementFee;
  const displayCollateral = liveState?.collateral.entire ?? trove.collateral.amount;

  const priceKey = ct.toLowerCase() as keyof OraclePricesData;
  const currentPrice = prices ? prices[priceKey] : undefined;
  const collateralUsd = currentPrice ? displayCollateral * currentPrice : null;
  const collateralRatio =
    collateralUsd && displayDebt > 0 ? (collateralUsd / displayDebt) * 100 : (trove.metrics.collateralRatio ?? null);
  const mcr = liquityV2Mcr(ct);
  const liqPrice =
    mcr != null && displayCollateral > 0 && displayDebt > 0 ? (displayDebt * mcr) / displayCollateral : null;

  const annualInterestCost = (displayRecordedDebt * displayInterestRate) / 100;
  const dailyInterestCost = annualInterestCost / 365;

  out.push("## Headlines");

  // Debt + breakdown
  if (displayAccruedInterest !== undefined) {
    let debtLine = `- **Debt:** ${bold(displayDebt)} — ${bold(displayRecordedDebt)} carried + ${bold(displayAccruedInterest)} accrued interest`;
    if (trove.batch.isMember && displayManagementFee !== undefined && displayManagementFee > 0) {
      debtLine += ` + ${bold(displayManagementFee)} management fees`;
    }
    out.push(debtLine);
  } else {
    out.push(`- **Debt:** ${bold(displayDebt)}`);
  }

  // Collateral
  if (currentPrice && collateralUsd) {
    out.push(
      `- **Collateral:** ${amt(displayCollateral)} ${ct} (worth ${usd(collateralUsd)} at ${usd(currentPrice)} / ${ct})`,
    );
  } else {
    out.push(`- **Collateral:** ${amt(displayCollateral)} ${ct}`);
  }

  // LTV, the debt over the collateral's value (decision 0065)
  const ltv = ltvPct(collateralRatio);
  if (ltv != null) {
    out.push(`- **LTV:** ${num(ltv, 1)}% (Max LTV ${fmtMaxLtv(ct) ?? "—"}; above it the trove can be liquidated)`);
  }

  // Liquidation price + buffer
  if (liqPrice) {
    let liqLine = `- **Liquidation price:** ${usd(liqPrice)} / ${ct}`;
    if (currentPrice && currentPrice > 0) {
      const dropPct = ((currentPrice - liqPrice) / currentPrice) * 100;
      liqLine += ` (current ${usd(currentPrice)} — a ${num(dropPct, 1)}% drop reaches liquidation)`;
    }
    out.push(liqLine);
  }

  // Interest rate + who manages it
  if (trove.batch.isMember) {
    const mgr = getBatchManagerByAddress(trove.batch.manager)?.name ?? "a delegate";
    out.push(
      `- **Interest rate:** ${num(displayInterestRate, 2)}% managed by ${mgr} (+${num(trove.batch.managementFee, 2)}% management fee)`,
    );
  } else {
    out.push(`- **Interest rate:** ${num(displayInterestRate, 2)}% (self-managed)`);
  }
  out.push("");

  // ── Economics ──
  out.push("## Economics");
  out.push(`- **Interest cost:** ~${bold(dailyInterestCost)}/day (~${bold(annualInterestCost)}/year)`);
  if (trove.batch.isMember && trove.batch.managementFee > 0) {
    const annualMgmt = (displayRecordedDebt * trove.batch.managementFee) / 100;
    out.push(`- **Management fee:** ~${bold(annualMgmt / 365)}/day (~${bold(annualMgmt)}/year)`);
  }
  if (debtInFront !== null && debtInFront !== undefined) {
    let difLine = `- **Debt in front:** ~${bold(debtInFront)} is redeemed before this trove: the troves at the same or lower interest rate, and the branch's last dormant Trove when it has debt`;
    if (trovesAhead !== null && trovesAhead !== undefined) {
      difLine += ` (${trovesAhead} other trove${trovesAhead !== 1 ? "s" : ""})`;
    }
    out.push(difLine);
  }
  out.push("");

  return out;
}

function closedOrLiquidatedHeadlines(trove: TroveSummary): string[] {
  const out: string[] = [];
  out.push("## Headlines");
  if (trove.status === "liquidated") {
    out.push(
      `- This trove was **liquidated** when its LTV rose above the ${fmtMaxLtv(trove.collateralType) ?? "branch's"} Max LTV for ${trove.collateralType}.`,
    );
  } else {
    out.push(`- This trove is **closed** — all debt was repaid and remaining collateral returned to the owner.`);
  }
  out.push("");
  return out;
}

/** The event's action in the table and over its sentences; null for a row that is no event of the Trove's. */
export function troveEventLabel(e: BaseActivityEvent): string | null {
  if (isCollSurplusClaimEvent(e)) return claimMarkdownLabel(e.context.data);
  return isLiquityEvent(e) ? actionLabel(getEventActionKey(e), "liquity-v2-troves") : null;
}

/** The timeline table; exported for its unit test. With `page`, the newest rows
 *  alone, under the page's numbers. */
export function timelineTable(all: BaseActivityEvent[], collateralType: string, page?: TroveExportPage): string[] {
  const out: string[] = [];
  const slice = page
    ? markdownTimelineSlice(
        all,
        { totalEvents: page.totalEvents, firstTimestamp: null, folderMembers: 0 },
        { most: page.most },
      )
    : null;
  const events = slice?.rows ?? all;
  out.push(
    slice?.heading ??
      `## Activity timeline (${printCount(events.length)} event${events.length === 1 ? "" : "s"}, oldest first)`,
  );
  out.push("");
  if (events.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(`| # | Date | Action | Debt after (BOLD) | Collateral after (${collateralType}) |${txHead()}`);
  out.push(`|---|------|--------|-------------------|------------------------|${txRule()}`);
  events.forEach((e, i) => {
    const at = page ? num(page.numberOf(e) || NaN, 0) : i + 1;
    const label = troveEventLabel(e) ?? "";
    if (isCollSurplusClaimEvent(e)) {
      out.push(`| ${at} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | — | — |${txTail(e)}`);
      return;
    }
    if (!isLiquityEvent(e)) return;
    const d = e.context.data;
    const debtAfter = d.stateAfter ? orTiny(exactDebtAfter(d), num(d.stateAfter.debt, 2)) : "—";
    const collAfter = d.stateAfter ? amt(d.stateAfter.coll) : "—";
    out.push(`| ${at} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${debtAfter} | ${collAfter} |${txTail(e)}`);
  });
  out.push("");
  return out;
}
