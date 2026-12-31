// Serialize a LlamaLend position + activity timeline into a plain-Markdown
// snapshot, suitable for pasting into an LLM ("here's my position — am I at
// risk?"). Rails has already done the drift-resistant computation (the live
// user_state legs, the converted/soft-liq amount with its two-contract
// cross-check, the band edges from the deployed integer math), so the
// markdown carries those computed numbers rather than leaving an LLM to
// guess.
//
// The grain is the protocol's own: ONE (controller, user) pair — an isolated
// market — so this snapshot never aggregates a user across markets. A PURE
// function of the data already in scope on the detail page — no fetching.

import { priceFallText } from "@/lib/shared/price-fall";
import { convertedTakenOf, fmtHealth, type LlamalendLastLoan } from "@/lib/llamalend/event-figures";
import { llamalendConverted } from "@/lib/llamalend/held-usd";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLlamalendEvent } from "@/lib/shared/types/event-shape";
import type { LlamalendPositionView } from "@/components/protocol/llamalend/llamalend-position-card";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  type ExportPage,
} from "@/lib/shared/export-page";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import { printCount } from "@/lib/shared/plural";

export interface LlamalendPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  controller: string;
  user: string;
  /** The card view, as the page renders it. */
  view: LlamalendPositionView;
  /** The live chain read; null (or stale) simply omits the live risk lines. */
  chain: LlamalendChainResponse | null;
  /** Chronologically sorted (oldest → newest) event list. */
  events: BaseActivityEvent[];
  /** The latest loan and what came before it; null where the history is not whole. */
  lastLoan?: LlamalendLastLoan | null;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
}

/** What an open position's overview does not state of the live read. */
function besideOverview(live: LlamalendChainResponse, unit: string, collateral: string): string[] {
  return [
    `## Live risk (at block ${live.blockNumber})`,
    "",
    ...(live.priceOracle != null ? [oraclePriceLine(live.priceOracle, unit, collateral)] : []),
    ...(live.pUp != null && live.pDown != null ? [bandLine(live, live.pUp, live.pDown, unit)] : []),
    ...(live.convertedCrossCheckExact != null ? [crossCheckLine(live.convertedCrossCheckExact)] : []),
    "",
  ];
}

const oraclePriceLine = (price: number, unit: string, collateral: string): string =>
  `- **Oracle price (AMM.price_oracle):** ${num(price, 4)} ${unit} per ${collateral}`;

const bandLine = (live: LlamalendChainResponse, pUp: number, pDown: number, unit: string): string =>
  `- **Soft-liquidation band:** begins at ${num(pUp, 4)} and completes at ${num(pDown, 4)} ${unit} ` +
  `(${live.bands} bands, ticks ${live.n1}…${live.n2}, A = ${live.A}) — derived by the deployed integer formula, exact against the AMM's own p_oracle_up/p_oracle_down`;

const crossCheckLine = (exact: boolean): string =>
  `- **Converted-amount cross-check:** AMM.get_sum_xy(user).x ${
    exact ? "EQUALS" : "did NOT equal"
  } user_state.stablecoin at this block${exact ? " (wei-exact — two contracts, one figure)" : ""}`;

export function llamalendPositionToMarkdown(args: LlamalendPositionMarkdownArgs): string {
  const { controller, user, view, chain, events, generatedAt, page } = args;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  const live = chain && !chain.chainStale ? chain : null;
  const unit = view.borrowedIsCrvusd ? `${view.borrowedSymbol} (~$1)` : view.borrowedSymbol;
  const lines: string[] = [];

  lines.push(`# LlamaLend (Curve, Ethereum) position`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `The position is ONE (market, user) pair — each LlamaLend Controller is an isolated market ` +
      `(one collateral, one borrowed token) margined and liquidated independently of the user's other markets. ` +
      `Liquidation is two-stage: SOFT (the AMM converts collateral to the borrowed token continuously while the ` +
      `price is inside the position's band and back as it rises, with no event; the swaps reverse and their losses ` +
      `stay) then HARD (a Liquidate, in full or in part, once health goes negative). Debt accrues per second. ` +
      (view.borrowedIsCrvusd
        ? `Prices and debt are in crvUSD, a $-pegged stable — figures read as dollars (unit: crvUSD ~$1). `
        : `⚠️ This market borrows ${view.borrowedSymbol}, NOT crvUSD — figures are in ${view.borrowedSymbol}, and no USD is asserted. `) +
      `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **User:** ${user}`);
  lines.push(`- **Market:** ${view.marketLabel} (${view.version.toUpperCase()}) — controller ${controller}`);
  // The overview states the outcome, and tells of one liquidation.
  const status = drawn && view.status !== "open" ? "closed" : view.status;
  lines.push(`- **Status:** ${status[0].toUpperCase() + status.slice(1)}`);
  if (view.liquidationCount > (drawn ? 1 : 0)) {
    const before = args.lastLoan?.before;
    lines.push(
      `- **Hard liquidations:** ${printCount(view.liquidationCount)}` +
        (before
          ? ` (${printCount(before.liquidations)} on ${before.loans === 1 ? "an earlier loan" : "earlier loans"}` +
            (before.last != null ? `, ${before.liquidations > 1 ? "last " : ""}on ${fmtUtc(before.last)}` : "") +
            ")"
          : "") +
        // Only a loan opened after a liquidated one is open again.
        (before && view.status === "open" ? " — the pair holds an open loan again" : ""),
    );
  }
  lines.push("");

  if (drawn) {
    lines.push(...exportPageOverview(drawn));
    if (view.status === "open" && live?.hasLoan) lines.push(...besideOverview(live, unit, view.collateralSymbol));
  } else if (view.status === "open") {
    lines.push(`## Current state`);
    lines.push("");
    const basis =
      view.stateBasis === "chain"
        ? "live user_state read at the latest block"
        : "the last emitted UserState absolute — interest accrued since is not included";
    lines.push(
      view.collateral != null
        ? `- **Collateral:** ${amt(view.collateral)} ${view.collateralSymbol}${
            view.collateralUsd != null && llamalendConverted(view.converted) === 0
              ? ` (${usd(view.collateralUsd)})`
              : ""
          } (${basis})`
        : `- **Collateral:** unstated — the last emitted UserState carried the contract's sentinel here (the chain did not state the figure); the live read carries the current one when available`,
    );
    lines.push(
      `- **Debt:** ${amt(view.debt)} ${view.borrowedSymbol}${view.debtUsd != null ? ` (${usd(view.debtUsd)})` : ""} (${basis})`,
    );
    if (view.converted != null) {
      lines.push(
        `- **Converted by the AMM (soft-liquidation):** ${amt(view.converted)} ${view.borrowedSymbol} — ` +
          (llamalendConverted(view.converted) > 0
            ? `the position IS in soft-liquidation: this much collateral has already been converted (read live from user_state.stablecoin; it appears in no event)`
            : `nothing converted`),
      );
      if (llamalendConverted(view.converted) > 0 && view.collateralUsd != null)
        lines.push(`- **Collateral and converted together:** ${usd(view.collateralUsd)}`);
    }
    lines.push("");

    if (live && live.hasLoan) {
      lines.push(`## Live risk (at block ${live.blockNumber})`);
      lines.push("");
      if (live.priceOracle != null) lines.push(oraclePriceLine(live.priceOracle, unit, view.collateralSymbol));
      if (live.pUp != null && live.pDown != null) lines.push(bandLine(live, live.pUp, live.pDown, unit));
      if (live.healthFull != null) {
        lines.push(
          `- **Health (Controller.health(user, true)):** ${fmtHealth(live.healthFull)}${
            live.healthFull < 0 ? " — LIQUIDATABLE: below 0, anyone may liquidate it now" : ""
          }`,
        );
      }
      if (live.health != null) {
        lines.push(
          `- **Price ÷ soft-liq onset:** ${num(live.health, 4)} — ${
            live.health >= 1
              ? `a fall of ${priceFallText(live.health, 1) ?? "under 1%"} starts conversion`
              : "inside (or beneath) the band"
          }`,
        );
      }
      if (live.convertedCrossCheckExact != null) lines.push(crossCheckLine(live.convertedCrossCheckExact));
      if (live.fullyConverted)
        lines.push(
          `- **Fully converted:** nothing remains as ${view.collateralSymbol}; hard liquidation can be triggered`,
        );
      lines.push("");
    }
  }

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
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, { most: page?.most });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(`| # | Date | Action | Collateral Δ | Debt Δ | Collateral after | Debt after |${txHead()}`);
  out.push(`|---|------|--------|--------------|--------|------------------|------------|${txRule()}`);
  rows.forEach((e, i) => {
    if (!isLlamalendEvent(e)) return;
    const d = e.context.data;
    const cell = (v?: string, sym?: string) => (v != null ? `${amt(parseFloat(v))} ${sym}` : "—");
    // A liquidation takes what the AMM had converted beside the collateral.
    const converted = convertedTakenOf(d);
    const collateral = `${cell(d.collateralDelta, d.collateralSymbol)}${
      d.eventType === "liquidation" && converted > 0
        ? `, and ${amt(converted)} converted ${d.borrowedSymbol} taken`
        : ""
    }`;
    const debt = `${cell(d.debtDelta, d.borrowedSymbol)}${d.eventType === "liquidation" && d.debtDelta != null ? " cleared" : ""}`;
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, e.actionLabel)} | ${collateral} | ${debt} | ${cell(d.collateralAfter, d.collateralSymbol)} | ${cell(d.debtAfter, d.borrowedSymbol)} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Deltas are the Controller's own emitted event fields; the after-columns are the same-tx UserState absolutes (the state read at that block reproduces the block's last event). Soft-liquidation conversion appears in NO event — the live figures above carry it. Liquidation rows are balances taken under the protocol's rules — not acts the borrower performed (self-liquidations are the borrower's own close and say so)._",
  );
  out.push("");
  return out;
}
