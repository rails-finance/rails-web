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

import { lifBonusText, lifText, morphoApy } from "@/lib/morpho/terms";
import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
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

export interface MorphoPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  /** The card view the page renders — the live-upgraded one when the chain
   *  lane agreed with the index on borrow shares. */
  view: MorphoPositionView;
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
}

export function morphoPositionToMarkdown(args: MorphoPositionMarkdownArgs): string {
  const { view, chain, events, generatedAt } = args;
  const lines: string[] = [];
  const loan = view.loanSymbol;
  const coll = view.collateralSymbol ?? chain?.collateralSymbol ?? "collateral";
  // A token whose decimals did not load has no known scale: its figures name
  // the token and its address and state no amount, as the card does.
  const notLoaded = (symbol: string, address: string | undefined) =>
    `not loaded ${symbol} (the chain didn't answer for this token's decimals${address ? `, ${address}` : ""})`;
  const collFigure = (value: number) =>
    view.collateralDecimalsUnread ? notLoaded(coll, view.collateralToken) : `${amt(value)} ${coll}`;
  const loanFigure = (value: number) =>
    view.loanDecimalsUnread ? notLoaded(loan, view.loanToken) : `${amt(value)} ${loan}`;
  const scaled = !view.loanDecimalsUnread && !view.collateralDecimalsUnread;

  lines.push(`# Morpho Blue position — ${view.marketLabel}`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot generated ${fmtUtc(generatedAt.getTime() / 1000)}. ` +
      `All values are in the market's loan asset (${loan}), because a Morpho oracle ` +
      `quotes collateral in loan-asset terms; no dollar figure is stated. ` +
      `Balances are the position's contract slots; the health arithmetic replicates Morpho's ` +
      `internal _isHealthy (the contract exposes no public verdict getter). ` +
      `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  const supplied = args.suppliesOnly ? chain : null;
  const status = view.status[0].toUpperCase() + view.status.slice(1);
  lines.push(`- **Status:** ${supplied ? "Open" : status}`);
  // An index a few blocks behind can still file the borrowing open.
  if (supplied) lines.push(`- **Borrowing:** ${view.status === "open" ? "Ended" : status}`);
  lines.push(`- **Market:** ${view.marketLabel} (id ${view.marketId})`);
  lines.push(`- **Borrower:** ${view.owner}`);
  lines.push(`- **LLTV (Liquidation Loan-To-Value):** ${num(view.lltv * 100, 1)}%`);
  if (view.everLiquidated) lines.push(`- **Liquidated at least once over its life.**`);
  if (view.badDebt > 0)
    lines.push(
      `- **Bad debt realized:** ${view.loanDecimalsUnread ? notLoaded(loan, view.loanToken) : `${num(view.badDebt)} ${loan}`} — the share of the cleared debt the seized collateral could not cover, socialized to this market's lenders.`,
    );
  lines.push("");

  // ── Headlines (agree with the on-page card number-for-number) ──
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
      lines.push(`- **Borrowed principal:** ${amt(view.borrowed)} ${loan} (ex-interest — no live market index)`);
    } else {
      lines.push(`- **Debt:** none (collateral-only position)`);
    }
    if (chain && !chain.chainStale) {
      if (chain.ltv != null) {
        lines.push(`- **Loan-to-value:** ${num(chain.ltv * 100, 1)}% of the ${num(chain.lltv * 100, 1)}% LLTV`);
      }
      if (chain.healthFactor != null) {
        lines.push(
          `- **Health factor:** ${num(chain.healthFactor, 2)} (collateral value × LLTV ÷ debt; liquidatable below 1.0)` +
            (chain.healthy != null ? ` — _isHealthy replica says ${chain.healthy ? "healthy" : "not healthy"}` : ""),
        );
      }
      if (chain.oraclePrice > 0 && scaled) {
        const age = oracleAge(chain);
        const feeds = chain.oracleFeeds?.map((f) => f.description ?? f.address).join(", ");
        lines.push(
          `- **Oracle price:** 1 ${coll} = ${amt(chain.oraclePrice)} ${loan} (the market's own oracle)` +
            (age
              ? ` — ${age.feedCount > 1 ? `oldest of ${age.feedCount} feeds (${feeds})` : `feed ${feeds}`} published ` +
                `${age.published}, ${age.age} before block ${chain.blockNumber}`
              : ""),
        );
      }
      lines.push(
        `- **Market rates (at block ${chain.blockNumber}):** Borrow APY ${num(morphoApy(chain.borrowApr) * 100, 2)}%, ` +
          `Supply APY ${num(morphoApy(chain.supplyApr) * 100, 2)}%, utilization ${num(chain.utilization * 100, 1)}%, ` +
          `fee ${num(chain.fee * 100, 0)}%`,
      );
      if (chain.lif > 1) {
        lines.push(
          `- **Liquidation Incentive Factor:** ${lifText(chain.lif)} (${lifBonusText(chain.lif)} to a liquidator in collateral over the debt it repays, past the LLTV)`,
        );
      }
    }
  }
  lines.push("");

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Events:** ${view.eventCount}`);
  lines.push(`- **Transactions (own, excludes liquidations):** ${view.txCount}`);
  lines.push("");

  lines.push(...timelineTable(events, args.history));
  return lines.join("\n");
}

function timelineTable(events: BaseActivityEvent[], history: MarkdownHistoryScope | undefined): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history);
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
    const token = d.side === "collateral" ? d.collateralSymbol : d.loanSymbol;
    // A figure in a token whose decimals did not load, or a running balance the
    // answer did not carry, reads "not loaded".
    const fig = (v: string | undefined, sym: string) =>
      v == null || unreadToken(e, sym) ? NOT_LOADED_CELL : amt(parseFloat(v));
    const amount = unreadToken(e, token) ? NOT_LOADED_CELL : amt(Math.abs(parseFloat(d.assetsDelta)));
    const debtCells = chainDebt
      ? `${fig(d.debtAfter, d.loanSymbol)} | ${d.interestSincePrevious != null ? fig(d.interestSincePrevious, d.loanSymbol) : ""}`
      : fig(d.borrowedAfter, d.loanSymbol);
    out.push(
      `| ${firstIndex + i} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${token} | ${amount} | ${fig(d.collateralAfter, d.collateralSymbol)} | ${debtCells} |${txTail(e)}`,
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
