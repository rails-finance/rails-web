// Serialize an Aave V4 spoke position's current state + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Like the Liquity export, the point is that Rails
// has already done the drift-resistant computation (health factor, liquidation
// price/buffer, borrowing power) from chain-state balances, so the markdown
// carries those computed numbers rather than leaving an LLM to guess them.
//
// This is a PURE function of the data already in scope on the spoke detail page
// — it does no fetching. The headline numbers are read straight off the
// AaveSpokeCardInfo the card renders, and the liquidation buffer reuses the
// shared `liquidationBuffer` helper, so the export agrees with the on-page card,
// runway, and explanation number-for-number.
//
// Numbers are emitted at full precision (no compact "60K" notation) because an
// LLM reasons better over exact values than over rounded display strings.
//
// Aave numeric fields arrive over the wire as STRINGS to preserve precision;
// we parseFloat only here at serialization time (the render boundary), never at
// the data boundary.

import { aaveV4Held, aaveV4Owed } from "@/lib/aave-v4/last-balances";
import { hfLabelV4 } from "@/lib/aave-v4/format";
import { asOfWords } from "@/lib/shared/as-of";
import { factorText } from "@/lib/shared/format-compact";
import { aaveV4PeakState, type AaveV4UsdResult } from "@/lib/aave-v4/usd-receipt";
import { aaveV4SpokeSideUsd } from "@/lib/aave-v4/spoke-usd";
import { AAVE_V4_PEAK_WHAT, aaveV4NoFigureLine } from "@/lib/aave-v4/price-notes";
import { shownUsd } from "@/lib/shared/shown-usd";
import { formatExact } from "@/lib/utils/format";
import { actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import { type PriceEntry, resolvePrice } from "@/lib/aave/prices";
import {
  liquidationBuffer,
  type AaveSpokeCardInfo,
  type AaveV4InterestGap,
  type ReserveStats,
} from "@/lib/aave-v4/spoke-cards";
import { v4Apy } from "@/lib/aave-v4/rates";
import { hubChipParts } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import { actionLabel, getEventActionKey } from "@/lib/shared/event-filter-helpers";
import type { AaveV4Event } from "@/lib/aave-v4/event-prose";
import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";
import { notesMarkdown, sentencesMarkdown, sentencesNote, type ExportedEvent } from "@/lib/shared/export-sentences";
import { MARKDOWN_EVENT_ROWS, markdownTimelineSlice } from "@/lib/shared/markdown-history";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import { timesInWords } from "@/lib/shared/times-in-words";
import { printCount } from "@/lib/shared/plural";

export interface AaveV4SpokeMarkdownArgs {
  spokeName: string;
  wallet: string;
  /** The (chain-patched) card the page renders for this spoke. */
  card: AaveSpokeCardInfo;
  /** Per-reserve economics for the spoke — current balances + lifetime totals. */
  reserves: ReserveStats[];
  /** Live prices, for resolving per-asset USD at serialization time. */
  prices: Record<string, PriceEntry | number>;
  /** Chronologically sorted (oldest → newest), spoke-scoped event list. */
  events: BaseActivityEvent[];
  /** When the snapshot was taken (copy time). Passed in so the serializer stays
   *  pure — `new Date()` makes the output non-deterministic to test. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: AaveV4ExportPage;
}

export interface AaveV4ExportPage {
  url: string;
  /** The overview's lines, and the notes its marked words open (lib/shared/overview-markdown.ts).
   *  Empty on a page that draws none (Base's). */
  overview: string[];
  /** Its notice and the text under its "More" (`underOverview`). */
  more: string[];
  notes: string[];
  /** The timeline's rows, oldest first: a swap is one. */
  rows: BaseActivityEvent[];
  /** Every event the timeline has; null where the older ones are not counted. */
  totalEvents: number | null;
  numberOf: (e: BaseActivityEvent) => number;
  /** The event's word on the timeline, naming the account where it moved another's position. */
  titleOf: (e: AaveV4Event) => string;
  movesAnother: (e: AaveV4Event) => boolean;
  /** The newest events in the page's sentences (lib/aave-v4/export-events.ts). */
  told: ExportedEvent[];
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

/** What stands in the dollars' place where an asset's interest has none. */
const INTEREST_GAP: Record<AaveV4InterestGap, string> = {
  "not-read": "the price it built up at was not read",
  "no-near": "no price within 7 days of its events",
  "no-price": "no price now",
  unaccounted: "no dollar figure: the events do not account for every balance",
};

/** Token amount — a few more decimals than money. */
function amt(n: number): string {
  return num(n, 4);
}

function usd(n: number): string {
  return "$" + num(n, 2);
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

/** parseFloat a wire string (or number), defaulting to 0 on garbage. */
function toNum(v: string | number | undefined): number {
  if (v == null) return 0;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

export function spokeToMarkdown(args: AaveV4SpokeMarkdownArgs): string {
  const { spokeName, wallet, card, generatedAt, page } = args;
  // Where the page draws its overview, that states the position.
  const drawn = page != null && page.overview.length > 0;
  const whole = page == null || page.totalEvents === page.rows.length;
  const lines: string[] = [];

  // ── Header ──
  lines.push(`# Aave V4 position — ${spokeName} spoke`);
  lines.push("");
  const listed = Math.min(page?.rows.length ?? 0, page?.most ?? MARKDOWN_EVENT_ROWS);
  const said = page && sentencesNote(page.told.length, listed, page.totalEvents, page.totalEvents != null);
  lines.push(
    `> Point-in-time snapshot ${page ? `of [this Rails page](${page.url}) ` : ""}generated ${fmtUtcFromDate(generatedAt)}. ` +
      `${said ? `${said} ` : ""}` +
      // A page without an overview works its counts and peaks out from its rows.
      `${!drawn && !whole ? `The counts and peaks cover the newest ${num(page.rows.length, 0)} events alone, and the interest is left out because it needs every event. ` : ""}` +
      (card.balancesAsOf && !card.isClosed && !card.openUnknown
        ? `The spoke was not read: balances are ${asOfWords(card.balancesAsOf)}, the position's last event, and leave out ` +
          `${card.balancesAsOf.basis === "chain" ? "interest since then" : "interest"}. Prices are live reads. Not financial advice.`
        : `Balances, prices, and health factor are live reads at generation time and ` +
          `drift as the market and position change. Not financial advice.`),
  );
  lines.push("");

  // The live card's outcome word; the liquidation count line below states the
  // whole history.
  const statusLabel = card.isClosed ? (card.ending.liquidated ? "Liquidated" : "Closed") : "Open";

  if (!card.openUnknown) lines.push(`- **Status:** ${statusLabel}`);
  lines.push(`- **Wallet:** ${wallet}`);
  const hubChip = hubChipParts(card.hub, card.debtHubs);
  lines.push(
    `- **Spoke:** ${spokeName} (${hubChip.collateral} hub${hubChip.debt ? ` · debt on ${hubChip.debt}` : ""})`,
  );
  if (!drawn && card.liquidationCount > 0) {
    const earlier = card.isClosed ? card.ending.earlier : null;
    lines.push(
      `- **Liquidations:** ${printCount(card.liquidationCount)} on this spoke` +
        (earlier
          ? ` (${printCount(earlier.liquidations)} before the position last started from nothing${earlier.last != null ? `, last on ${fmtUtc(earlier.last)}` : ""})`
          : ""),
    );
  }
  lines.push("");

  // ── Status-specific headline block ──
  if (drawn) {
    lines.push("## Overview", "", ...page.overview, "", ...page.more);
    // Its headlines total each side in dollars: the assets, and what each falls to.
    // Without the spoke's read a balance adds up the events, which takes all of them.
    const read = args.reserves.some((r) => r.currentSupplied != null || r.currentBorrowed != null);
    if (!card.isClosed && !card.openUnknown && (whole || read || card.balancesAsOf)) lines.push(...assetsNow(args));
  } else if (card.isClosed) {
    lines.push(...closedHeadlines(card));
  } else if (!card.openUnknown) {
    lines.push(...openHeadlines(args));
  }

  // ── Lifetime ──
  lines.push("## Lifetime");
  // The peaks as the card draws them: the receipt's figure, or no figure and
  // the reserves no instant could be priced without (ui-jobs 743).
  const peak = (r: AaveV4UsdResult | null) =>
    r == null ? "none" : r.prov == null ? aaveV4NoFigureLine(r) : usd(r.usd);
  if (!drawn) {
    lines.push(
      `- **Peak supply:** ${peak(aaveV4PeakState(AAVE_V4_PEAK_WHAT.supply, "supply", card.peakSupply, card.peakSupplyUnpriced, card.peakSupplyWithheld))}`,
    );
    lines.push(
      `- **Peak debt:** ${peak(aaveV4PeakState(AAVE_V4_PEAK_WHAT.debt, "debt", card.peakDebt, card.peakDebtUnpriced, card.peakDebtWithheld))}`,
    );
  }
  const opened = args.events[0]?.timestamp;
  const last = args.events[args.events.length - 1]?.timestamp;
  if (opened && whole) lines.push(`- **Opened:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  if (!page) lines.push(`- **Transactions:** ${printCount(card.txCount)}`);
  else
    lines.push(
      `- **Events:** ${page.totalEvents != null ? num(page.totalEvents, 0) : `${num(page.rows.length, 0)} read; older ones are left out, and how many is not known`}`,
    );
  lines.push("");

  if (page) {
    lines.push(...sentencesMarkdown(page.told), ...notesMarkdown(page.notes, TERM_NOTES), ...pageTable(page));
    return lines.join("\n");
  }

  // ── Activity timeline ──
  lines.push(...timelineTable(args.events));

  return lines.join("\n");
}

// Reads the headline numbers straight off the card so the export and the
// on-page card / runway / explanation agree number-for-number.
function openHeadlines(args: AaveV4SpokeMarkdownArgs): string[] {
  const { card, reserves, prices } = args;
  const out: string[] = [];
  out.push("## Headlines");

  // Health factor — Aave's own liquidation trigger (liquidates at 1.0).
  const unpriced = (card.unpricedHoldings ?? [])
    .filter((h) => h.side === "debt" || h.collateralEnabled)
    .map((h) => h.symbol);
  if (card.healthFactor != null) {
    out.push(`- **Health factor:** ${hfLabelV4(card.healthFactor)} (liquidatable below 1.0)`);
  } else if (card.factorUnread && card.owes) {
    out.push("- **Health factor:** — (a collateral factor was not read)");
  } else if (card.owes && unpriced.length > 0) {
    out.push(`- **Health factor:** — (no price for ${[...new Set(unpriced)].join(", ")})`);
  }

  // Liquidation buffer — single collateral → concrete liq price; multi → the
  // uniform collateral drop to HF=1. Reuses the shared helper (the house read:
  // never a single asset's solo price for a multi-collateral basket).
  const buf = liquidationBuffer(card);
  if (buf.liquidatable) {
    out.push(`- **Liquidation:** position is below a 1.0 health factor — liquidatable now.`);
  } else if (card.factorUnread && card.owes) {
    out.push(`- **Liquidation price:** — (a collateral factor was not read)`);
  } else if (buf.sameAsset) {
    out.push(
      `- **Liquidation price:** none — collateral and debt are both ${buf.sameAsset.symbol}, so its price moves both sides alike; only interest moves the health factor`,
    );
  } else if (buf.borrowedCollateral) {
    out.push(
      `- **Liquidation price:** none for the whole position — some of the collateral is also borrowed, so its price moves both sides`,
    );
  } else if (buf.single) {
    let line = `- **Liquidation price:** ${usd(buf.single.liqPrice)} / ${buf.single.symbol} (current ${usd(buf.single.currentPrice)}`;
    if (buf.dropPct != null) line += ` — a ${num(buf.dropPct, 1)}% drop reaches liquidation`;
    line += ")";
    out.push(line);
  } else if (buf.dropPct != null) {
    out.push(
      `- **Liquidation buffer:** collateral can fall ${num(buf.dropPct, 1)}% before the health factor reaches 1.0`,
    );
  }

  // Collateral — gross deposited value is the headline; the LT-weighted figure
  // that actually backs the loan + HF is stated alongside (see the house rule on
  // "Collateral" = full deposit).
  // The card's figures: the sums of the shown products its receipts list, or
  // the assets with no on-chain price (ui-jobs 743).
  const side = (r: AaveV4UsdResult | null, fallback: number) =>
    r == null ? usd(fallback) : r.prov == null ? aaveV4NoFigureLine(r) : usd(r.usd);
  const supplySide = aaveV4SpokeSideUsd(card, "supply");
  const debtSide = aaveV4SpokeSideUsd(card, "debt");
  // A figure resting on either side's dollars is written only where both sides
  // have one (or hold nothing): not while the price read is pending, after it
  // has failed, or with an asset no on-chain price covers.
  const sidesDrawn = (supplySide == null || supplySide.prov != null) && (debtSide == null || debtSide.prov != null);
  let collLine = `- **Collateral:** ${side(supplySide, card.totalSupplyUsd)} supplied`;
  if (sidesDrawn && card.weightedCollateralUsd > 0) {
    collLine += ` (${usd(card.weightedCollateralUsd)} counts at the collateral factor`;
    collLine += card.blendedLt != null ? `, ~${factorText(card.blendedLt)} blended)` : ")";
  }
  out.push(collLine);
  if (card.supplyingSymbols.length) {
    out.push(`- **Supplying:** ${card.supplyingSymbols.join(", ")}`);
  }

  // Debt + what's borrowed.
  out.push(`- **Debt:** ${side(debtSide, card.totalDebtUsd)}`);
  if (card.borrowingSymbols.length) {
    out.push(`- **Borrowing:** ${card.borrowingSymbols.join(", ")}`);
  }
  if (card.latestBorrowRate != null) {
    out.push(
      `- **Borrow APY:** ${num(v4Apy(card.latestBorrowRate / 100) * 100, 2)}% on ${card.latestBorrowRateAt ? `the ${card.latestBorrowRateSymbol}${card.latestBorrowRateAt} debt` : "current debt"}`,
    );
  }
  if (sidesDrawn && card.borrowingPowerUsd > 0) {
    out.push(
      `- **Borrowing power remaining:** ${usd(card.borrowingPowerUsd)} more borrowable before a 1.0 health factor`,
    );
  }
  out.push("");

  out.push(...collateralLiqPrices(card, buf));

  // ── Economics ──
  const econ: string[] = [];
  const pnl = card.interestPnl;
  if (pnl && pnl.assets.length > 0 && sidesDrawn) {
    const worth = (v: number | null, gap: AaveV4InterestGap | undefined) =>
      v == null ? INTEREST_GAP[gap ?? "not-read"] : usd(v);
    econ.push(
      pnl.netUsd == null
        ? "- **Interest over its life:**"
        : `- **Net interest carry:** ${usd(Math.abs(pnl.netUsd))} ${pnl.netUsd >= 0 ? "earned" : "paid"} (earned interest − accrued interest)`,
    );
    for (const a of pnl.assets) {
      if (a.supplyInterest > 0) {
        econ.push(`  - ${a.symbol}: +${amt(a.supplyInterest)} earned (${worth(a.supplyInterestUsd, a.supplyGap)})`);
      }
      if (a.borrowInterest > 0) {
        econ.push(`  - ${a.symbol}: −${amt(a.borrowInterest)} paid (${worth(a.borrowInterestUsd, a.borrowGap)})`);
      }
    }
    if (pnl.unattributed) {
      econ.push(
        `  - Some balance was opened via a swap aggregator / transfer-in, so its interest can't be attributed from the event record.`,
      );
    }
  }
  const balLines = balanceLines(args);
  if (econ.length || balLines.length) {
    out.push("## Economics");
    out.push(...econ);
    if (balLines.length) {
      if (econ.length) out.push("");
      out.push(`**${balancesHead(card)}**`);
      out.push(...balLines);
    }
    out.push("");
  }

  return out;
}

function collateralLiqPrices(card: AaveSpokeCardInfo, buf: ReturnType<typeof liquidationBuffer>): string[] {
  const out: string[] = [];
  // Per-asset liquidation prices (collateral assets only — those that back debt).
  // Where some of the collateral is also borrowed the position has no single
  // price, so even one asset's is listed, worked out with both sides moving.
  const collateralLiq = card.assetLiqPrices.filter((a) => a.liqPrice != null && a.liqPrice > 0);
  if (collateralLiq.length > (buf.borrowedCollateral && !buf.sameAsset ? 0 : 1)) {
    out.push("### Collateral liquidation prices");
    for (const a of collateralLiq) {
      let line = `- **${a.symbol}:** ${usd(a.liqPrice!)} (current ${usd(a.currentPrice)}`;
      if (a.headroomPct != null) line += ` — ${num(a.headroomPct, 1)}% headroom`;
      line += ")";
      out.push(line);
    }
    out.push("");
  }

  if (card.factorUnread && card.owes) {
    const held = (card.supplyLegs ?? []).filter((l) => l.collateralEnabled && l.amount > 0);
    if (held.length > 1) {
      out.push("### Collateral liquidation prices");
      for (const symbol of new Set(held.map((l) => l.symbol)))
        out.push(`- **${symbol}:** — (a collateral factor was not read)`);
      out.push("");
    }
  }
  return out;
}

/** The balances' heading: today's, or the last event's at its date. */
const balancesHead = (card: AaveSpokeCardInfo): string =>
  card.balancesAsOf ? `Balances ${asOfWords(card.balancesAsOf)}` : "Current balances";

/** Per-asset balances (token + USD), for assets with a live position. */
function balanceLines({ reserves, prices }: AaveV4SpokeMarkdownArgs): string[] {
  const balLines: string[] = [];
  for (const r of reserves) {
    const s = aaveV4Held(r);
    const d = aaveV4Owed(r);
    if (s <= 0.0001 && d <= 0.0001) continue;
    const price = resolvePrice(r.symbol, prices);
    const parts: string[] = [];
    // Each the amount × the price as shown, to the cent, as the card's receipts.
    if (s > 0.0001) parts.push(`${amt(s)} supplied${price != null ? ` (${usd(shownUsd(s, price))})` : ""}`);
    if (d > 0.0001) parts.push(`${amt(d)} borrowed${price != null ? ` (${usd(shownUsd(d, price))})` : ""}`);
    balLines.push(`- **${r.symbol}:** ${parts.join(", ")}`);
  }
  return balLines;
}

/** An open position's assets under the overview: each balance, and each collateral's liquidation price. */
function assetsNow(args: AaveV4SpokeMarkdownArgs): string[] {
  const balances = balanceLines(args);
  return [
    ...(balances.length ? [`## ${balancesHead(args.card)}`, ...balances, ""] : []),
    ...collateralLiqPrices(args.card, liquidationBuffer(args.card)),
  ];
}

function closedHeadlines(card: AaveSpokeCardInfo): string[] {
  const out: string[] = [];
  out.push("## Headlines");
  if (card.endedByLiquidation) {
    out.push(
      `- This position **ended in liquidation** on the ${card.name} spoke — the final event on its record is the seizure; no supply or debt remains.`,
    );
  } else if (card.ending.liquidated) {
    const n = card.ending.liquidations;
    out.push(
      `- This position **ran its course and closed** on the ${card.name} spoke, with liquidation seizures in its record — **liquidated** ${timesInWords(n)}${card.ending.earlier ? " since it last started from nothing" : ""}, each clearing outstanding debt and taking collateral in exchange; the remaining balances left by the position's own transactions. Seizures in the record are what mark the outcome Liquidated.`,
    );
  } else {
    out.push(
      `- This position is **closed**${card.ending.earlier ? " — since it last started from nothing, the owner cleared any debt and withdrew what it supplied" : " — all debt was repaid and supplied collateral withdrawn by the owner"}.`,
    );
  }
  out.push("");
  return out;
}

/** The newest rows of the page's timeline, under its numbers. */
function pageTable(page: AaveV4ExportPage): string[] {
  const { rows, heading } = markdownTimelineSlice(
    page.rows,
    {
      totalEvents: page.totalEvents,
      firstTimestamp: null,
      folderMembers: 0,
    },
    { most: page.most },
  );
  const out = [heading, ""];
  if (rows.length === 0) return [...out, "_No transaction history available._"];
  const events = rows.filter(isAaveV4Event) as AaveV4Event[];
  if (events.some(page.movesAnother))
    out.push(`An action marked "for" an address moved that account's position. The CSV does not hold it.`, "");
  if (events.some((e) => e.context.data.swap))
    out.push("A swap's cells state what was given, then what was received.", "");
  out.push(`| # | Date | Action | Asset | Amount | Supply after | Debt after |${txHead()}`);
  out.push(`|---|------|--------|-------|--------|--------------|------------|${txRule()}`);
  for (const e of events) {
    const legs = [e.context.data, e.context.data.swap?.received.context?.data as AaveV4Context | undefined].filter(
      (d) => d != null,
    );
    const cell = (of: (d: AaveV4Context) => string) => {
      const said = legs.map(of);
      return said.every((x) => x === "—") ? "—" : said.join(" → ");
    };
    const figure = (v: string | undefined) => (v != null ? amt(toNum(v)) : "—");
    out.push(
      `| ${num(page.numberOf(e) || NaN, 0)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, page.titleOf(e))} | ` +
        `${cell((d) => d.reserveSymbol ?? d.collateralSymbol ?? "—")} | ${cell((d) => figure(d.amount))} | ` +
        `${cell((d) => figure(d.supplyAfter))} | ${cell((d) => figure(d.debtAfter))} |${txTail(e)}`,
    );
  }
  out.push("");
  return out;
}

function timelineTable(events: BaseActivityEvent[]): string[] {
  const out: string[] = [];
  out.push(`## Activity timeline (${printCount(events.length)} event${events.length === 1 ? "" : "s"}, oldest first)`);
  out.push("");
  if (events.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(`| # | Date | Action | Asset | Amount | Supply after | Debt after |${txHead()}`);
  out.push(`|---|------|--------|-------|--------|--------------|------------|${txRule()}`);
  events.forEach((e, i) => {
    if (!isAaveV4Event(e)) return;
    const d = e.context.data;
    const label = actionLabel(getEventActionKey(e), "aave-v4");
    const asset = d.reserveSymbol ?? d.collateralSymbol ?? "—";
    const amount = d.amount != null ? amt(toNum(d.amount)) : "—";
    const supplyAfter = d.supplyAfter != null ? amt(toNum(d.supplyAfter)) : "—";
    const debtAfter = d.debtAfter != null ? amt(toNum(d.debtAfter)) : "—";
    out.push(
      `| ${i + 1} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${asset} | ${amount} | ${supplyAfter} | ${debtAfter} |${txTail(e)}`,
    );
  });
  out.push("");
  return out;
}
