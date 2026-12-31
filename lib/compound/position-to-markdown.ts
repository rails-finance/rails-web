// Serialize a wallet's Compound V3 (Comet) positions + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Sibling of lib/aave-v3/position-to-markdown.ts:
// Rails has already done the drift-resistant computation (the contract's own
// account verdicts, Comet-oracle USD, the live present-value base), so the
// markdown carries those computed numbers rather than leaving an LLM to guess.
//
// Comet is single-base / multi-collateral and a wallet can hold a position in
// EACH market, so the snapshot emits one section per (market, account) — the
// same shape as the page — then the unified cross-market timeline. A PURE
// function of the data already in scope on the detail page — no fetching.

import { heldUsd, printedUsd } from "@/lib/shared/shown-usd";
import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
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
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import type { CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { num, amt, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import { formatUsdValue } from "@/lib/utils/format";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import { printCount } from "@/lib/shared/plural";

export interface CompoundPositionsMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  wallet: string;
  /** One card view per (market, account), as the page renders them. */
  views: CompoundPositionView[];
  /** The live Comet reads keyed by market slug; a market absent here simply
   *  omits its live risk lines. */
  chainByMarket: Record<string, CompoundMarketChainResponse>;
  /** Chronologically sorted (oldest → newest) event list, all markets. */
  events: BaseActivityEvent[];
  /** The sentence on the events other addresses sent, as Learn more has it. */
  senders?: string | null;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page of one market says and holds at the press of the copy. */
  page?: ExportPage;
}

/** Comet-oracle USD for one leg, as the card prints it (ui-jobs 743);
 *  null when this market didn't price it. */
function legUsd(view: CompoundPositionView, address: string, amount: number): number | null {
  const p = view.priceByAddress?.[address.toLowerCase()];
  return typeof p === "number" && p > 0 ? printedUsd(heldUsd(amount, p), amount * p) : null;
}

/** "1,234.56 USDC ($1,234.10)" — the token figure with its oracle USD when priced. */
function tokenWithUsd(view: CompoundPositionView, address: string, amount: number, symbol: string): string {
  const u = legUsd(view, address, amount);
  return `${amt(amount)} ${symbol}${u != null ? ` (${formatUsdValue(u)})` : ""}`;
}

function marketSection(view: CompoundPositionView, chain: CompoundMarketChainResponse | null): string[] {
  const lines: string[] = [];
  const eff = view.current
    ? { amount: view.current.amount, side: view.current.side, isChain: true }
    : { amount: view.base.amount, side: view.side, isChain: false };

  lines.push(`## ${view.marketLabel} market`);
  lines.push("");
  lines.push(`- **Status:** ${view.status[0].toUpperCase() + view.status.slice(1)}`);
  if (view.liquidationCount > 0) lines.push(`- **Liquidations (absorbs):** ${printCount(view.liquidationCount)}`);

  if (view.status !== "open") {
    // Unwound: the headline is what the position held at its height (chain-state
    // token amounts only — the market's oracle prices the PRESENT, not history).
    if (view.peak.lentBase > 0) {
      lines.push(`- **Peak supplied base:** ${amt(view.peak.lentBase)} ${view.base.symbol}`);
    }
    for (const c of view.peak.collateral) {
      lines.push(`- **Peak collateral:** ${c.decimalsUnread ? "not loaded" : amt(c.amount)} ${c.symbol}`);
    }
    if (view.peak.borrowedBase > 0) {
      lines.push(`- **Peak borrow balance:** ${amt(view.peak.borrowedBase)} ${view.base.symbol}`);
    }
    lines.push("");
    return lines;
  }

  // The base side: the live present value (incl. interest) when the chain
  // overlay landed, else the replayed principal.
  const baseNote = eff.isChain ? "incl. accrued interest" : "principal from the event replay, ex-interest";
  if (eff.side === "lend") {
    lines.push(
      `- **Supplied base:** ${tokenWithUsd(view, view.base.address, eff.amount, view.base.symbol)} (${baseNote})`,
    );
  } else if (eff.side === "borrow") {
    lines.push(
      `- **Borrow balance:** ${tokenWithUsd(view, view.base.address, Math.abs(eff.amount), view.base.symbol)} (${baseNote})`,
    );
  }
  if (view.collateral.length > 0) {
    lines.push(`- **Collateral (non-earning):**`);
    for (const c of view.collateral) {
      lines.push(
        c.decimalsUnread
          ? `  - not loaded ${c.symbol} (the chain didn't answer for this token's decimals, ${c.address})`
          : `  - ${tokenWithUsd(view, c.address, c.amount, c.symbol)}`,
      );
    }
  }

  // Live risk lines — the contract's own verdicts lead; the derived aggregates
  // are in the market's own quote unit (USD for cUSDCv3/cUSDTv3, ETH for
  // cWETHv3), exactly as the Comet price feeds quote them.
  if (chain && !chain.chainStale) {
    if (chain.healthFactor != null) {
      lines.push(
        `- **Liquidation point reached:** ${chain.healthFactor > 0 ? `${num(100 / chain.healthFactor, 1)}%` : "—"} (debt ÷ liquidation capacity; liquidatable past 100%; "liquidation point" is Rails's name, Compound's docs name no such level)`,
      );
      lines.push(
        `- **Contract's own verdicts:** isBorrowCollateralized ${chain.isBorrowCollateralized ? "true" : "false"}, isLiquidatable ${chain.isLiquidatable ? "true" : "false"}`,
      );
      lines.push(
        `- **Borrowing capacity:** ${num(chain.borrowCapacity, 2)} ${chain.quoteUnit} · **liquidation point:** ${num(chain.liquidationCapacity, 2)} ${chain.quoteUnit} · **borrow balance:** ${num(chain.debtValue, 2)} ${chain.quoteUnit}`,
      );
    }
    lines.push(
      `- **Market rates (at block ${chain.blockNumber}):** Supply APR ${num(chain.supplyApr * 100, 2)}%, Borrow APR ${num(chain.borrowApr * 100, 2)}%, utilization ${num(chain.utilization * 100, 1)}%`,
    );
  }
  lines.push("");
  return lines;
}

/** What the market holds and says that the overview does not. */
function besideOverview(
  view: CompoundPositionView,
  chain: CompoundMarketChainResponse | null,
  drawn: ExportPage,
): string[] {
  if (view.status !== "open") {
    const { lentBase, collateral, borrowedBase } = view.peak;
    const base = (amount: number) => (amount > 0 ? [{ symbol: view.base.symbol, amount }] : []);
    return peaksNotDrawn(drawn, [...base(lentBase), ...collateral], base(borrowedBase));
  }
  const lines: string[] = [];
  const base = view.current ?? { amount: view.base.amount, side: view.side };
  const held = [
    ...(base.side === "flat"
      ? []
      : [
          {
            ...view.base,
            label: base.side === "lend" ? "Supplied base" : "Borrow balance",
            note: view.current ? "" : " (principal from the event replay, ex-interest)",
            amount: Math.abs(base.amount),
            decimalsUnread: false,
          },
        ]),
    ...view.collateral.map((c) => ({ ...c, label: "Collateral", note: "" })),
  ];
  for (const h of held) {
    if (h.decimalsUnread)
      lines.push(
        `- **${h.label}:** not loaded ${h.symbol} (the chain didn't answer for this token's decimals, ${h.address})`,
      );
    else if (h.note || !statesAmount(drawn, h))
      lines.push(`- **${h.label}:** ${tokenWithUsd(view, h.address, h.amount, h.symbol)}${h.note}`);
  }
  if (chain && !chain.chainStale) {
    if (chain.healthFactor != null)
      lines.push(
        `- **Contract's own verdicts:** isBorrowCollateralized ${chain.isBorrowCollateralized ? "true" : "false"}, isLiquidatable ${chain.isLiquidatable ? "true" : "false"}`,
        `- **Borrowing capacity:** ${num(chain.borrowCapacity, 2)} ${chain.quoteUnit}`,
        `- **Liquidation point:** ${num(chain.liquidationCapacity, 2)} ${chain.quoteUnit}, ${chain.healthFactor > 0 ? `${num(100 / chain.healthFactor, 1)}%` : "—"} reached (debt ÷ liquidation capacity; liquidatable past 100%; "liquidation point" is Rails's name, Compound's docs name no such level)`,
      );
    const rates = [
      ["Supply APR", chain.supplyApr],
      ["Borrow APR", chain.borrowApr],
    ] as const;
    lines.push(
      `- **Market rates (at block ${chain.blockNumber}):** ${[
        ...rates
          .filter(([label]) => !drawn.overview.some((l) => new RegExp(`^- \\*\\*${label}:\\*\\* \\d`).test(l)))
          .map(([label, rate]) => `${label} ${num(rate * 100, 2)}%`),
        `utilization ${num(chain.utilization * 100, 1)}%`,
      ].join(", ")}`,
    );
  }
  return lines.length ? [`## ${view.marketLabel} market`, "", ...lines, ""] : [];
}

export function compoundPositionsToMarkdown(args: CompoundPositionsMarkdownArgs): string {
  const { wallet, views, chainByMarket, generatedAt, page } = args;
  const events = page?.rows ?? args.events;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const lines: string[] = [];

  lines.push(drawn ? `# Compound V3 (Comet) account` : `# Compound V3 (Comet) accounts`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `Balances are the replayed Comet events upgraded to the contract's live balanceOf where read, ` +
      `USD is Comet's price feeds (getPrice), and the account verdicts ` +
      `(isBorrowCollateralized / isLiquidatable) are the contract's own. ` +
      `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Wallet:** ${wallet}`);
  if (drawn) {
    const [view] = views;
    lines.push(`- **Market:** ${view.marketLabel}`);
    // The overview states the outcome, which is the last life's.
    lines.push(`- **Status:** ${view.status === "open" ? "Open" : "Closed"}`);
    if (view.liquidationCount > 1) lines.push(`- **Liquidations (absorbs):** ${printCount(view.liquidationCount)}`);
    lines.push("", ...exportPageOverview(drawn));
    lines.push(...besideOverview(view, chainByMarket[view.market] ?? null, drawn));
  } else {
    lines.push(
      `- **Markets held:** ${views.length} (a wallet holds one single-base / multi-collateral account per Comet market)`,
    );
    lines.push("");
    for (const view of views) {
      lines.push(...marketSection(view, chainByMarket[view.market] ?? null));
    }
  }

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Transactions:** ${printCount(views.reduce((n, v) => n + v.txCount, 0))}`);
  if (args.senders) lines.push(`- ${args.senders}`);
  lines.push("");

  lines.push(...exportPageEvents(page), ...timelineTable(events, args.history, page));
  return lines.join("\n");
}

function timelineTable(
  events: BaseActivityEvent[],
  history: MarkdownHistoryScope | undefined,
  page: ExportPage | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(
    events,
    history,
    page ? { most: page.most } : { suffix: ", all markets" },
  );
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(
    `| # | Date | Action | Market | Asset | Amount | Base after | Interest since previous | Collateral after |${txHead()}`,
  );
  out.push(
    `|---|------|--------|--------|-------|--------|------------|-------------------------|------------------|${txRule()}`,
  );
  rows.forEach((e, i) => {
    if (!isCompoundEvent(e)) return;
    const d = e.context.data;
    // Comet's own verbs, prettified: absorb_debt → "Absorb debt" (a liquidation).
    const label = (d.eventType[0].toUpperCase() + d.eventType.slice(1)).replace(/_/g, " ");
    // A figure in a collateral token whose decimals did not load reads "not loaded".
    const unread = !d.isBase && !!unreadToken(e, d.assetSymbol);
    const amount = unread ? NOT_LOADED_CELL : amt(Math.abs(parseFloat(d.assetsDelta)));
    const baseAfter = d.baseAfter != null ? amt(parseFloat(d.baseAfter)) : "—";
    const interest = d.baseInterest != null ? amt(parseFloat(d.baseInterest)) : "—";
    const collAfter = d.collateralAfter != null ? (unread ? NOT_LOADED_CELL : amt(parseFloat(d.collateralAfter))) : "—";
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${d.marketLabel} | ${d.assetSymbol} | ${amount} | ${baseAfter} | ${interest} | ${collAfter} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Base after is the SIGNED base balance (> 0 lending, < 0 borrowing). On Ethereum it is the balance on chain at the row's block, interest included, and interest since previous is what the base accrued since the account's previous row (> 0 earned, < 0 charged); on Base it is the running sum of the logged amounts. Collateral after is the touched asset's balance._",
  );
  out.push("");
  return out;
}
