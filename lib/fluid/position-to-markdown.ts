// Serialize a Fluid position + activity timeline into a plain-Markdown
// snapshot, suitable for pasting into an LLM ("here's my position — am I at
// risk?"). Sibling of lib/moonwell/position-to-markdown.ts: Rails has already
// done the drift-resistant computation (the VaultResolver's settled read —
// the vault's own fetchLatestPosition settlement math with liquidation sweeps
// and accrued interest applied — the vault's risk lines, its oracle's
// debt-per-col price), so the markdown carries those computed numbers rather
// than leaving an LLM to guess. Fluid has no USD feed: every valuation is
// stated in the vault's own debt-token unit, and the preamble says so. A PURE
// function of the data already in scope on the detail page — no fetching.

import { fluidHeldNow, fluidUnscaled } from "@/lib/fluid/asset-catalog";
import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
import { priceFallText } from "@/lib/shared/price-fall";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isFluidEvent } from "@/lib/shared/types/event-shape";
import { settledImpact } from "@/lib/fluid/liquidation-impact";
import { fluidLegName, fluidPairText, type FluidPositionView } from "@/components/protocol/fluid/fluid-position-card";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { num, amt, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  peaksNotDrawn,
  statesAmount,
  type ExportPage,
} from "@/lib/shared/export-page";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  markdownTotalEvents,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import { printCount } from "@/lib/shared/plural";

export interface FluidPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  view: FluidPositionView;
  /** The live resolver read; null (or stale/not-found) omits the live lines. */
  chain: FluidPositionChainResponse | null;
  /** Chronologically sorted (oldest → newest) fluid event list. */
  events: BaseActivityEvent[];
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
}

/** An amount of the index's row. */
const stored = (v: string): string => (fluidUnscaled(v) ? NOT_LOADED_CELL : amt(Number(v)));
const pct = (f: number, d = 1) => `${num(f * 100, d)}%`;

/** Where the balances come from while the vault's live read is out. */
const indexBasis = (view: FluidPositionView): string =>
  view.settled
    ? "the worker's settled overlay at the stamped block"
    : view.unread
      ? "not read since the last transaction"
      : "the Σ replay (interest-blind between events)";

/** What the vault's positions hold and owe together; a total that was not read says so. */
function vaultTotals(live: FluidPositionChainResponse, colSym: string, debtSym: string, where: string): string {
  const totals = [
    { v: live.vaultTotalSupply, what: `${colSym} supplied` },
    { v: live.vaultTotalBorrow, what: `${debtSym} borrowed` },
  ];
  const read = totals.flatMap(({ v, what }) => (v == null ? [] : [`${amt(v)} ${what}`]));
  return [
    ...(read.length > 0 ? [`${read.join(" and ")} ${where}`] : []),
    ...totals.flatMap(({ v, what }) => (v == null ? [`the ${what} was not read`] : [])),
  ].join("; ");
}

/** What the vault and the index state of the position and its page's overview does not. */
function besideOverview(
  page: ExportPage,
  view: FluidPositionView,
  live: FluidPositionChainResponse | null,
  colSym: string,
  debtSym: string,
): string[] {
  if (view.status !== "open") {
    // The index's peaks leave out interest: one adds to the overview's only where it is the larger.
    const peak = (label: string, symbol: string, v: string) => {
      const said = page.overview.map((l) => l.match(/^- \*\*([^:]+):\*\* ([\d,.]+) /)).find((m) => m?.[1] === label);
      const unread = fluidUnscaled(v);
      const amount = unread ? 0 : Number(v);
      return unread || amount > Number(said?.[2].replace(/,/g, "") ?? 0) * (1 + 1e-6)
        ? [{ symbol, amount, decimalsUnread: unread }]
        : [];
    };
    return peaksNotDrawn(
      page,
      peak("Peak collateral", colSym, view.peakCol),
      peak("Peak debt", debtSym, view.peakDebt),
    );
  }
  const states = (symbol: string, amount: number) => statesAmount(page, { symbol, amount });
  const says = (re: RegExp) => page.overview.some((line) => re.test(line));
  const out: string[] = [];
  if (!live) {
    out.push(`- The vault's live read didn't land. The balances are ${indexBasis(view)}.`);
    const held = (label: string, symbol: string, side: "supply" | "borrow") => {
      const v = fluidHeldNow(view, side);
      if (!view.unread && !fluidUnscaled(v) && Number(v) > 0 && !states(symbol, Number(v)))
        out.push(`- **${label}:** ${stored(v)} ${symbol}`);
    };
    held("Collateral", colSym, "supply");
    held("Debt", debtSym, "borrow");
    return ["## Balances", "", ...out, ""];
  }
  if (live.supply > 0 && !states(colSym, live.supply)) out.push(`- **Collateral:** ${amt(live.supply)} ${colSym}`);
  if (live.borrow > 0 && !states(debtSym, live.borrow)) out.push(`- **Debt:** ${amt(live.borrow)} ${debtSym}`);
  if (live.oraclePriceLiquidateDebtPerCol != null)
    out.push(
      `- **Oracle price:** 1 ${colSym} = ${amt(live.oraclePriceLiquidateDebtPerCol)} ${debtSym}, the price the vault's oracle gives liquidations`,
    );
  if (live.colValueInDebt != null) out.push(`- **Collateral's value at it:** ${amt(live.colValueInDebt)} ${debtSym}`);
  if (live.borrow > 0 && live.ratio != null && !says(/^- \*\*Debt to collateral ratio:\*\* \d.*Past \d/))
    out.push(
      `- **The vault's limits:** borrowing stops at ${pct(live.collateralFactor)}, liquidation starts at ${pct(live.liquidationThreshold)} and can take all of the position past ${pct(live.liquidationMaxLimit)}; liquidation penalty ${pct(live.liquidationPenalty)}`,
    );
  const rate = (what: string, v: number | null | undefined, stated: RegExp) =>
    v == null || v === 0 || says(stated) ? [] : [`${what} ${num(v, 2)}%`];
  const rates = [
    ...(live.borrow > 0 ? rate("borrow", live.borrowRatePct, /^- \*\*Borrow rate:\*\* \d/) : []),
    ...rate("supply", live.supplyRatePct, /supply rate, \d/),
  ];
  if (rates.length > 0) out.push(`- **Vault rates (annual, floating):** ${rates.join(" · ")}`);
  if (live.vaultTotalPositions != null)
    out.push(
      `- **Vault:** ${live.vaultTotalPositions.toLocaleString("en-US")} position${live.vaultTotalPositions === 1 ? "" : "s"} opened in it, open or closed; ${vaultTotals(live, colSym, debtSym, "across them")}`,
    );
  return out.length ? [`## Balances and vault (at block ${live.blockNumber})`, "", ...out, ""] : [];
}

export function fluidPositionToMarkdown(args: FluidPositionMarkdownArgs): string {
  const { view, chain, generatedAt, page } = args;
  const events = page?.rows ?? args.events;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const live = chain && chain.found && !chain.chainStale ? chain : null;
  // Leg names through the same resolution the on-page card uses (index symbol
  // → chain symbol → pool pair → bare shares) — a smart leg exports as what
  // its shares are shares OF, not the blank "DEX shares".
  const colSym = fluidLegName(view, "supply", chain);
  const debtSym = fluidLegName(view, "borrow", chain);
  const lines: string[] = [];

  lines.push(`# Fluid position #${view.nftId} (${fluidPairText(view, chain)})`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `Balances are the VaultResolver's live SETTLED read where taken (the vault's own fetchLatestPosition ` +
      `settlement math — every liquidation sweep and interest accrued to the block applied). Each timeline row's ` +
      `balance is the same settled figure read at that row's block. Fluid liquidates price-band ticks whose events name NO position — the attribution rows are ` +
      `settled boundary reads, exact including partial liquidations. The vault's oracle ` +
      `prices the collateral in the debt token, so every valuation and risk figure below is in the vault's own ` +
      `two-token space. Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Position:** NFT #${view.nftId} — a factory-minted ERC721; transferring it moves the whole position`);
  lines.push(`- **Vault:** ${view.vault} (${fluidPairText(view, chain)}, ${view.vaultKindLabel})`);
  if (view.owner) lines.push(`- **Owner:** ${view.owner}`);
  lines.push(
    `- **Status:** ${view.status[0].toUpperCase() + view.status.slice(1)}${!drawn && view.wasLiquidated ? " · has been liquidated" : ""}`,
  );
  lines.push("");

  if (drawn) {
    lines.push(...exportPageOverview(drawn), ...besideOverview(drawn, view, live, colSym, debtSym));
  } else if (view.status !== "open" && !live) {
    lines.push(`- **Peak collateral:** ${stored(view.peakCol)} ${colSym}`);
    lines.push(`- **Peak debt:** ${stored(view.peakDebt)} ${debtSym}`);
    lines.push("");
  } else if (live) {
    lines.push(`## Position (settled live at block ${live.blockNumber})`);
    lines.push("");
    if (live.isEmpty) {
      lines.push(
        `- Both legs settle to **zero** — the position is ${live.isLiquidated ? "empty after liquidation (its tick fully swept)" : "closed on the vault's own books"}.`,
      );
    } else {
      const colVal =
        live.colValueInDebt != null ? ` (worth ${amt(live.colValueInDebt)} ${debtSym} at the vault's own oracle)` : "";
      lines.push(`- **Collateral:** ${amt(live.supply)} ${colSym}${colVal}`);
      if (live.borrow > 0) lines.push(`- **Debt:** ${amt(live.borrow)} ${debtSym}`);
      else lines.push(`- **Debt:** none — collateral-only; no ratio, no liquidation surface`);
      if (live.isLiquidated)
        lines.push(
          `- The resolver reports the position's tick **swept by a liquidation** — the settled figures already carry the sweep.`,
        );
    }
    lines.push("");
    if (live.borrow > 0 && live.ratio != null) {
      lines.push(`## Live risk (at block ${live.blockNumber})`);
      lines.push("");
      if (live.oraclePriceLiquidateDebtPerCol != null)
        lines.push(
          `- **Oracle price:** 1 ${colSym} = ${amt(live.oraclePriceLiquidateDebtPerCol)} ${debtSym} — the vault's own oracle (liquidate leg), the exact price space the engine judges in`,
        );
      lines.push(
        `- **Debt to collateral ratio:** ${pct(live.ratio)} (debt ÷ collateral at that price) vs the vault's lines: collateral factor ${pct(live.collateralFactor, 0)} (borrowing stops), liquidation threshold ${pct(live.liquidationThreshold, 0)}, liquidation max limit ${pct(live.liquidationMaxLimit, 0)} (100% of the position gets liquidated); liquidation penalty ${pct(live.liquidationPenalty)}`,
      );
      if (live.liqPriceDebtPerCol != null) {
        const drop =
          live.oraclePriceLiquidateDebtPerCol != null && live.oraclePriceLiquidateDebtPerCol > live.liqPriceDebtPerCol
            ? ` — ${priceFallText(live.oraclePriceLiquidateDebtPerCol, live.liqPriceDebtPerCol)} below the current oracle price`
            : "";
        lines.push(
          `- **Liquidation price:** ${amt(live.liqPriceDebtPerCol)} ${debtSym} per ${colSym} (borrow ÷ (supply × threshold))${drop}. A Fluid liquidation takes only what brings a position back to its liquidation threshold`,
        );
      }
      const rates: string[] = [];
      if (live.borrowRatePct != null) rates.push(`borrow ${num(live.borrowRatePct, 2)}%`);
      if (live.supplyRatePct != null && live.supplyRatePct !== 0) rates.push(`supply ${num(live.supplyRatePct, 2)}%`);
      if (rates.length > 0) lines.push(`- **Vault rates (annual, floating):** ${rates.join(" · ")}`);
      if (live.vaultTotalPositions != null)
        lines.push(
          `- **Vault context:** one of ${printCount(live.vaultTotalPositions)} positions opened in the vault, open or closed (${vaultTotals(live, colSym, debtSym, "vault-wide")})`,
        );
      if (live.isSmartCol || live.isSmartDebt)
        lines.push(
          `- **Smart legs:** ${live.isSmartCol ? "collateral" : ""}${live.isSmartCol && live.isSmartDebt ? " and " : ""}${live.isSmartDebt ? "debt" : ""} in DEX shares — amounts are shares (share→token conversion is the DexResolver's job, not asserted here)`,
        );
      lines.push("");
    }
  } else {
    // Index-only fallback: the worker overlay / Σ figures, basis stated.
    const basis = indexBasis(view);
    const now = (side: "supply" | "borrow") => (view.unread ? "not read" : stored(fluidHeldNow(view, side)));
    lines.push(`## Position (${basis} — the live read didn't land)`);
    lines.push("");
    lines.push(`- **Collateral:** ${now("supply")} ${colSym}`);
    lines.push(`- **Debt:** ${now("borrow")} ${debtSym}`);
    lines.push("");
  }

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  // Omitted, not zeroed, when the window could not read the position's length.
  const eventTotal = markdownTotalEvents(events, args.history);
  if (eventTotal != null) {
    lines.push(
      `- **Events:** ${eventTotal.toLocaleString("en-US")}${view.liquidationCount > 0 ? ` (${printCount(view.liquidationCount)} liquidation${view.liquidationCount === 1 ? "" : "s"} attributed)` : ""}`,
    );
  }
  lines.push("");

  lines.push(...exportPageEvents(page), ...timelineTable(events, colSym, debtSym, args.history, page));
  // Of the events the table lists.
  lines.push(...forensicsSection(page ? events.slice(-page.most) : events, colSym, debtSym));
  return lines.join("\n");
}

/** The valued liquidations — each sweep's legs at the vault's OWN oracle read
 *  at the block it fired in, against the vault's own penalty at that same
 *  block. Debt-token denominated throughout: Fluid runs no USD feed, so a
 *  dollar figure here would be an assumption the protocol never makes.
 *  Omitted entirely when nothing is priced (smart vaults, or blocks the price
 *  walk hasn't reached) — the timeline above still states the amounts. */
function forensicsSection(events: BaseActivityEvent[], colSym: string, debtSym: string): string[] {
  const rows: string[] = [];
  let anyPenalty = false;
  events.forEach((e) => {
    if (!isFluidEvent(e)) return;
    const d = e.context.data;
    if (d.eventType !== "liquidated" && d.eventType !== "absorbed") return;
    const price = d.oraclePriceAtBlock;
    if (!price) return;
    const seized = settledImpact(d.liqSupplyBefore, d.liqSupplyAfter)?.value ?? NaN;
    const cleared = settledImpact(d.liqBorrowBefore, d.liqBorrowAfter)?.value ?? NaN;
    if (!(seized > 0) || !(cleared > 0)) return;
    const seizedValue = seized * price.debtPerCol;
    const premium = (seizedValue / cleared - 1) * 100;
    const penaltyPct = d.eventType === "absorbed" ? undefined : price.liquidationPenaltyPct;
    if (penaltyPct != null) anyPenalty = true;
    rows.push(
      `| ${e.blockNumber} | ${amt(seized)} ${colSym} | ${amt(seizedValue)} | ${amt(cleared)} | ` +
        `${premium >= 0 ? "+" : "−"}${num(Math.abs(premium), 3)}% | ${penaltyPct != null ? `${num(penaltyPct, 2)}%` : "— (absorb)"} | ` +
        `${amt(price.debtPerCol)} |`,
    );
  });
  if (rows.length === 0) return [];
  const out: string[] = [];
  out.push(`## Liquidation forensics (${printCount(rows.length)} valued, in ${debtSym})`);
  out.push("");
  out.push(
    `| Block | Seized | Seized value (${debtSym}) | Cleared (${debtSym}) | Realized premium | Vault penalty | ${colSym} price (${debtSym}) |`,
  );
  out.push("|-------|--------|------------------|--------------|------------------|---------------|--------------|");
  out.push(...rows);
  out.push("");
  out.push(
    `_Every figure is a chain read pinned to the liquidation's own block. The legs are the vault's settlement math ` +
      `(fetchLatestPosition at B−1 minus the same read at B); the price is the vault's OWN oracle at B — not the ` +
      `VaultResolver's configs.oraclePriceLiquidate, which is the same number at head but has no bytecode to answer ` +
      `at these blocks. Values are stated in ${debtSym}, the unit the vault's oracle prices collateral in._`,
  );
  if (anyPenalty) {
    out.push("");
    out.push(
      `_The realized premium is derived from the two legs alone and never from the vault penalty beside it, so the ` +
        `two are an independent check. Across Fluid's liquidation history a real-sized sweep meets or exceeds its ` +
        `vault's penalty almost always, and matches it in most; a figure above the penalty is the sweep clearing ` +
        `the tick on better terms. On a seizure small enough that the ` +
        `tick-settled legs quantize, the ratio is dominated by that rounding and can land either side._`,
    );
  }
  out.push("");
  return out;
}

function timelineTable(
  events: BaseActivityEvent[],
  colSym: string,
  debtSym: string,
  history: MarkdownHistoryScope | undefined,
  page: ExportPage | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, { most: page?.most });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(
    `| # | Date | Action | ${colSym} Δ | ${debtSym} Δ | ${colSym} after | ${debtSym} after | ${colSym} interest since previous | ${debtSym} interest since previous |${txHead()}`,
  );
  out.push(`|---|------|--------|-------------|--------------|------|------|------|------|${txRule()}`);
  const bal = (v: string | undefined) => (v == null ? "—" : amt(Number(v) || 0));
  const sign = (v: string | undefined) => {
    const n = Number(v ?? 0) || 0;
    return n === 0 ? "—" : `${n > 0 ? "+" : "−"}${amt(Math.abs(n))}`;
  };
  rows.forEach((e, i) => {
    if (!isFluidEvent(e)) return;
    const d = e.context.data;
    let action: string;
    let colD: string;
    let debtD: string;
    if (d.eventType === "liquidated" || d.eventType === "absorbed") {
      const took = (before: string | undefined, after: string | undefined, verb: string) => {
        const moved = settledImpact(before, after);
        return moved == null ? "not read" : moved.value > 0 ? `−${amt(moved.value)} ${verb}` : "—";
      };
      action = d.eventType === "absorbed" ? "Absorbed (bad-debt sweep)" : "Liquidated (settled attribution)";
      colD = took(d.liqSupplyBefore, d.liqSupplyAfter, "seized");
      debtD = took(d.liqBorrowBefore, d.liqBorrowAfter, "cleared");
    } else {
      action = d.eventType === "mint" ? "Mint (position NFT)" : d.eventType === "transfer" ? "NFT transfer" : "Operate";
      colD = sign(d.colDelta);
      debtD = sign(d.debtDelta);
    }
    const bears = d.eventType !== "mint" && d.eventType !== "transfer";
    const colAfter = bears ? bal(d.colAfter) : "—";
    const debtAfter = bears ? bal(d.debtAfter) : "—";
    const colRead = !unreadToken(e, d.supplySymbol);
    const debtRead = !unreadToken(e, d.borrowSymbol);
    const cell = (read: boolean, v: string) => (read || v === "—" || v === "0" ? v : NOT_LOADED_CELL);
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, action)} | ${cell(colRead, colD)} | ${cell(debtRead, debtD)} | ${cell(colRead, colAfter)} | ${cell(debtRead, debtAfter)} | ` +
        `${cell(colRead, sign(d.colInterestSincePrevious))} | ${cell(debtRead, sign(d.debtInterestSincePrevious))} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Operate deltas are the LogOperate events' own signed amounts. Liquidation rows are per-position attributions: Fluid's LogLiquidate sweeps price-band ticks and names no position, so each row is the vault's own settlement math read at the boundary blocks (before − after; exact, partial liquidations included). Each row's after is the vault's settled balance at its block, read from VaultPositionsResolver there, interest included; the interest columns are that row's balance just before it less the previous row's after._",
  );
  out.push("");
  return out;
}
