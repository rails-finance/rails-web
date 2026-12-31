// Serialize a wallet's Moonwell position + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Sibling of lib/compound/position-to-markdown.ts:
// Rails has already done the drift-resistant computation (the Comptroller's
// own getAccountLiquidity verdict, oracle USD, the live borrowBalanceStored
// debt), so the markdown carries those computed numbers rather than leaving an
// LLM to guess.
//
// Moonwell cross-collateralises its four markets through one Comptroller, so
// the snapshot is ONE account section (supplies + borrows across markets, then
// the live risk lines) followed by the unified timeline. A PURE function of
// the data already in scope on the detail page — no fetching.

import { factorText } from "@/lib/shared/format-compact";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMoonwellEvent } from "@/lib/shared/types/event-shape";
import type { MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import type { MoonwellChainResponse } from "@/lib/api/fetch-moonwell-position";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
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
import { gapShort } from "@/lib/moonwell/credit-gap";
import { creditRemainingShare, creditRemainingText } from "@/lib/moonwell/credit-remaining";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import { printCount } from "@/lib/shared/plural";

export interface MoonwellPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  wallet: string;
  /** The deployment the title names — "Moonwell (Ethereum)" by default. */
  deploymentName?: string;
  /** Where the figures came from. `index` (default): rails-server's captured
   *  history, upgraded to live reads where taken. `sweep`: the page's own
   *  live reads at a named block, the history swept from the chain's logs for
   *  this request — Base. The preamble says which. */
  source?: "index" | "sweep";
  /** The card view, as the page renders it (borrow rows already upgraded to
   *  the live borrowBalanceStored where the chain read landed). */
  view: MoonwellPositionView;
  /** The live per-account chain read; null (or stale) simply omits the live
   *  risk lines. */
  chain: MoonwellChainResponse | null;
  /** Chronologically sorted (oldest → newest) event list, all markets. */
  events: BaseActivityEvent[];
  /** The sentence on the events other addresses sent, as Learn more has it. */
  senders?: string | null;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy; Base's page gives none. */
  page?: ExportPage;
}

/** Oracle USD for one leg; null when this market isn't priced. */
function legUsd(view: MoonwellPositionView, address: string, amount: number): number | null {
  const p = view.priceByAddress?.[address.toLowerCase()];
  return typeof p === "number" && p > 0 ? amount * p : null;
}

/** "1,234.56 USDC ($1,234.10)" — the token figure with its oracle USD when priced. */
function tokenWithUsd(view: MoonwellPositionView, address: string, amount: number, symbol: string): string {
  const u = legUsd(view, address, amount);
  return `${amt(amount)} ${symbol}${u != null ? ` (${usd(u)})` : ""}`;
}

export function moonwellPositionToMarkdown(args: MoonwellPositionMarkdownArgs): string {
  const { wallet, view, chain, generatedAt, page } = args;
  const events = page?.rows ?? args.events;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const swept = args.source === "sweep";
  const live = chain && !chain.chainStale ? chain : null;
  const lines: string[] = [];

  lines.push(`# ${args.deploymentName ?? "Moonwell (Ethereum)"} position`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      (swept
        ? `Balances are the contracts' own live reads${live ? ` at block ${live.blockNumber}` : ""} ` +
          `(supply = mTokens × exchangeRateStored, debt = borrowBalanceStored), the history swept from the ` +
          `markets' own logs for this snapshot, `
        : `Balances are the replayed mToken events upgraded to the contracts' live reads where taken ` +
          `(supply = exact mTokens × exchangeRateStored, debt = borrowBalanceStored), `) +
      `USD is the Comptroller's own oracle (getUnderlyingPrice), and the account verdict ` +
      `(getAccountLiquidity: liquidity / shortfall) is the Comptroller's own. ` +
      `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Wallet:** ${wallet}`);
  // A drawn overview states the outcome, which is the last life's.
  const status = drawn && view.status !== "open" ? "closed" : view.status;
  lines.push(`- **Status:** ${status[0].toUpperCase() + status.slice(1)}`);
  if (view.liquidationCount > (drawn ? 1 : 0)) lines.push(`- **Liquidations:** ${printCount(view.liquidationCount)}`);
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn));
  if (drawn && view.status !== "open") {
    lines.push(...peaksNotDrawn(drawn, view.peakSupplies, view.peakBorrows));
  } else if (view.status !== "open") {
    // Unwound: the headline is what each market held at its height (chain-state
    // token amounts only — the oracle prices the PRESENT, not history).
    for (const p of view.peakSupplies) {
      lines.push(`- **Peak supplied (${p.symbol}):** ${amt(p.amount)} ${p.symbol}`);
    }
    for (const p of view.peakBorrows) {
      lines.push(`- **Peak debt (${p.symbol}):** ${amt(p.amount)} ${p.symbol}`);
    }
    lines.push("");
  } else {
    // A balance the overview states, with nothing to add to it, is listed there.
    const stated = (r: { symbol: string }, amount: number) =>
      drawn != null && statesAmount(drawn, { symbol: r.symbol, amount });
    const entered = (r: { market: string }) => live?.markets.find((m) => m.market === r.market)?.entered;
    const supplies = view.supplies.filter((r) => r.current == null || entered(r) === false || !stated(r, r.current));
    const borrows = view.borrows.filter((r) => !r.live || !stated(r, r.amount));
    if (supplies.length > 0) {
      lines.push(`## Supplied`);
      lines.push("");
      for (const r of supplies) {
        const amount = r.current ?? r.principal;
        const basis =
          r.current != null
            ? // The page's copy says this once, in its head.
              drawn
              ? ""
              : " (mTokens × exchangeRateStored, incl. accrued interest)"
            : " (replayed deposit principal, ex-interest)";
        lines.push(
          `- **${r.symbol}:** ${tokenWithUsd(view, r.address, amount, r.symbol)}${basis}` +
            (entered(r) === false ? " — NOT entered as collateral: backs no borrowing" : ""),
        );
      }
      lines.push("");
    }
    if (borrows.length > 0) {
      lines.push(`## Borrowed`);
      lines.push("");
      for (const r of borrows) {
        const basis = r.live
          ? drawn
            ? ""
            : " (live borrowBalanceStored, interest included)"
          : " (emitted accountBorrows at the last borrow/repay event; interest since then not included)";
        lines.push(`- **${r.symbol}:** ${tokenWithUsd(view, r.address, r.amount, r.symbol)}${basis}`);
      }
      lines.push("");
    }

    // Live risk lines — the Comptroller's own verdict leads.
    if (live) {
      lines.push(`## Live risk (at block ${live.blockNumber})`);
      lines.push("");
      lines.push(
        `- **Credit remaining (the Comptroller's getAccountLiquidity):** ` +
          (live.shortfallUsd == null || live.liquidityUsd == null
            ? `— (${live.gap ? gapShort(live.gap) : "not read"})`
            : live.shortfallUsd > 0
              ? `shortfall ${usd(live.shortfallUsd)} — the account is liquidatable now`
              : `${usd(live.liquidityUsd)}, what the account can still borrow`),
      );
      const credit = creditRemainingShare(live.collateralCapacityUsd, live.debtValueUsd);
      const { collateralValueUsd: backing, collateralCapacityUsd: limit, debtValueUsd: owed } = live;
      if (!drawn && credit != null && (owed ?? 0) > 0) {
        lines.push(
          `- **Credit remaining, as a share of the credit limit:** ${creditRemainingText(credit)} ((credit limit − debt) ÷ credit limit, Moonwell's docs' form; at 0% the account can be liquidated)`,
        );
      }
      if (!drawn && (live.healthFactor != null || live.gap)) {
        const why = live.gap ? `— (${gapShort(live.gap)})` : "—";
        const said = (x: number | null) => (x == null ? why : usd(x));
        lines.push(
          `- **Collateral (entered):** ${said(backing)} · **credit limit:** ${said(limit)} · **debt:** ${said(owed)}`,
        );
      }
      lines.push(
        `- **Liquidation mechanics:** close factor ${num(live.closeFactor * 100, 0)}% (max share of one debt per liquidation), liquidation incentive ${num(live.liquidationIncentive, 2)}× (${num(Math.max(0, live.liquidationIncentive - 1) * 100, 0)}% extra)`,
      );
      for (const m of live.markets) {
        const rates =
          m.supplyApr != null && m.borrowApr != null
            ? `supply APY ${num(m.supplyApr * 100, 2)}%, borrow APY ${num(m.borrowApr * 100, 2)}% (compounded every second)`
            : "rates unavailable";
        lines.push(
          `- **${m.symbol} market:** ${rates}, collateral factor ${factorText(m.collateralFactor)}` +
            (m.priceUsd != null
              ? `, oracle price ${usd(m.priceUsd)}`
              : m.priceUnread
                ? ", oracle price not read"
                : ", no oracle price"),
        );
      }
      lines.push("");
    }
  }

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First ${swept ? "swept" : "captured"} activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Transactions:** ${printCount(view.txCount)}`);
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
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, {
    suffix: ", all markets",
    most: page?.most,
  });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(
    `| # | Date | Action | Market | Amount | Supplied after | Interest since previous | mTokens after | Debt after |${txHead()}`,
  );
  out.push(
    `|---|------|--------|--------|--------|----------------|-------------------------|---------------|------------|${txRule()}`,
  );
  rows.forEach((e, i) => {
    if (!isMoonwellEvent(e)) return;
    const d = e.context.data;
    const label = (d.eventType[0].toUpperCase() + d.eventType.slice(1)).replace(/_/g, " ");
    // Mint/redeem/borrow/repay carry an underlying amount; transfers move only
    // mTokens (no underlying log), so the mToken delta stands in, labeled.
    const amount =
      d.assetsDelta != null
        ? `${amt(Math.abs(parseFloat(d.assetsDelta)))} ${d.marketSymbol}`
        : d.mTokensDelta != null
          ? `${amt(Math.abs(parseFloat(d.mTokensDelta)))} m${d.marketSymbol}`
          : "—";
    const mAfter = d.mTokensAfter != null ? amt(parseFloat(d.mTokensAfter)) : "—";
    const debtAfter = d.debtAfter != null ? amt(parseFloat(d.debtAfter)) : "—";
    const supplied = d.supplyAfter != null ? amt(parseFloat(d.supplyAfter)) : "—";
    const interest = d.interestSincePrevious != null ? amt(parseFloat(d.interestSincePrevious)) : "";
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${d.marketSymbol} | ${amount} | ${supplied} | ${interest} | ${mAfter} | ${debtAfter} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Supplied after is the underlying the position held after the row: mTokens after × the market's exchangeRateStored at the block; interest since previous is what it earned since the position's previous supply row on that market. mTokens after is the exact receipt-token balance (= balanceOf, slot-verified); debt after is the event's own emitted accountBorrows (interest to that moment included)._",
  );
  out.push("");
  return out;
}
