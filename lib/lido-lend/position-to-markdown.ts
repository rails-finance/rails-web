// A Lido Lend position as a plain-Markdown snapshot, to paste into an LLM:
// the figures the card states (the index's balances, and the head read's
// LTV, liquidation price, borrow capacity and collateral split where the page
// has it), then the newest rows of the timeline. Lido Lend's sibling of
// lib/morpho/position-to-markdown.ts. Everything is in WETH: Lido Lend states
// no USD. A pure function of what the page holds.

import { factorText } from "@/lib/shared/format-compact";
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

export interface LidoLendMarkdownArgs {
  market: LidoLendMarket;
  position: LidoLendPositionSummary;
  /** The head read; null while it is out or where it failed. */
  live: LidoLendHeadResponse | null;
  /** Oldest first. */
  events: BaseActivityEvent[];
  /** Where `events` is a window over a longer history. */
  history?: MarkdownHistoryScope;
  generatedAt: Date;
}

const utc = (unix: number) => fmtUtc(unix);

export function lidoLendPositionToMarkdown(a: LidoLendMarkdownArgs): string {
  const { market: m, position: p, generatedAt } = a;
  const L = m.loan.symbol;
  const C = m.collateral.symbol;
  const live = a.live?.position && a.live.user === p.account ? a.live : null;
  const lines: string[] = [];
  lines.push(`# Lido Lend position — ${m.label} on Ethereum`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot generated ${utc(generatedAt.getTime() / 1000)}. ` +
      `All values are in the market's tokens (${L} lent against ${C}); Lido Lend states no dollar value. ` +
      `Balances are the Rails index's replay of the market's logs` +
      (live ? `; the figures marked "at block" are read from the chain at that block` : "") +
      `. Lido Lend is Lido's fork of Morpho Blue. Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Status:** ${p.status[0].toUpperCase() + p.status.slice(1)}`);
  lines.push(`- **Market:** ${m.label} (id ${m.id})`);
  lines.push(`- **Account:** ${p.account}${p.isVault ? " (the market's lender vault, LidoLendERC4626)" : ""}`);
  lines.push(`- **LLTV:** ${num(m.lltv * 100, 1)}%`);
  lines.push(`- **Sides held:** ${p.sides.join(", ")}`);
  if (p.banned) lines.push(`- **Banned by the market's guardians.**`);
  lines.push("");

  lines.push("## Headlines");
  const b = p.borrow;
  if (b) {
    lines.push(`- **Collateral:** ${amt(b.collateral.n)} ${C} (active, activating and dust together)`);
    if (b.debt) lines.push(`- **Debt:** ${amt(b.debt.n)} ${L}, interest included, at the index's totals`);
    if (b.badDebt) lines.push(`- **Bad debt left by a liquidation:** ${amt(b.badDebt.n)} ${L}`);
  }
  if (p.lend?.supplied) lines.push(`- **Supplied:** ${amt(p.lend.supplied.n)} ${L}, interest included`);
  if (p.vault) lines.push(`- **Vault shares:** ${amt(p.vault.shares.n)} of ${m.vault.name}`);
  if (live?.position) {
    const h = live.position;
    const mk = live.market;
    const at = `at block ${mk.blockNumber}`;
    lines.push(`- **Oracle price (${at}):** 1 ${C} = ${amt(mk.oraclePrice)} ${L} (${m.oracle.name})`);
    if (h.debt.n > 0) lines.push(`- **Debt (${at}):** ${amt(h.debt.n)} ${L}, interest accrued to the block`);
    if (h.ltv != null)
      lines.push(
        `- **LTV (${at}):** ${num(h.ltv * 100, 2)}% against all collateral, as the core's liquidation test counts it; liquidation at ${factorText(m.lltv)}`,
      );
    if (h.liquidationPrice != null)
      lines.push(`- **Liquidation price (${at}):** 1 ${C} = ${amt(h.liquidationPrice)} ${L}`);
    // A lot the positions route states as matured counts as active, as on the card.
    const g = lidoLendMatured(h, p.borrow?.split?.state);
    if (h.split)
      lines.push(
        g
          ? `- **Collateral split (${at}):** active ${amt(g.active.n)}, dust ${amt(h.split.dust.n)} ${C}; ${LIDO_MATURED_LINE}`
          : `- **Collateral split (${at}):** active ${amt(h.split.active.n)}, activating ${amt(h.split.activating.n)}, dust ${amt(h.split.dust.n)} ${C}` +
              (h.split.unlockTime ? `; activating can become active from ${utc(h.split.unlockTime)}` : ""),
      );
    const cap = g ? g.capacity : h.capacity;
    const room = g ? g.roomToBorrow : h.roomToBorrow;
    if (cap)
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
      `- **Market rates (${at}):** Borrow APY ${num(mk.borrowApy * 100, 2)}%, Supply APY ${num(mk.supplyApy * 100, 2)}%, utilization ${num(mk.utilization * 100, 1)}%, fee ${num(mk.fee * 100, 0)}%`,
    );
  }
  lines.push("");

  const opened = markdownFirstTimestamp(a.events, a.history);
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${utc(opened)}`);
  if (p.lastTimestamp) lines.push(`- **Last activity:** ${utc(p.lastTimestamp)}`);
  lines.push(`- **Events:** ${p.eventCount}`);
  lines.push("");

  const { rows, heading, firstIndex } = markdownTimelineSlice(a.events, a.history);
  lines.push(heading);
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
    const amount = v.moves === "none" && !v.activation ? "" : `${amt(Math.abs(Number(v.assetsDelta)))} ${sym}`;
    const cell = (x: string | undefined) => (x != null ? amt(Number(x)) : "");
    // The activation steps attached to the action, as its card states them.
    const steps = (e.context.riders ?? []).map((r) => ` ${lidoLendRiderLine(lidoLendView(r.data, m), v.eventType)}`);
    lines.push(
      `| ${firstIndex + i} | ${utc(e.timestamp)} | ${actionCell(e, `${LIDO_LEND_EVENT_LABEL[v.eventType]}${steps.length ? `.${steps.join("")}` : ""}`)} | ${amount} | ${cell(v.collateralAfter)} | ${cell(v.debtAfter)} | ${cell(v.suppliedAfter)} |${txTail(e)}`,
    );
  });
  lines.push("");
  lines.push(
    `_Collateral after counts active, activating and dust together. Debt and supplied after are shares at the market's totals at the row, interest included._`,
  );
  lines.push("");
  return lines.join("\n");
}
