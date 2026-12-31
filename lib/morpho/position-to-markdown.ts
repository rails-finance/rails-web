// Serialize a Morpho Blue position + activity timeline into a plain-Markdown
// snapshot, suitable for pasting into an LLM ("here's my position — am I at
// risk?"). Sibling of lib/aave-v3/position-to-markdown.ts: Rails has already
// done the drift-resistant computation (the _isHealthy replica, the live
// toAssetsUp debt, the market's own oracle read), so the markdown carries
// those computed numbers rather than leaving an LLM to guess them.
//
// EVERYTHING IS IN LOAN-TOKEN UNITS — NO USD. A Morpho oracle quotes the
// collateral asset in loan-asset terms (1e36-scaled), never USD; asserting a
// dollar figure would need an off-market feed, which this explorer's charter
// deliberately excludes. A PURE function of the data already in scope on the
// detail page — no fetching.

import { asOfWords } from "@/lib/shared/as-of";
import { lifBonusText, lifText, morphoApy } from "@/lib/morpho/terms";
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
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import type { MorphoPositionView } from "@/components/protocol/morpho/morpho-position-card";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { num, amt, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import { withHeldDebt } from "@/lib/morpho/held-debt";
import { oracleAge } from "@/lib/morpho/oracle-age";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
  markdownPreviousOf,
} from "@/lib/shared/markdown-history";
import { healthFactorText } from "@/lib/shared/health-factor-text";
import { printCount } from "@/lib/shared/plural";

export interface MorphoPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  /** The card view the page renders — the live-upgraded one when the chain
   *  lane agreed with the index on borrow shares. */
  view: MorphoPositionView;
  /** The same view with its peaks over the whole history, where the page's are the last life's. */
  whole?: MorphoPositionView | null;
  /** The live chain lane (slots at head, oracle, IRM); null while it streams
   *  in or when the read failed. */
  chain: MorphoChainPositionResponse | null;
  /** The borrowing ended and the live read finds a supply: the position is
   *  open. */
  suppliesOnly?: boolean;
  /** Chronologically sorted (oldest → newest) event list. */
  events: BaseActivityEvent[];
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy; Base's and Arbitrum's pages give none. */
  page?: ExportPage;
}

/** A figure in each token; a token whose decimals did not load has no known
 *  scale, so its figures name the token and its address and state no amount. */
function figuresOf(view: MorphoPositionView, chain: MorphoChainPositionResponse | null) {
  const loan = view.loanSymbol;
  const coll = view.collateralSymbol ?? chain?.collateralSymbol ?? "collateral";
  const notLoaded = (symbol: string, address: string | undefined) =>
    `not loaded ${symbol} (the chain didn't answer for this token's decimals${address ? `, ${address}` : ""})`;
  const collFigure = (value: number) =>
    view.collateralDecimalsUnread ? notLoaded(coll, view.collateralToken) : `${amt(value)} ${coll}`;
  const loanFigure = (value: number) =>
    view.loanDecimalsUnread ? notLoaded(loan, view.loanToken) : `${amt(value)} ${loan}`;
  const scaled = !view.loanDecimalsUnread && !view.collateralDecimalsUnread;
  return { loan, coll, notLoaded, collFigure, loanFigure, scaled };
}

function oracleLine(chain: MorphoChainPositionResponse, coll: string, loan: string): string {
  const age = oracleAge(chain);
  const feeds = chain.oracleFeeds?.map((f) => f.description ?? f.address).join(", ");
  return (
    `- **Oracle price:** 1 ${coll} = ${amt(chain.oraclePrice)} ${loan} (the market's own oracle)` +
    (age
      ? ` — ${age.feedCount > 1 ? `oldest of ${age.feedCount} feeds (${feeds})` : `feed ${feeds}`} published ` +
        `${age.published}, ${age.age} before block ${chain.blockNumber}`
      : "")
  );
}

const lifLine = (chain: MorphoChainPositionResponse): string =>
  `- **Liquidation Incentive Factor:** ${lifText(chain.lif)} (${lifBonusText(chain.lif)} to a liquidator in collateral over the debt it repays, past the LLTV)`;

/** Beside a debt that is what was borrowed less what was repaid: when from. */
const notRead = (view: MorphoPositionView): string =>
  view.lastTs == null ? "interest left out" : `${asOfWords({ at: view.lastTs })}, interest left out`;

/** The position as the card states it, where the page draws no overview. */
function headlines(
  view: MorphoPositionView,
  chain: MorphoChainPositionResponse | null,
  supplied: MorphoChainPositionResponse | null,
): string[] {
  const lines: string[] = [];
  const { loan, coll, notLoaded, collFigure, loanFigure, scaled } = figuresOf(view, chain);
  lines.push("## Headlines");
  if (supplied)
    lines.push(
      `- **Supplied:** ${amt(supplied.currentSupply)} ${loan} at a Supply APY of ` +
        `${num(morphoApy(supplied.supplyApr) * 100, 2)}% (at block ${supplied.blockNumber})`,
    );
  if (supplied || view.status !== "open") {
    // Unwound: the headline is what the position held at its height.
    if (view.peakCollateral > 0) lines.push(`- **Peak collateral:** ${collFigure(view.peakCollateral)}`);
    if (view.peakDebtOwed) lines.push(`- **Peak debt, interest included:** ${loanFigure(view.peakDebtOwed)}`);
    else if (view.peakBorrowed > 0) lines.push(`- **Peak borrowed principal:** ${loanFigure(view.peakBorrowed)}`);
  } else {
    const collValue =
      scaled && chain && !chain.chainStale && chain.oraclePrice > 0 ? view.collateral * chain.oraclePrice : null;
    lines.push(
      `- **Collateral:** ${collFigure(view.collateral)}` +
        (collValue != null ? ` (= ${amt(collValue)} ${loan} at the market's own oracle)` : ""),
    );
    if (view.loanDecimalsUnread && (view.currentDebt || view.borrowed > 0)) {
      lines.push(`- **Debt:** ${notLoaded(loan, view.loanToken)}`);
    } else if (view.currentDebt) {
      lines.push(
        `- **Debt:** ${amt(view.currentDebt.amount)} ${loan} incl. accrued interest ` +
          `(borrowed principal ${amt(view.borrowed)} ${loan}, accrued ${amt(view.currentDebt.accruedAmount)} ${loan})` +
          (view.currentDebt.index?.stale
            ? `; interest to ${fmtUtc(Date.parse(view.currentDebt.index.readAt) / 1000)}, block ${num(view.currentDebt.index.block)}`
            : ""),
      );
    } else if (view.borrowed > 0) {
      lines.push(`- **Borrowed principal:** ${amt(view.borrowed)} ${loan} (${notRead(view)})`);
    } else {
      lines.push(`- **Debt:** none (collateral-only position)`);
    }
    if (chain && !chain.chainStale) {
      if (chain.ltv != null) {
        lines.push(`- **Loan-to-value:** ${num(chain.ltv * 100, 1)}% of the ${num(chain.lltv * 100, 1)}% LLTV`);
      }
      if (chain.healthFactor != null) {
        lines.push(
          `- **Health factor:** ${healthFactorText(chain.healthFactor)} (collateral value × LLTV ÷ debt; liquidatable below 1.0)` +
            (chain.healthy != null ? ` — _isHealthy replica says ${chain.healthy ? "healthy" : "not healthy"}` : ""),
        );
      }
      if (chain.oraclePrice > 0 && scaled) {
        lines.push(oracleLine(chain, coll, loan));
      }
      lines.push(
        `- **Market rates (at block ${chain.blockNumber}):** Borrow APY ${num(morphoApy(chain.borrowApr) * 100, 2)}%, ` +
          `Supply APY ${num(morphoApy(chain.supplyApr) * 100, 2)}%, utilization ${num(chain.utilization * 100, 1)}%, ` +
          `fee ${num(chain.fee * 100, 0)}%`,
      );
      if (chain.lif > 1) {
        lines.push(lifLine(chain));
      }
    }
  }
  lines.push("");
  return lines;
}

/** The position's largest balances over its whole history that the overview does not state. */
function peaks(view: MorphoPositionView, page: ExportPage): string[] {
  const { loan, coll, loanFigure } = figuresOf(view, null);
  const peak = (symbol: string, amount: number, decimalsUnread?: boolean) =>
    amount > 0 ? [{ symbol, amount, decimalsUnread }] : [];
  const owed = view.peakDebtOwed ?? 0;
  const lines = peaksNotDrawn(
    page,
    peak(coll, view.peakCollateral, view.collateralDecimalsUnread),
    peak(loan, owed, view.loanDecimalsUnread),
  );
  // Without every event in hand the peak is the principal's.
  const principal = peak(loan, owed > 0 ? 0 : view.peakBorrowed, view.loanDecimalsUnread);
  if (!principal.some((p) => p.decimalsUnread || !statesAmount(page, p))) return lines;
  const above = lines.length ? lines.slice(0, -1) : ["## Largest balances over the whole history", ""];
  return [...above, `- **Peak borrowed principal:** ${loanFigure(view.peakBorrowed)}`, ""];
}

/** An open position's figures that the overview does not state. */
function besideOverview(
  view: MorphoPositionView,
  chain: MorphoChainPositionResponse | null,
  page: ExportPage,
): string[] {
  const { loan, coll, collFigure, notLoaded, scaled } = figuresOf(view, chain);
  const lines: string[] = [];
  const states = (symbol: string, amount: number) => statesAmount(page, { symbol, amount });
  if (view.collateralDecimalsUnread || (view.collateral > 0 && !states(coll, view.collateral)))
    lines.push(`- **Collateral:** ${collFigure(view.collateral)}`);
  const debt = view.currentDebt;
  if (view.loanDecimalsUnread && (debt || view.borrowed > 0))
    lines.push(`- **Debt:** ${notLoaded(loan, view.loanToken)}`);
  else if (debt) {
    if (!states(loan, debt.amount)) lines.push(`- **Debt:** ${amt(debt.amount)} ${loan} incl. accrued interest`);
    lines.push(
      `- **Debt, by part:** borrowed principal ${amt(view.borrowed)} ${loan}, accrued ${amt(debt.accruedAmount)} ${loan}` +
        (debt.index?.stale
          ? `; interest to ${fmtUtc(Date.parse(debt.index.readAt) / 1000)}, block ${num(debt.index.block)}`
          : ""),
    );
  } else if (view.borrowed > 0)
    lines.push(`- **Borrowed principal:** ${amt(view.borrowed)} ${loan} (${notRead(view)})`);
  if (chain && !chain.chainStale) {
    if (chain.healthy != null)
      lines.push(
        `- **_isHealthy replica:** ${chain.healthy ? "healthy" : "not healthy"} at block ${chain.blockNumber}`,
      );
    if (chain.oraclePrice > 0 && scaled) lines.push(oracleLine(chain, coll, loan));
    const drawnRate = (label: string) =>
      page.overview.some((l) => new RegExp(`^- \\*\\*${label}:\\*\\* \\d|at a ${label} of \\d`).test(l));
    const rates = [
      ["Borrow APY", chain.borrowApr],
      ["Supply APY", chain.supplyApr],
    ] as const;
    lines.push(
      `- **Market rates (at block ${chain.blockNumber}):** ${[
        ...rates
          .filter(([label]) => !drawnRate(label))
          .map(([label, apr]) => `${label} ${num(morphoApy(apr) * 100, 2)}%`),
        `utilization ${num(chain.utilization * 100, 1)}%`,
        `fee ${num(chain.fee * 100, 0)}%`,
      ].join(", ")}`,
    );
    if (
      chain.lif > 1 &&
      ![...page.overview, ...page.more].some((l) => l.includes(`Liquidation Incentive Factor is ${lifText(chain.lif)}`))
    )
      lines.push(lifLine(chain));
  }
  return lines.length ? ["## Balances and market", "", ...lines, ""] : [];
}

export function morphoPositionToMarkdown(args: MorphoPositionMarkdownArgs): string {
  const { view, chain, generatedAt, page } = args;
  const events = page?.rows ?? args.events;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const lines: string[] = [];
  const { loan, loanFigure } = figuresOf(view, chain);

  lines.push(`# Morpho Blue position — ${view.marketLabel}`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `All values are in the market's loan asset (${loan}), because a Morpho oracle ` +
      `quotes collateral in loan-asset terms; no dollar figure is stated. ` +
      `Balances are the position's contract slots; the health arithmetic replicates Morpho's ` +
      `internal _isHealthy (the contract exposes no public verdict getter). ` +
      `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  const supplied = args.suppliesOnly ? chain : null;
  // A drawn overview states the outcome, which is the last life's.
  const said = drawn && view.status !== "open" ? "closed" : view.status;
  const status = said[0].toUpperCase() + said.slice(1);
  lines.push(`- **Status:** ${supplied ? "Open" : status}`);
  // An index a few blocks behind can still file the borrowing open.
  if (supplied) lines.push(`- **Borrowing:** ${view.status === "open" ? "Ended" : status}`);
  lines.push(`- **Market:** ${view.marketLabel} (id ${view.marketId})`);
  lines.push(`- **Borrower:** ${view.owner}`);
  lines.push(`- **LLTV (Liquidation Loan-To-Value):** ${num(view.lltv * 100, 1)}%`);
  if (view.everLiquidated) lines.push(`- **Liquidated at least once over its life.**`);
  if (
    view.badDebt > 0 &&
    (!drawn || view.loanDecimalsUnread || !statesAmount(drawn, { symbol: loan, amount: view.badDebt }))
  )
    lines.push(
      `- **Bad debt realized:** ${view.loanDecimalsUnread ? loanFigure(view.badDebt) : `${num(view.badDebt)} ${loan}`} — the share of the cleared debt the seized collateral could not cover, socialized to this market's lenders.`,
    );
  lines.push("");

  if (drawn) {
    lines.push(...exportPageOverview(drawn));
    lines.push(
      ...(supplied || view.status !== "open" ? peaks(args.whole ?? view, drawn) : besideOverview(view, chain, drawn)),
    );
  } else lines.push(...headlines(view, chain, supplied));

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Events:** ${printCount(view.eventCount)}`);
  lines.push(`- **Transactions (own, excludes liquidations):** ${printCount(view.txCount)}`);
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
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, { most: page?.most });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  // The Ethereum rows carry the chain debt (shares at the market's totals);
  // the swept Base lane carries principal until its lane does the same.
  const previousOf = markdownPreviousOf(events, history);
  const chainDebt = rows.some((e) => isMorphoEvent(e) && e.context.data.debtAfter != null);
  out.push(
    chainDebt
      ? `| # | Date | Action | Token | Amount | Collateral after | Debt after | Interest since previous |${txHead()}`
      : `| # | Date | Action | Token | Amount | Collateral after | Borrowed after |${txHead()}`,
  );
  out.push(
    chainDebt
      ? `|---|------|--------|-------|--------|------------------|------------|-------------------------|${txRule()}`
      : `|---|------|--------|-------|--------|------------------|----------------|${txRule()}`,
  );
  rows.forEach((e, i) => {
    if (!isMorphoEvent(e)) return;
    const d = withHeldDebt(e.id, e.context.data, previousOf).ctx;
    const label = (d.eventType[0].toUpperCase() + d.eventType.slice(1)).replace(/_/g, " ");
    // On a page's copy a liquidation's row names both sides, the collateral seized and the debt repaid.
    const repaid = page && d.eventType === "liquidation" ? d.loanRepaid : undefined;
    const side = d.side === "collateral" ? d.collateralSymbol : d.loanSymbol;
    const token = repaid != null ? `${side} / ${d.loanSymbol}` : side;
    // A figure in a token whose decimals did not load, or a running balance the
    // answer did not carry, reads "not loaded".
    const fig = (v: string | undefined, sym: string) =>
      v == null || unreadToken(e, sym) ? NOT_LOADED_CELL : amt(parseFloat(v));
    const moved = unreadToken(e, side) ? NOT_LOADED_CELL : amt(Math.abs(parseFloat(d.assetsDelta)));
    const amount = repaid != null ? `${moved} seized / ${fig(repaid, d.loanSymbol)} repaid` : moved;
    const debtCells = chainDebt
      ? `${fig(d.debtAfter, d.loanSymbol)} | ${d.interestSincePrevious != null ? fig(d.interestSincePrevious, d.loanSymbol) : ""}`
      : fig(d.borrowedAfter, d.loanSymbol);
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${token} | ${amount} | ${fig(d.collateralAfter, d.collateralSymbol)} | ${debtCells} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    chainDebt
      ? "_Debt after is the borrow shares at the market's totals at the row, interest included; interest since previous is the growth since the position's previous event._"
      : "_Borrowed after is net PRINCIPAL (Σ borrows − repays) — accrued interest is the live layer above._",
  );
  out.push("");
  return out;
}
