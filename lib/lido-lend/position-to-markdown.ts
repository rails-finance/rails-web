// A Lido Lend position as a plain-Markdown snapshot, to paste into an LLM:
// the figures the card states (the index's balances, and the head read's
// LTV, liquidation price, borrow capacity and collateral split where the page
// has it), then the newest rows of the timeline. Lido Lend's sibling of
// lib/morpho/position-to-markdown.ts. Everything is in WETH: Lido Lend states
// no USD. A pure function of what the page holds.

import { factorText } from "@/lib/shared/format-compact";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  statesAmount,
  type ExportPage,
} from "@/lib/shared/export-page";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";
import { amt, fmtUtc, num, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import type { LidoLendMarket } from "./deployment";
import { lidoLendMatured, type LidoLendHeadResponse } from "./head";
import type { LidoLendPositionSummary } from "./rows";
import { lidoLendView } from "./view";
import { LIDO_LEND_EVENT_LABEL, LIDO_MATURED_LINE, lidoLendRiderLine } from "./words";
import { printCount } from "@/lib/shared/plural";

export interface LidoLendMarkdownArgs {
  market: LidoLendMarket;
  position: LidoLendPositionSummary;
  /** The head read; null while it is out or where it failed. */
  live: LidoLendHeadResponse | null;
  /** Oldest first. */
  events: BaseActivityEvent[];
  /** Where `events` is a window over a longer history. */
  history?: MarkdownHistoryScope;
  /** The part of a longer history `events` leaves out. */
  cut?: "older" | "newer" | null;
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
}

const utc = (unix: number) => fmtUtc(unix);

/** The position's figures and the market's; under a page's overview, less the ones it states. */
function figures(
  m: LidoLendMarket,
  p: LidoLendPositionSummary,
  live: LidoLendHeadResponse | null,
  page?: ExportPage,
): string[] {
  const L = m.loan.symbol;
  const C = m.collateral.symbol;
  const states = (symbol: string, amount: number) => page != null && statesAmount(page, { symbol, amount });
  const labelled = (label: string) =>
    page?.overview.some((l) => new RegExp(`^- \\*\\*${label}:\\*\\* \\d`).test(l)) ?? false;
  // The collateral's figures are a borrower's.
  const borrows = !page || p.borrow?.status === "open";
  const lines = [page ? "## Balances and market" : "## Headlines", ...(page ? [""] : [])];
  const b = p.borrow;
  if (b) {
    if (!states(C, b.collateral.n))
      lines.push(`- **Collateral:** ${amt(b.collateral.n)} ${C} (active, activating and dust together)`);
    if (b.debt && !states(L, b.debt.n))
      lines.push(`- **Debt:** ${amt(b.debt.n)} ${L}, interest included, at the index's totals`);
    if (b.badDebt) lines.push(`- **Bad debt left by a liquidation:** ${amt(b.badDebt.n)} ${L}`);
  }
  if (p.lend?.supplied && !states(L, p.lend.supplied.n))
    lines.push(`- **Supplied:** ${amt(p.lend.supplied.n)} ${L}, interest included`);
  if (p.vault) lines.push(`- **Vault shares:** ${amt(p.vault.shares.n)} of ${m.vault.name}`);
  if (live?.position) {
    const h = live.position;
    const mk = live.market;
    const at = `at block ${mk.blockNumber}`;
    lines.push(`- **Oracle price (${at}):** 1 ${C} = ${amt(mk.oraclePrice)} ${L} (${m.oracle.name})`);
    if (h.debt.n > 0 && !states(L, h.debt.n))
      lines.push(`- **Debt (${at}):** ${amt(h.debt.n)} ${L}, interest accrued to the block`);
    if (h.ltv != null && !labelled("LTV"))
      lines.push(
        `- **LTV (${at}):** ${num(h.ltv * 100, 2)}% against all collateral, as the core's liquidation test counts it; liquidation at ${factorText(m.lltv)}`,
      );
    if (h.liquidationPrice != null && !labelled("Liquidates at"))
      lines.push(`- **Liquidation price (${at}):** 1 ${C} = ${amt(h.liquidationPrice)} ${L}`);
    // A lot the positions route states as matured counts as active, as on the card.
    const g = lidoLendMatured(h, p.borrow?.split?.state);
    if (h.split && borrows)
      lines.push(
        g
          ? `- **Collateral split (${at}):** active ${amt(g.active.n)}, dust ${amt(h.split.dust.n)} ${C}; ${LIDO_MATURED_LINE}`
          : `- **Collateral split (${at}):** active ${amt(h.split.active.n)}, activating ${amt(h.split.activating.n)}, dust ${amt(h.split.dust.n)} ${C}` +
              (h.split.unlockTime ? `; activating can become active from ${utc(h.split.unlockTime)}` : ""),
      );
    const cap = g ? g.capacity : h.capacity;
    const room = g ? g.roomToBorrow : h.roomToBorrow;
    if (cap && borrows)
      lines.push(
        `- **Borrow capacity (${at}):** ${amt(cap.n)} ${L}, from active collateral only` +
          ((g ? g.belowActivation : h.belowActivation)
            ? " (active collateral is under the activation threshold, so it backs nothing)"
            : "") +
          (room && h.debt.n > 0 ? `; room to borrow ${amt(room.n)} ${L}` : ""),
      );
    if (h.banned != null) lines.push(`- **Guardian strikes:** ${h.strikes ?? 0}${h.banned ? ", banned" : ""}`);
    if (h.debt.n > 0 && h.isNextToSettle != null)
      lines.push(
        `- **Settlement:** settlement LTV ${h.settlementLtv != null ? `${num(h.settlementLtv * 100, 1)}%` : "not set"}; ${h.isNextToSettle ? "next in the settlement queue" : "not next in the settlement queue"}`,
      );
    lines.push(
      `- **Market rates (${at}):** ${labelled("Borrow APY") ? "" : `Borrow APY ${num(mk.borrowApy * 100, 2)}%, `}${labelled("Supply APY") ? "" : `Supply APY ${num(mk.supplyApy * 100, 2)}%, `}utilization ${num(mk.utilization * 100, 1)}%, fee ${num(mk.fee * 100, 0)}%`,
    );
  }
  return lines.length > (page ? 2 : 1) ? [...lines, ""] : [];
}

export function lidoLendPositionToMarkdown(a: LidoLendMarkdownArgs): string {
  const { market: m, position: p, generatedAt, page } = a;
  const events = page?.rows ?? a.events;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const newerOut = a.cut === "newer";
  const head = exportPageHead(page, a.history, {
    // The CSV holds what the page holds.
    whole: !a.cut,
    ...(newerOut ? { among: " this page holds" } : {}),
  });
  const L = m.loan.symbol;
  const C = m.collateral.symbol;
  const live = a.live?.position && a.live.user === p.account ? a.live : null;
  const lines: string[] = [];
  lines.push(`# Lido Lend position — ${m.label} on Ethereum`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${utc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `All values are in the market's tokens (${L} lent against ${C}); Lido Lend states no dollar value. ` +
      `Balances are the Rails index's replay of the market's logs` +
      (live ? `; the figures marked "at block" are read from the chain at that block` : "") +
      `. Lido Lend is Lido's fork of Morpho Blue. Not financial advice.`,
  );
  lines.push("");
  // A drawn overview states the outcome.
  const status = drawn && p.status !== "open" ? "closed" : p.status;
  lines.push(`- **Status:** ${status[0].toUpperCase() + status.slice(1)}`);
  lines.push(`- **Market:** ${m.label} (id ${m.id})`);
  lines.push(`- **Account:** ${p.account}${p.isVault ? " (the market's lender vault, LidoLendERC4626)" : ""}`);
  lines.push(`- **LLTV:** ${num(m.lltv * 100, 1)}%`);
  lines.push(`- **Sides held:** ${p.sides.join(", ")}`);
  if (p.banned) lines.push(`- **Banned by the market's guardians.**`);
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn), ...(p.status === "open" ? figures(m, p, live, drawn) : []));
  else lines.push(...figures(m, p, live));

  const opened = markdownFirstTimestamp(events, a.history);
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${utc(opened)}`);
  if (p.lastTimestamp) lines.push(`- **Last activity:** ${utc(p.lastTimestamp)}`);
  // The count is the account's; the list holds the market's changes too.
  const markets = a.cut ? 0 : events.filter((e) => isLidoLendEvent(e) && e.context.data.side === "market").length;
  lines.push(
    `- **Events:** ${printCount(p.eventCount)}${page && markets ? `; the list below adds ${printCount(markets)} of the market's` : ""}`,
  );
  lines.push("");

  lines.push(...exportPageEvents(page));
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, a.history, { most: page?.most });
  // The heading's own words count the rows from the history's end.
  lines.push(
    newerOut
      ? `## Activity (${num(rows.length)} of ${num(a.history?.totalEvents ?? events.length)} events, oldest first; later events are not listed)`
      : heading,
  );
  lines.push("");
  if (rows.length === 0) {
    lines.push("_No transaction history available._");
    return lines.join("\n");
  }
  lines.push(`| # | Date | Action | Amount | Collateral after | Debt after | Supplied after |${txHead()}`);
  lines.push(`|---|------|--------|--------|------------------|------------|----------------|${txRule()}`);
  rows.forEach((e, i) => {
    if (!isLidoLendEvent(e)) return;
    const v = lidoLendView(e.context.data, m);
    const sym = v.moves === "collateral" || v.activation ? C : v.moves === "none" ? "" : L;
    const moved = `${amt(Math.abs(Number(v.assetsDelta)))} ${sym}`;
    const amount =
      // A share transfer moves no token, and its log may state no value.
      (v.moves === "none" && !v.activation) || (v.eventType.startsWith("vault_transfer") && !v.vaultAssets)
        ? ""
        : v.eventType === "liquidation"
          ? `${moved} seized / ${amt(Number(v.loanRepaid ?? 0))} ${L} repaid`
          : v.settle
            ? `${amt(Number(v.settle.seizedAssets))} ${C} taken / ${amt(Number(v.settle.borrowAssetsCanceled))} ${L} cancelled`
            : moved;
    const cell = (x: string | undefined) => (x != null ? amt(Number(x)) : "");
    // The activation steps attached to the action, as its card states them.
    const steps = (e.context.riders ?? []).map((r) => ` ${lidoLendRiderLine(lidoLendView(r.data, m), v.eventType)}`);
    lines.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${utc(e.timestamp)} | ${actionCell(e, `${LIDO_LEND_EVENT_LABEL[v.eventType]}${steps.length ? `.${steps.join("")}` : ""}`)} | ${amount} | ${cell(v.collateralAfter)} | ${cell(v.debtAfter)} | ${cell(v.suppliedAfter)} |${txTail(e)}`,
    );
  });
  lines.push("");
  lines.push(
    `_Collateral after counts active, activating and dust together. Debt and supplied after are shares at the market's totals at the row, interest included._`,
  );
  lines.push("");
  return lines.join("\n");
}
