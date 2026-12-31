// Serialize a Dolomite account's position + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Rails has already done the drift-resistant
// computation (the core's own raw and adjusted values, the account's own
// margin requirement including the risk override, live balances off the
// accruing index), so the markdown carries those computed numbers rather than
// leaving an LLM to guess.
//
// The grain is the contract's own: ONE Account.Info = (owner, accountNumber)
// — cross-margin within, isolated across, so this snapshot never aggregates
// an owner. A PURE function of the data already in scope on the detail page —
// no fetching.

import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  statesAmount,
  statesDollars,
  type ExportPage,
} from "@/lib/shared/export-page";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";
import type { DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
import { legUnread } from "@/lib/dolomite/leg-unread";
import type { DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";

import type { LatestLife } from "@/lib/shared/latest-life";
import { whenRead } from "@/lib/shared/read-digits";
import { printCount } from "@/lib/shared/plural";

const pctRead = (f: number | null, dp: number) => whenRead(f, (x) => `${num(x * 100, dp)}%`);

export interface DolomitePositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  owner: string;
  /** uint256 — decimal string. */
  accountNumber: string;
  /** The card view, as the page renders it. */
  view: DolomitePositionView;
  /** The live per-account chain read; null (or stale) simply omits the live
   *  risk lines. */
  chain: DolomiteChainResponse | null;
  /** Chronologically sorted (oldest → newest) event list, all markets. */
  events: BaseActivityEvent[];
  /** The account's latest life; null where the page lacks the whole history. */
  lastLife?: LatestLife | null;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
}

/** Oracle USD for one leg; null when this market isn't priced. */
function legUsd(view: DolomitePositionView, marketId: number, amount: number): number | null {
  const p = view.priceByMarket?.[String(marketId)];
  return typeof p === "number" && p > 0 ? amount * p : null;
}

/** A market whose token decimals did not load has no known scale: the export
 *  names the token and states no amount, as the card does. The listing reads
 *  the market's token address from the same market-state read that failed, so
 *  the market id is the identifier it carries. */
function notLoaded(symbol: string, marketId: number): string {
  return `not loaded ${symbol} (the chain didn't answer for this token's decimals, Dolomite market ${marketId})`;
}

const indexNotRead = (symbol: string): string => `— ${symbol} (the market's interest index was not read)`;

function tokenWithUsd(
  view: DolomitePositionView,
  marketId: number,
  amount: number,
  symbol: string,
  decimalsUnread?: true,
): string {
  if (decimalsUnread) return notLoaded(symbol, marketId);
  const u = legUsd(view, marketId, amount);
  return `${amt(amount)} ${symbol}${u != null ? ` (${usd(u)})` : ""}`;
}

/** The account as the card states it, where the page draws no overview. */
function positionBlock(view: DolomitePositionView, live: DolomiteChainResponse | null): string[] {
  const lines: string[] = [];
  if (view.status !== "open") {
    // Unwound: the headline is what each market lane held at its height, in
    // tokens where the page read them from the rows, else in PAR (the oracle
    // prices the PRESENT, not history).
    for (const p of view.peakSupplies) {
      lines.push(
        `- **Peak balance (${p.symbol}, market ${p.marketId}):** ${p.decimalsUnread ? notLoaded(p.symbol, p.marketId) : `${amt(p.amount)} ${p.symbol}${p.tokens ? "" : " (par)"}`}`,
      );
    }
    for (const p of view.peakBorrows) {
      lines.push(
        `- **Peak debt (${p.symbol}, market ${p.marketId}):** ${p.decimalsUnread ? notLoaded(p.symbol, p.marketId) : `${amt(p.amount)} ${p.symbol}${p.tokens ? "" : " (par)"}`}`,
      );
    }
    if (view.peakSupplies.length > 0 || view.peakBorrows.length > 0) lines.push("");
  }

  if (view.status === "open") {
    if (view.supplies.length > 0) {
      lines.push(`## Holding (positive balances)`);
      lines.push("");
      for (const r of view.supplies) {
        const amount = r.current ?? r.par;
        const basis =
          r.current != null
            ? "par × current index, interest included"
            : "par — the scaled balance; multiply by the market's index for tokens";
        lines.push(
          `- **${r.symbol} (market ${r.marketId}):** ${r.indexUnread ? indexNotRead(r.symbol) : tokenWithUsd(view, r.marketId, amount, r.symbol, r.decimalsUnread)}${legUnread(r) ? "" : ` (${basis})`}`,
        );
      }
      lines.push("");
    }
    if (view.borrows.length > 0) {
      lines.push(`## Owing (negative balances — debt)`);
      lines.push("");
      for (const r of view.borrows) {
        const amount = r.current ?? r.par;
        const basis =
          r.current != null
            ? "par × current index, interest included"
            : "par — the scaled balance; multiply by the market's index for tokens";
        lines.push(
          `- **${r.symbol} (market ${r.marketId}):** ${r.indexUnread ? indexNotRead(r.symbol) : tokenWithUsd(view, r.marketId, amount, r.symbol, r.decimalsUnread)}${legUnread(r) ? "" : ` (${basis})`}`,
        );
      }
      lines.push("");
    }

    if (live) lines.push(...liveRisk(live));
  }
  return lines;
}

/** An unwound account's peaks that its page's overview does not state; one in par says so. */
function peaksBeside(view: DolomitePositionView, page: ExportPage): string[] {
  const line = (what: string, peaks: DolomitePositionView["peakSupplies"]) =>
    peaks
      .filter((p) => p.decimalsUnread || !p.tokens || !statesAmount(page, p))
      .map(
        (p) =>
          `- **${what} (${p.symbol}, market ${p.marketId}):** ${p.decimalsUnread ? notLoaded(p.symbol, p.marketId) : `${amt(p.amount)} ${p.symbol}${p.tokens ? "" : " (par)"}`}`,
      );
  const lines = [...line("Peak balance", view.peakSupplies), ...line("Peak debt", view.peakBorrows)];
  return lines.length ? ["## Largest balances over the whole history", "", ...lines, ""] : [];
}

/** An open account's figures that its page's overview does not state. */
function besideOverview(view: DolomitePositionView, live: DolomiteChainResponse | null, page: ExportPage): string[] {
  const legs = (what: string, held: DolomitePositionView["supplies"]) =>
    held.flatMap((r) => {
      const amount = r.current ?? r.par;
      if (!legUnread(r) && r.current != null && statesAmount(page, { symbol: r.symbol, amount })) return [];
      const said = r.indexUnread
        ? indexNotRead(r.symbol)
        : tokenWithUsd(view, r.marketId, amount, r.symbol, r.decimalsUnread);
      // A balance no price covers says so.
      const unpriced = !legUnread(r) && legUsd(view, r.marketId, amount) == null ? " (—)" : "";
      const par =
        !legUnread(r) && r.current == null
          ? " (par, the scaled balance; multiply by the market's index for tokens)"
          : "";
      return [`- **${what} (${r.symbol}, market ${r.marketId}):** ${said}${unpriced}${par}`];
    });
  const held = [...legs("Holds", view.supplies), ...legs("Owes", view.borrows)];
  return [...(held.length ? ["## Balances", "", ...held, ""] : []), ...(live ? liveRisk(live, page) : [])];
}

/** The core's figures for the account and its markets; under a page's overview, less the ones it states. */
function liveRisk(live: DolomiteChainResponse, page?: ExportPage): string[] {
  const lines: string[] = [];
  lines.push(`## Live risk (at block ${live.blockNumber})`);
  lines.push("");
  if (!page || !statesDollars(page, "Collateral") || !statesDollars(page, "Debt"))
    lines.push(
      `- **The core's own values (getAccountValues):** ${usd(live.supplyValueUsd)} supplied · ${usd(live.borrowValueUsd)} borrowed`,
    );
  lines.push(
    `- **Premium-adjusted (getAdjustedAccountValues):** ${usd(live.adjSupplyValueUsd)} against ${usd(live.adjBorrowValueUsd)} — premiums are applied MULTIPLICATIVELY by the core itself (supply ÷ (1+premium), borrow × (1+premium))${
      live.override.active ? ", except that THIS account's override skips them (adjusted equals raw exactly)" : ""
    }`,
  );
  if (live.override.active) {
    lines.push(
      `- **Account risk override (getAccountRiskOverrideByAccount):** ACTIVE — minimum collateralisation ${pctRead(live.requiredCollateralization, 2)} (instead of the global ${pctRead(live.marginRatio != null ? 1 + live.marginRatio : null, 2)}), liquidation spread ${pctRead(
        live.override.liquidationSpread,
        0,
      )} (instead of ${pctRead(live.liquidationSpread, 0)}), per-market premiums skipped`,
    );
  } else if (!page || live.override.active == null) {
    lines.push(
      `- **Margin requirement (1 + getMarginRatioForAccount):** ${pctRead(live.requiredCollateralization, 2)} minimum collateralisation${live.override.active == null ? "; whether an account override applies was not read" : " — the global ratio; no account override applies"}`,
    );
  }
  if (live.collateralization != null && !page) {
    lines.push(
      `- **Collateralisation:** ${num(live.collateralization * 100, 2)}% (adjusted supply ÷ adjusted borrow — both legs the core's own figures; liquidatable below the requirement)`,
    );
  }
  lines.push(`- **Stored account status (getAccountStatus):** ${live.accountStatusLabel ?? "— (not read)"}`);
  for (const b of live.balances) {
    const rates =
      b.supplyAprPct != null && b.borrowAprPct != null
        ? `supply ${num(b.supplyAprPct, 2)}% APR, borrow ${num(b.borrowAprPct, 2)}% APR (per-second accrual, annualized)`
        : "rates unavailable";
    lines.push(
      `- **${b.symbol} market (${b.marketId}):** ${rates}, margin premium ${pctRead(b.marginPremium, 1)}${
        live.override.active ? " (skipped under the override)" : ""
      }${b.priceUsd != null ? `, oracle price ${usd(b.priceUsd)}` : ""}${b.isClosing == null ? ", closing: not read" : b.isClosing ? ", closed to new borrowing" : ""}`,
    );
  }
  lines.push("");
  return lines;
}

export function dolomitePositionToMarkdown(args: DolomitePositionMarkdownArgs): string {
  const { owner, accountNumber, view, chain, events, generatedAt, page } = args;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const live = chain && !chain.chainStale ? chain : null;
  const lines: string[] = [];

  lines.push(`# Dolomite (Ethereum) position`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `The position is ONE Dolomite account — an (owner, account number) pair: cross-margined within itself, ` +
      `fully isolated from the owner's other accounts, which are margined and liquidated independently. ` +
      `Balances are par × the market's current interest index (interest accrues per second, settled on read); ` +
      `a negative balance IS debt — the core has no Borrow action. USD is the core's own getMarketPrice, ` +
      `and the margin figures are the core's own getters. Everything drifts as the market and position change. ` +
      `Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Owner:** ${owner}`);
  lines.push(`- **Account number:** ${accountNumber} (${view.accountLabel})`);
  lines.push(`- **Status:** ${view.status[0].toUpperCase() + view.status.slice(1)}`);
  // The overview tells of one.
  if (view.liquidationCount > (drawn ? 1 : 0)) {
    const earlier = args.lastLife?.earlier;
    lines.push(
      `- **Liquidations:** ${printCount(view.liquidationCount)}` +
        (earlier
          ? ` (${printCount(earlier.liquidations)} before the account last started from nothing${earlier.last != null ? `, last on ${fmtUtc(earlier.last)}` : ""})`
          : "") +
        (view.status === "open" && (!args.lastLife || args.lastLife.liquidations > 0)
          ? " — the account remains open: a liquidation repays half or all of the debt, and the collateral left over stays in the account"
          : ""),
    );
  }
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn));
  if (drawn && view.status !== "open") lines.push(...peaksBeside(view, drawn));
  else if (drawn) lines.push(...besideOverview(view, live, drawn));
  else lines.push(...positionBlock(view, live));

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Transactions:** ${printCount(view.txCount)}`);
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
  out.push(`| # | Date | Action | Market | Amount | Balance after | Interest since previous | Par after |${txHead()}`);
  out.push(`|---|------|--------|--------|--------|---------------|-------------------------|-----------|${txRule()}`);
  rows.forEach((e, i) => {
    if (!isDolomiteEvent(e)) return;
    const d = e.context.data;
    const unread = unreadToken(e, d.marketSymbol) != null;
    const cell = (v: string | null | undefined, none = "—") =>
      v == null ? none : unread ? NOT_LOADED_CELL : amt(parseFloat(v));
    const amount =
      d.weiDelta != null && !unread ? `${amt(Math.abs(parseFloat(d.weiDelta)))} ${d.marketSymbol}` : cell(d.weiDelta);
    const parAfter = cell(d.parAfter);
    const balanceAfter = cell(d.balanceAfter);
    const interest = cell(d.interestSincePrevious, "");
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, e.actionLabel)} | ${d.marketSymbol} | ${amount} | ${balanceAfter} | ${interest} | ${parAfter} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Amount is the leg's emitted deltaWei (token units). Balance after is the token balance the core held after the row: par after × the market's index at the block (getAccountWei there); interest since previous is what it accrued since the account's previous row on that market. Par after is the core's emitted scaled balance; a negative balance IS debt. Liquidation and seizure rows are balances taken under the protocol's rules, not acts the account performed._",
  );
  out.push("");
  return out;
}
