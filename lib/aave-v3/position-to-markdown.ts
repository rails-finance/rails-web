// Serialize an Aave V3 pooled account's current state + activity timeline into
// a plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Mirrors lib/aave-v4/spoke-to-markdown.ts: Rails
// has already done the drift-resistant computation (health factor, liquidation
// read, oracle USD, the attribution-gated interest split), so the markdown
// carries those computed numbers rather than leaving an LLM to guess them.
//
// A PURE function of the data already in scope on the detail page — no
// fetching. The headline numbers reuse the same helpers the on-page card does
// (aaveV3LiquidationRead, computeAaveV3CardCaptions' output), so the export
// agrees with the card number-for-number. Numbers are emitted at full
// precision (no compact "60K" notation) because an LLM reasons better over
// exact values than over rounded display strings.

import type { CaptureSource } from "@/lib/shared/capture-source";
import { pastLineCopy } from "@/lib/aave-family/past-line";
import { laterEventLine } from "@/lib/aave-family/index-lag";
import { formatDate } from "@/lib/date";
import { NOT_LOADED_CELL, unreadToken } from "@/lib/shared/decimals-unread";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  peaksNotDrawn,
  statesAmount,
  tableRows,
  type ExportPage,
} from "@/lib/shared/export-page";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import type { AaveV3PositionView, AaveV3ReserveAmount } from "@/components/protocol/aave-v3/aave-v3-position-card";
import type { AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { aaveLtvLines } from "@/lib/shared/aave-ltv-lines";
import type { ChangeLogRead } from "@/lib/shared/change-log-read";
import type { AaveConfigLogAnswer } from "@/lib/aave-v3/config-changes";
import { debtLiquidationLine, protocolChangesSection } from "@/lib/aave-v3/markdown-sections";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import { aaveV3LiquidationRead, type AaveV3CardCaptions } from "./chain-truth-tower";
import { V3_HEAD_WORDS } from "./event-templates";
import { emodeRowTitle } from "./head-words";
import { aaveV3NotCollateral } from "./collateral-split";
import { AAVE_V3_SWAP_LABELS } from "./swap-kinds";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import {
  anchorMarketNotes,
  marketNoteHeadline,
  marketNoteReceiptLine,
  marketNoteRowAnnotation,
  marketNoteSentence,
  type MarketNote,
} from "@/lib/shared/market-note";
import { healthFactorText } from "@/lib/shared/health-factor-text";
import { printCount } from "@/lib/shared/plural";

export interface AaveV3PositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  wallet: string;
  /** Display name of the market Pool (Core / Prime / EtherFi; "Base" for a
   *  single-Pool deployment). */
  marketName: string;
  /** The protocol the title names — "Aave V3" by default; a fork that answers
   *  the same interface names itself ("Seamless"). */
  protocolName?: string;
  /** Where the figures came from. `index` (default): rails-server's captured
   *  history and scaled-balance reduction. `sweep`: the page's own live reads
   *  of the Pool at a named block, with the history swept from the Pool's
   *  logs for this request — the Base lenders. The preamble says which. */
  source?: CaptureSource;
  /** The card view the page renders (oracle prices merged). */
  view: AaveV3PositionView;
  /** The live Pool read (HF / LTV / rates); null while it streams in. */
  chain: AaveV3PositionChainResponse | null;
  /** The card's stat captions (interest / borrow rate); null when ungated. */
  captions: AaveV3CardCaptions | null;
  /** What an account past its liquidation line meets, as Learn more has it. */
  pastLine?: string | null;
  /** The sentence on the events other addresses sent, as Learn more has it. */
  senders?: string | null;
  /** Chronologically sorted (oldest → newest) event list. */
  events: BaseActivityEvent[];
  /** Market notes for this position — receipted facts about ONE reserve's own
   *  rate, on ONE side of it, observed between two of the position's own
   *  touches (lib/aave-v3/market-notes.ts). A note is NEVER an event: it is
   *  left out of every total here, the timeline table's row count and numbering
   *  are identical with and without them, and the CSV never carries one. */
  notes?: MarketNote[];
  /** This position's live notes — each held reserve's own rate read at the
   *  chain head against the last touch at which the account held that side.
   *  Never anchored (the later end is past every row's block) and never in the
   *  timeline table; listed alongside the historical notes in the "Market
   *  notes" section only. */
  liveNotes?: MarketNote[];
  /** The date of the earliest event the notes cover, in unix seconds, where
   *  they leave out older ones. */
  notesFrom?: number | null;
  /** The market's PoolConfigurator log, as the position chart's markers read
   *  it, for the "Protocol changes" section; absent where the market has none. */
  configLog?: ChangeLogRead<AaveConfigLogAnswer>;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** What the page says and holds at the press of the copy. */
  page?: ExportPage;
}

/** A page's copy carries its events' sentences too, so it lists no more than
 *  this many of the market's changes and of the notes, the newest. */
const PAGE_CHANGES = 20;
const PAGE_NOTES = 6;

/** Oracle USD for one side, with the card's strict per-total guard: null the
 *  moment any contributing reserve is unpriced (a partial total is never
 *  asserted). */
function sideUsd(view: AaveV3PositionView, reserves: AaveV3ReserveAmount[]): number | null {
  let sum = 0;
  let any = false;
  for (const r of reserves) {
    if (r.decimalsUnread) return null;
    if (r.amount <= 0) continue;
    const p = view.priceByAddress?.[r.address.toLowerCase()];
    if (typeof p !== "number" || p <= 0) return null;
    sum += r.amount * p;
    any = true;
  }
  return any ? sum : null;
}

function sideLines(view: AaveV3PositionView, reserves: AaveV3ReserveAmount[], label: string): string[] {
  const out: string[] = [];
  const total = sideUsd(view, reserves);
  const live = reserves.filter((r) => r.amount > 0 || r.decimalsUnread);
  if (live.length === 0) {
    out.push(`- **${label}:** ${view.figuresHeld ? "not read yet" : "none"}`);
    return out;
  }
  out.push(`- **${label}:** ${total != null ? usd(total) + " (on-chain oracle)" : "see per-reserve amounts"}`);
  for (const r of live) {
    if (r.decimalsUnread) {
      out.push(`  - ${r.symbol}: not loaded (the chain didn't answer for this token's decimals, ${r.address})`);
      continue;
    }
    const p = view.priceByAddress?.[r.address.toLowerCase()];
    const priced = typeof p === "number" && p > 0 ? ` (${usd(r.amount * p)})` : "";
    out.push(`  - ${r.symbol}: ${amt(r.amount)}${priced}`);
  }
  return out;
}

export function aaveV3PositionToMarkdown(args: AaveV3PositionMarkdownArgs): string {
  const { wallet, marketName, view, chain, captions, events, generatedAt, page } = args;
  // Where the page draws its overview, that states the position.
  const drawn = drawsOverview(page) ? page : null;
  const head = exportPageHead(page, args.history);
  // The Arbitrum store's rows replay the same way a sweep's do, over balances
  // read live from the tokens; only where the logs came from differs.
  const stored = args.source === "etherscan" || args.source === "tenderly" || args.source === "alchemy";
  const swept = args.source === "sweep" || stored;
  const protocolName = args.protocolName ?? "Aave V3";
  const lines: string[] = [];

  // "unread" (no state recorded, 0018) is not terminal: nothing is known.
  const terminal = view.status === "closed" || view.status === "liquidated";
  lines.push(`# ${protocolName} position — ${marketName} market`);
  lines.push("");
  lines.push(
    terminal
      ? `> Snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
          `The position is ${view.status} — no open balances remain. Balances below are each reserve's ` +
          (swept
            ? `PEAK principal (the largest running balance replayed from the wallet's own Pool events, ` +
              (stored
                ? `read from the Pool's logs from its first block, indexed by Rails's server; interest accrued between events is not included). `
                : `swept live from the Pool's logs from its first block; interest accrued between events is not included). `)
            : `PEAK balance (largest running scaled claim over every captured flow, aToken transfers ` +
              `included, valued at the index of the moment it stood — interest to then included). `) +
          `Not financial advice.`
      : `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
          (swept
            ? `Balances are read live from each reserve's own aToken / variable-debt token (balanceOf${chain ? ` at block ${chain.blockNumber}` : ""}), `
            : `Balances are the indexed scaled-balance reduction (equal to the aToken / variable-debt balanceOf), `) +
          `USD is the Pool's own on-chain oracle, and the health factor is the Pool's own getUserAccountData. ` +
          `Everything drifts as the market and position change. Not financial advice.`,
  );
  lines.push("");
  lines.push(
    `- **Status:** ${view.status === "unread" ? "Not loaded (no state recorded yet)" : view.status[0].toUpperCase() + view.status.slice(1)}`,
  );
  lines.push(`- **Wallet:** ${wallet}`);
  lines.push(...laterEventLine(view));
  lines.push(...pastLineCopy(args.pastLine));
  lines.push(`- **Market:** ${marketName} (one cross-collateralised account per wallet × market)`);
  // The overview tells of one.
  if (view.liquidationCount > (drawn ? 1 : 0)) lines.push(`- **Liquidations:** ${printCount(view.liquidationCount)}`);
  // The notes as the PAGE places them: anchored against this same event list,
  // so a note the timeline drops is absent here too, and the annotation below
  // lands on the row the note renders beside on screen.
  const anchoredNotes = anchorMarketNotes(args.notes ?? [], events, "asc");
  const allNotes = [...[...anchoredNotes.values()].flat(), ...(args.liveNotes ?? [])];
  const changesSection = protocolChangesSection(
    args.configLog,
    [...view.supplies, ...view.borrows, ...view.peakSupplies, ...view.peakBorrows],
    markdownFirstTimestamp(events, args.history),
    page && PAGE_CHANGES,
  );
  const notesLine = marketNotesLine(allNotes, args.notesFrom);
  if (notesLine) lines.push(notesLine);
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn));

  // ── Terminal account: the export mirrors the on-page terminal card — the
  // per-reserve PEAKS and the closure attribution, never the replay lane's
  // residual `supplies`/`borrows` (which the page does not render either) and
  // none of the live-read sections (HF / liquidation read / rates / LTV say
  // nothing about an exited account). ──
  if (terminal && drawn) {
    const since = view.peaksFrom != null ? `since it was last opened on ${fmtUtc(view.peaksFrom)}` : undefined;
    lines.push(...peaksNotDrawn(drawn, view.peakSupplies, view.peakBorrows, since));
  } else if (terminal) {
    const aaveEvts = events.filter(isAaveV3Event);
    const lastType = aaveEvts.length > 0 ? aaveEvts[aaveEvts.length - 1].context.data.eventType : null;
    lines.push("## Outcome");
    if (view.status === "liquidated") {
      lines.push(
        lastType === "liquidation"
          ? `- **Liquidated** — the record ends with the seizure; the final liquidation call emptied the position.`
          : `- **Liquidated** — liquidation seizures are in the record, but it was closed afterwards with no further liquidation.`,
      );
    } else {
      lines.push(
        view.liquidationCount > 0
          ? `- **Closed** — closed by its owner. Every liquidation in the record came before the account was last opened.`
          : `- **Closed** — closed with no liquidation in the record.`,
      );
    }
    lines.push("");
    lines.push(
      view.peaksFrom != null
        ? `## Peak balances (per reserve), since it was last opened on ${fmtUtc(view.peaksFrom)}`
        : "## Peak balances (per reserve)",
    );
    const peakLines = (label: string, reserves: AaveV3ReserveAmount[]) => {
      if (reserves.length === 0) {
        lines.push(`- **${label}:** none recorded`);
        return;
      }
      lines.push(`- **${label}:**`);
      for (const r of reserves) lines.push(`  - ${r.symbol}: ${r.decimalsUnread ? "not loaded" : amt(r.amount)}`);
    };
    peakLines("Supplied (peak)", view.peakSupplies);
    peakLines("Borrowed (peak)", view.peakBorrows);
    lines.push("");
  }
  if (terminal) {
    const openedT = markdownFirstTimestamp(events, args.history);
    const lastT = events[events.length - 1]?.timestamp;
    lines.push("## Lifetime");
    if (openedT) lines.push(`- **First ${swept && !stored ? "swept" : "captured"} activity:** ${fmtUtc(openedT)}`);
    if (lastT) lines.push(`- **Record closed:** ${fmtUtc(lastT)}`);
    lines.push(`- **Transactions (own, excludes liquidations):** ${printCount(view.txCount)}`);
    if (args.senders) lines.push(`- ${args.senders}`);
    lines.push("");
    lines.push(...changesSection);
    lines.push(...marketNotesSection(allNotes, page && PAGE_NOTES));
    lines.push(...exportPageEvents(page), ...timelineTable(events, args.history, anchoredNotes, page));
    return lines.join("\n");
  }

  // ── Headlines (agree with the on-page card number-for-number) ──
  if (drawn) lines.push(...besideOverview(args, drawn));
  else lines.push(...headlines(args));

  // ── Reserve rates (live Pool read) ──
  if (chain && !chain.chainStale && chain.reserves.some((r) => r.supplyApr != null || r.borrowApr != null)) {
    lines.push(`## Reserve rates (at block ${chain.blockNumber})`);
    lines.push("");
    lines.push("| Asset | Supply APR | Variable borrow APR | Utilization | Reserve factor |");
    lines.push("|-------|------------|---------------------|-------------|----------------|");
    for (const r of chain.reserves) {
      const pct = (v?: number) => (v != null ? num(v * 100, 2) + "%" : "—");
      lines.push(
        `| ${r.symbol} | ${pct(r.supplyApr)} | ${pct(r.borrowApr)} | ${pct(r.utilization)} | ${pct(r.reserveFactor)} |`,
      );
    }
    lines.push("");
  }

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First ${swept && !stored ? "swept" : "captured"} activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Transactions (own, excludes liquidations):** ${printCount(view.txCount)}`);
  if (args.senders) lines.push(`- ${args.senders}`);
  lines.push("");

  lines.push(...changesSection);
  lines.push(...marketNotesSection(allNotes, page && PAGE_NOTES));
  lines.push(...exportPageEvents(page), ...timelineTable(events, args.history, anchoredNotes, page));
  return lines.join("\n");
}

function supplyInterest(captions: AaveV3CardCaptions | null): string[] {
  const lines: string[] = [];
  if (captions?.supplyInterestUsd != null && captions.supplyInterestUsd >= 0.01) {
    lines.push(
      `  - incl. ${usd(captions.supplyInterestUsd)} interest earned${captions.supplyInterestSince != null ? ` since ${formatDate(captions.supplyInterestSince)}` : ""}, at today's price, counted from when the balance last started from zero`,
    );
  }
  return lines;
}

function debtInterest(captions: AaveV3CardCaptions | null): string[] {
  const lines: string[] = [];
  if (captions?.debtInterestUsd != null && captions.debtInterestUsd >= 0.01) {
    lines.push(
      `  - incl. ${usd(captions.debtInterestUsd)} interest charged${captions.debtInterestSince != null ? ` since ${formatDate(captions.debtInterestSince)}` : ""}, at today's price, counted from when the debt last started from zero`,
    );
  }
  return lines;
}

function borrowRate(captions: AaveV3CardCaptions | null): string[] {
  const lines: string[] = [];
  if (captions?.borrowRate) {
    lines.push(
      `- **Borrow rate:** ${num(captions.borrowRate.pct, 2)}% APR${captions.borrowRate.avg ? " (debt-USD-weighted average across the borrowed reserves)" : ""}`,
    );
  }
  return lines;
}

/** The open position as the card states it, where the page draws no overview. */
function headlines({ view, chain, captions }: AaveV3PositionMarkdownArgs): string[] {
  const lines = ["## Headlines"];
  // A read that found no debt has none; the indexed figure stands in only where there is no read.
  const hf = chain && !chain.chainStale ? chain.healthFactor : view.healthFactor;
  if (hf != null) {
    lines.push(`- **Health factor:** ${healthFactorText(hf)} (Aave liquidates at 1.0)`);
  }
  const read = aaveV3LiquidationRead(view, chain && !chain.chainStale ? aaveV3NotCollateral(chain) : null);
  if (read.single) {
    lines.push(
      `- **Liquidation price:** ${usd(read.single.liqPrice)} / ${read.single.symbol} ` +
        `(current oracle price ${usd(read.single.price)}${read.dropPct != null ? ` — a ${num(read.dropPct, 1)}% drop reaches liquidation` : ""})`,
    );
  } else if (read.sameAsset) {
    lines.push(
      `- **Liquidation price:** none — collateral and debt are both ${read.sameAsset.symbol}, so its price moves both sides alike; only interest moves the health factor`,
    );
  } else if (read.dropPct != null) {
    lines.push(
      `- **Liquidation buffer:** collateral can fall ${num(read.dropPct, 1)}% before the health factor reaches 1.0`,
    );
  }
  lines.push(...debtPrice(view, chain));
  lines.push(...sideLines(view, view.supplies, "Collateral"));
  lines.push(...supplyInterest(captions));
  lines.push(...sideLines(view, view.borrows, "Debt"));
  lines.push(...debtInterest(captions));
  lines.push(...borrowRate(captions));
  if (chain && !chain.chainStale) {
    lines.push(...aaveLtvLines(chain));
    if (chain.availableBorrowsUsd > 0) {
      lines.push(`- **Available to borrow:** ${usd(chain.availableBorrowsUsd)} more before the Max LTV`);
    }
  }
  lines.push("");
  return lines;
}

/** The liquidation price of the one asset owed. */
function debtPrice(view: AaveV3PositionView, chain: AaveV3PositionChainResponse | null): string[] {
  const read = aaveV3LiquidationRead(view, chain && !chain.chainStale ? aaveV3NotCollateral(chain) : null);
  if (read.borrowedCollateral !== false) return [];
  const line = debtLiquidationLine(view.healthFactor, view.borrows, view.priceByAddress);
  return line ? [line] : [];
}

/** An open position's figures that its page's overview does not state. */
function besideOverview({ view, chain, captions }: AaveV3PositionMarkdownArgs, page: ExportPage): string[] {
  const states = (label: string) => page.overview.some((line) => line.toLowerCase().includes(`${label}:**`));
  const side = (reserves: AaveV3ReserveAmount[], label: string, interest: string[]) => {
    const held = reserves.filter((r) => r.amount > 0 || r.decimalsUnread);
    const stated = held.length === 1 && !held[0].decimalsUnread && statesAmount(page, held[0]);
    if (held.length === 0) return [];
    return stated
      ? interest.length
        ? [`- **${label}:**`, ...interest]
        : []
      : [...sideLines(view, held, label), ...interest];
  };
  const read = chain && !chain.chainStale ? chain : null;
  const lines = [
    ...side(view.supplies, "Supplied", supplyInterest(captions)),
    ...side(view.borrows, "Borrowed", debtInterest(captions)),
    ...debtPrice(view, chain),
    ...(states("borrow rate") ? [] : borrowRate(captions)),
    ...(read ? aaveLtvLines(read) : []),
    ...(read && read.availableBorrowsUsd > 0 && !states("room to borrow")
      ? [`- **Available to borrow:** ${usd(read.availableBorrowsUsd)} more before the Max LTV`]
      : []),
  ];
  return lines.length ? ["## Balances and limits", "", ...lines, ""] : [];
}

/** The timeline table; exported for its unit test. */
export function timelineTable(
  events: BaseActivityEvent[],
  history: MarkdownHistoryScope | undefined,
  /** The notes anchored to a row here, keyed by that row's event id — they
   *  annotate the row's last cell and change nothing else: the numbering, the
   *  row count and every figure read as they would with no notes at all. */
  anchoredNotes: ReadonlyMap<string, MarketNote[]>,
  page?: ExportPage,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(page?.rows ?? events, history, { most: page?.most });
  out.push(heading);
  out.push("");
  const listed = tableRows(page, rows);
  if (listed.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  // No balance columns: the rows carry a replayed principal that leaves out
  // interest, and the exact balance at an event is read only when its card opens
  // (rails-ops TO-DO-ui-jobs §19).
  out.push(`| # | Date | Action | Asset | Amount |${txHead()}`);
  out.push(`|---|------|--------|-------|--------|${txRule()}`);
  listed.forEach((e, i) => {
    if (!isAaveV3Event(e)) return;
    const d = e.context.data;
    if (d.emodeSwitch) {
      const label = emodeRowTitle(d.emodeSwitch, V3_HEAD_WORDS);
      out.push(
        `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | — | — |${txTail(e)}`,
      );
      return;
    }
    const label =
      d.eventType === "transfer_in"
        ? "Transfer in"
        : d.eventType === "transfer_out"
          ? "Transfer out"
          : d.eventType === "bad_debt_written_off"
            ? "Debt written off"
            : d.swap
              ? AAVE_V3_SWAP_LABELS[d.swap.kind]
              : d.eventType[0].toUpperCase() + d.eventType.slice(1);
    const isLiq = d.eventType === "liquidation";
    // A swap row names both reserves, given → received; a liquidation's, the
    // collateral seized and the debt repaid.
    const asset = d.swap
      ? `${d.reserveSymbol ?? "—"} → ${d.swap.receivedSymbol ?? "—"}`
      : isLiq
        ? `${d.collateralSymbol ?? "—"} / ${d.reserveSymbol ?? "—"}`
        : (d.reserveSymbol ?? "—");
    const rawAmount = isLiq ? d.debtToCover : d.amount;
    // A figure in a token whose decimals did not load reads "not loaded".
    const fig = (v: string | undefined, token: string | undefined) =>
      v == null ? "—" : unreadToken(e, token) ? NOT_LOADED_CELL : amt(parseFloat(v));
    const given = d.reserve ?? d.reserveSymbol;
    const amount = d.swap
      ? `${fig(rawAmount, given)} → ${fig(d.swap.receivedAmount, d.swap.receivedAsset ?? d.swap.receivedSymbol)}`
      : isLiq
        ? `${fig(d.liquidatedCollateralAmount, d.collateralAsset ?? d.collateralSymbol)} seized / ${fig(rawAmount, given)} repaid`
        : fig(rawAmount, given);
    const noted = (anchoredNotes.get(e.id) ?? []).map(marketNoteRowAnnotation).join("; ");
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label, noted)} | ${asset} | ${amount} |${txTail(e, noted)}`,
    );
  });
  out.push("");
  return out;
}

/** One line stating that notes exist, and where to read them. Null when this
 *  position has none. */
function marketNotesLine(notes: MarketNote[], from: number | null | undefined): string | null {
  if (notes.length === 0) return null;
  const covers = from == null ? "" : `. They cover the events from ${formatDate(from)} on`;
  if (notes.length === 1) return `- **Market notes:** 1 — ${marketNoteHeadline(notes[0])} (see below)${covers}`;
  return (
    `- **Market notes:** ${printCount(notes.length)} — stretches where one reserve's own supply or borrow rate moved between ` +
    `two of this position's events, and the live readings since its newest one (see below)${covers}`
  );
}

/** The notes' own section: one paragraph each, with the two observations the
 *  fact was read from. Placed before the timeline table, like Liquity V2's and
 *  Polaris's. */
function marketNotesSection(all: MarketNote[], most = Infinity): string[] {
  if (all.length === 0) return [];
  const notes = all.slice(-most);
  const out: string[] = ["## Market notes", ""];
  out.push(
    "Each note is a receipted fact about ONE reserve this position holds, on ONE side of it, observed between two " +
      "of the position's events and stated between them — or between its last event and the chain head for " +
      "a live note. A V3-family account is one cross-collateralised account holding several reserves at once, and " +
      "each reserve carries a supply rate the account earns and a variable borrow rate it pays, so a note is per " +
      "reserve and per side rather than per position. A note is not an event: this snapshot's totals leave it out, " +
      "and the timeline table below reads as it would without any of them. The rate is on " +
      "neither of the position's rows — it is the reserve's own ReserveDataUpdated, and the two ends are found by " +
      "two different rules: the earlier is the last one at or before the position's own action, which the Pool " +
      "emits inside that transaction, so it is the rate that action left in force; the later is the last one " +
      "before the position's next event and NOT inside that event's transaction, so a move the position " +
      "itself caused there is never stated as the market's. A live note's later end is the Pool's getReserveData " +
      "read at the head. The interest figures hold the earlier event's balance fixed and move only the rate, " +
      "so they are what that balance came to be worth at each rate.",
  );
  out.push("");
  if (notes.length < all.length)
    out.push(`The newest ${printCount(notes.length)} of ${printCount(all.length)} notes are listed.`, "");
  for (const n of notes) {
    out.push(marketNoteSentence(n));
    out.push("");
    out.push(marketNoteReceiptLine(n));
    out.push("");
  }
  return out;
}
