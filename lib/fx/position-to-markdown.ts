// Serialize an f(x) V2 position + activity timeline into a plain-Markdown
// snapshot, suitable for pasting into an LLM ("here's my position — am I at
// risk?"). Sibling of lib/fluid/position-to-markdown.ts: Rails has already
// done the drift-resistant computation (the settled sweep — the pool's own
// getPosition / getPositionDebtRatio views at a named block), so the markdown
// carries those computed numbers rather than leaving an LLM to guess.
//
// f(x) is the protocol where a naive reader goes wrong in three specific ways,
// so the preamble and footnotes name each one outright:
//
//   1. EVENT REPLAY IS NOT CURRENT STATE. Funding, rebalances, redemptions,
//      pool-wide liquidations and other positions' bad debt move every
//      position with NO transaction of the owner's (chain-proven:
//      scripts/verify-fx-chain.mjs recovers a position's shares at two blocks
//      — identical shares, moved amounts). So the Σ of the timeline is what
//      the transactions add up to, history only; the gap against the pool's
//      own figure is what the pool moved, named part by part.
//   2. TWO COLLATERAL UNIT SYSTEMS. An operate's collateral delta is the
//      TOKEN as transferred (wstETH 18dp / WBTC 8dp); the settled amounts and
//      liquidation/rebalance figures are RATE-NORMALIZED 1e18 (stETH-
//      equivalent). They never mix or sum, and the table says which is which.
//   3. TICK-LEVEL ROWS ARE NOT THIS POSITION'S SLICE. A tickRebalance names
//      what the WHOLE TICK gave up. The position's own change is the pool's
//      getPosition read at the block before the row and at the row's block
//      (lib/fx/socialized-reads.tsx), stated on the row where the page has
//      the read; the lines under Collateral and Debt carry the lifetime total.
//
// Debt is fxUSD token units — fxUSD is not $1-pinned (chain-truth charter §S3
// forbids convenience pins), so it is never restated as USD. A PURE function
// of the data already in scope on the detail page — no fetching.

import { FX_NO_ANCHOR } from "@/lib/fx/price-notes";
import { fxPositionCollUsd } from "@/lib/fx/usd-receipt";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isFxEvent, type FxContext } from "@/lib/shared/types/event-shape";
import { fxEndedLiquidated } from "@/lib/fx/loans";
import type { FxPositionView } from "@/components/protocol/fx/fx-position-card";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import { FX_POOLS } from "@/lib/fx/asset-catalog";
import { fxDebtMove, type FxBefore } from "@/lib/fx/event-before";
import type { FxPoolMoved } from "@/lib/fx/pool-moved";
import { fxBlockChange } from "@/lib/fx/socialized-reads";
import type { FxNoTxParts } from "@/lib/fx/no-tx-parts";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  MARKDOWN_EVENT_ROWS,
  markdownTimelineSlice,
  markdownTotalEvents,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";
import { fxEventClauses } from "@/lib/fx/event-sentences";
import { fxEventTitle } from "@/lib/fx/explorer";
import type { FxHeldRead } from "@/lib/fx/use-event-state";
import { eventTitleWords } from "@/lib/shared/event-title";
import {
  EXPORT_SENTENCE_EVENTS,
  notesMarkdown,
  sentencesMarkdown,
  sentencesNote,
  type ExportedEvent,
} from "@/lib/shared/export-sentences";
import { clauseWords } from "@/lib/shared/sentence-words";
import { TERM_NOTES } from "@/lib/shared/term-notes";
import { printCount } from "@/lib/shared/plural";

export interface FxPositionMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  view: FxPositionView;
  /** The oracle's anchor leg at the settled block, as the card reads it; the
   *  collateral is stated at it, and without it has no dollar figure. */
  anchor?: { anchor: number; block: number } | null;
  /** Chronologically sorted (oldest → newest) f(x) event list. */
  events: BaseActivityEvent[];
  /** What the pool moved over the whole history with no transaction of the
   *  owner's (lib/fx/pool-moved.ts); null where it was not read. */
  moved?: FxPoolMoved | null;
  /** The position read at each rebalance, redemption and pool-wide
   *  liquidation row's block and the block before (the page's reads), where
   *  the page holds the whole history. */
  reads?: Record<string, FxStateAt> | null;
  /** What moved the debt without a transaction, part by part
   *  (lib/fx/no-tx-parts.ts). */
  parts?: FxNoTxParts | null;
  /** What the position held at the event before each event, by id
   *  (lib/fx/event-before.ts), as the page's cards read it. */
  before?: ReadonlyMap<string, FxBefore | "reading">;
  /** The page's words; absent, the export states its figures alone. */
  page?: FxExportPage;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
}

/** What the page says and holds at the press of the copy. */
export interface FxExportPage {
  url: string;
  /** The overview's lines, and the notes its marked words open (lib/shared/overview-markdown.ts). */
  overview: string[];
  /** Its notice and the text under its "More" (`underOverview`). */
  more: string[];
  notes: string[];
  /** Each row's read as the page holds it (`useFxHeldReads`). */
  held: (ctx: FxContext, blockNumber: number, txHash: string) => FxHeldRead;
  /** Rebalance rows sharing a block, by block. */
  blockPeers: ReadonlyMap<number, number>;
  /** The most rows its table lists; absent, `MARKDOWN_EVENT_ROWS`. */
  most?: number;
}

type FxEvent = BaseActivityEvent & { context: { protocol: "fx"; data: FxContext } };

const DUST = 1e-9;

/** A signed change in the pool's direction: negative = the pool took from the
 *  position. Dust renders as a dash. */
function changeCell(value: number, symbol: string): string {
  if (Math.abs(value) <= DUST) return "—";
  return `${value > 0 ? "+" : "−"}${amt(Math.abs(value))} ${symbol}`;
}

const dateSpan = (a: number, b: number): string => {
  const da = fmtUtc(a).slice(0, 10);
  const db = fmtUtc(b).slice(0, 10);
  return da === db ? da : `${da} – ${db}`;
};

export function fxPositionToMarkdown(args: FxPositionMarkdownArgs): string {
  const { view, events, generatedAt } = args;
  const moved = args.moved ?? null;
  const reads = args.reads ?? null;
  const parts = args.parts ?? null;
  const pool = FX_POOLS[view.pool];
  const colSym = view.normalizedSymbol;
  const tokenSym = pool.tokenSymbol;
  const settled = view.settled;
  // On the wstETH pool the normalized unit is a DIFFERENT asset-quantity
  // (stETH-equivalent, via the pool's rate). On the WBTC pool it is the same
  // quantity re-scaled 8dp → 18dp. Both are "not the token integer", but they
  // are not the same statement, and saying "normalized units, not WBTC" on
  // the WBTC pool would contradict itself.
  const rateDiffers = colSym !== tokenSym;
  const unitsNote = rateDiffers
    ? `collateral is RATE-NORMALIZED 1e18 (${colSym}-equivalent at the pool's own token rate), which is NOT the ${tokenSym} that was deposited — the timeline's collateral deltas are in ${tokenSym} token units and the two systems never mix or sum`
    : `collateral is RATE-NORMALIZED to 1e18 while the ${tokenSym} deposited is ${pool.tokenDecimals}dp — the same asset at a different scale, so the settled figures below and the timeline's ${tokenSym}-unit deltas are never summed against each other`;
  const lines: string[] = [];

  lines.push(`# f(x) V2 position #${view.positionId} (${tokenSym} pool)`);
  lines.push("");
  // A note that repeats a sentence of the page is left out where the page draws it.
  const drawn = args.page?.overview.length ? args.page.overview : null;
  const told = args.page ? eventSentences(events.filter(isFxEvent), args.history, args.page) : null;
  const said =
    told &&
    sentencesNote(
      told.events.length,
      Math.min(events.length, args.page?.most ?? MARKDOWN_EVENT_ROWS),
      markdownTotalEvents(events, args.history),
    );
  lines.push(
    `> Snapshot ${args.page ? `of [this Rails page](${args.page.url}) ` : ""}taken ${fmtUtc(generatedAt.getTime() / 1000)}.` +
      `${said ? ` ${said}` : ""} Not financial advice.`,
  );
  lines.push("");
  lines.push(
    `- **Position:** NFT #${view.positionId} — the pool contract is itself the ERC721; transferring it moves the whole position`,
  );
  lines.push(`- **Pool:** ${pool.address} (${tokenSym} collateral → ${colSym} normalized, debt in fxUSD)`);
  if (view.owner)
    lines.push(`- **Owner:** ${view.owner}${view.ownerIsContract ? " (a contract — a Safe or manager)" : ""}`);
  const statusWord =
    view.status === "unknown"
      ? "Unsettled (the sweep has not landed)"
      : view.status[0].toUpperCase() + view.status.slice(1);
  const liquidations = view.lastLoan?.liquidations ?? view.liquidationCount;
  const earlier = view.lastLoan?.before;
  lines.push(
    `- **Status:** ${statusWord}${fxEndedLiquidated(view) ? ` · has been liquidated${liquidations > 1 ? ` (${liquidations}×)` : ""}` : ""}`,
  );
  if (earlier && !drawn)
    lines.push(
      `- **Earlier loans on this NFT:** liquidated ${earlier.liquidations > 1 ? `${printCount(earlier.liquidations)}×` : "once"}${earlier.last != null ? `, ${earlier.liquidations > 1 ? "last " : ""}on ${fmtUtc(earlier.last)}` : ""}`,
    );
  // The tick only means something while the position still holds shares.
  if (view.lastTick != null && view.status === "open")
    lines.push(
      `- **Tick:** ${view.lastTick} — the tick its shares sat in at the last event; rebalances act on whole ticks`,
    );
  lines.push("");

  if (drawn) lines.push("## Overview", "", ...drawn, "", ...(args.page?.more ?? []));
  lines.push(
    "## What the figures cover",
    "",
    `- What the position holds now is the pool's figure, read at ${settled.block == null ? "the block the page names" : `block ${settled.block}`}. Funding is charged on collateral, ` +
      "and rebalances, redemptions, pool-wide liquidations and other positions' bad debt move the debt, all with no " +
      "transaction of the owner's. The timeline therefore does not add up to it.",
    `- Units: ${unitsNote}.`,
    "- Debt is in fxUSD, which is not pinned to $1, so it has no dollar figure here.",
    "",
  );

  // ── Settled position ──
  if (settled.colls == null && settled.debts == null) {
    lines.push(`## Position — the pool's figure pending`);
    lines.push("");
    lines.push(
      `- The settled sweep has not landed for this position, so its CURRENT collateral and debt are not stated here. ` +
        `Its transactions add up to ${amt(view.impliedDebt.amount)} fxUSD of debt — history only, and off by whatever ` +
        `the pool has moved since. It is deliberately not presented as the current figure.`,
    );
    lines.push("");
  } else {
    // Where the page draws its overview, that states the position.
    const stated: string[] = [];
    stated.push(`## Position (the pool's figure at block ${settled.block ?? "—"})`);
    stated.push("");
    // The page's sentence covers the last loan alone, which is the whole
    // history where there is one.
    const collDrift = drawn && !earlier ? null : collateralMovedLine(moved, colSym);
    const empty = (settled.colls ?? 0) <= 0 && (settled.debts ?? 0) <= 0;
    if (empty) {
      // Nothing left to value: pricing a zero balance would be noise, and the
      // reconciliation below is the whole story of how it emptied.
      stated.push(
        `- Both legs settle to **zero** — the position is ${fxEndedLiquidated(view) ? "empty after liquidation" : "closed on the pool's own books"}. Its history is below, and the reconciliation that follows is how it got here.`,
      );
      if (collDrift) stated.push(collDrift);
    } else {
      if (settled.colls != null) {
        // The card's figure: the shown product at the anchor leg (ui-jobs 743).
        const collUsd = settled.colls > 0 ? fxPositionCollUsd(view, args.anchor) : null;
        const valued =
          settled.colls <= 0
            ? ""
            : collUsd
              ? ` (worth ${usd(collUsd.usd)} at ${usd(collUsd.price)} per ${colSym} — the pool oracle's anchor leg, the price the LTV divides by, read at block ${args.anchor!.block})`
              : ` (${FX_NO_ANCHOR})`;
        stated.push(
          `- **Collateral:** ${amt(settled.colls)} ${colSym}${valued} — ${rateDiffers ? `normalized units, not the ${tokenSym} deposited` : `normalized to 18dp (the ${tokenSym} deposited is ${pool.tokenDecimals}dp)`}`,
        );
        if (collDrift) stated.push(collDrift);
      }
      if (settled.debts != null) {
        stated.push(
          settled.debts > 0
            ? `- **Debt:** ${amt(settled.debts)} fxUSD`
            : `- **Debt:** none — collateral-only; no LTV, no liquidation surface`,
        );
      }
    }
    if (!drawn && !empty && settled.debtRatio != null && (settled.debts ?? 0) > 0) {
      stated.push(
        `- **LTV:** ${num(settled.debtRatio * 100, 1)}% — the pool's OWN \`getPositionDebtRatio\`, the same math its ` +
          `liquidation path runs. It is judged at the oracle's ANCHOR price, the price the collateral's dollars above use.`,
      );
    }
    stated.push("");
    if (!drawn) lines.push(...stated);
    else if (collDrift) lines.push("## Position", "", collDrift, "");

    // ── Debt moved by the pool — f(x)'s unique lane ──
    if (settled.debts != null && view.activity.eventCount > 0) {
      lines.push(...debtMovedSection(view, settled.debts, parts));
    } else if (view.activity.eventCount === 0) {
      lines.push(
        `- **No indexed events:** this position was minted via a path that emits no \`Operate\`, so there is nothing to ` +
          `reconcile against — its state exists only in the pool's own figures above. An empty timeline is the truthful record here, not missing data.`,
      );
      lines.push("");
    }
  }

  // ── Lifetime ──
  if (view.activity.eventCount > 0) {
    // The summary's eventCount is the position's OWN emitted rows (operates +
    // liquidations). The table below carries more: derived tick-lineage rows
    // and ERC721 transfers. Two different counts, so name both rather than
    // print them side by side and let them look like a contradiction.
    const fx = events.filter(isFxEvent);
    const derived = fx.filter((e) => e.context.data.eventType === "tickRebalance").length;
    const transfers = fx.filter((e) => e.context.data.eventType === "transfer").length;
    const extras = [
      derived > 0 ? `${derived} derived tick-rebalance row${derived === 1 ? "" : "s"}` : null,
      transfers > 0 ? `${transfers} NFT transfer${transfers === 1 ? "" : "s"}` : null,
    ].filter(Boolean);
    lines.push("## Lifetime", "");
    if (view.activity.firstTs) lines.push(`- **First captured activity:** ${fmtUtc(view.activity.firstTs)}`);
    if (view.activity.lastTs) lines.push(`- **Last activity:** ${fmtUtc(view.activity.lastTs)}`);
    lines.push(
      `- **Own emitted events:** ${printCount(view.activity.eventCount)}${view.liquidationCount > 0 ? ` (${printCount(view.liquidationCount)} liquidation${view.liquidationCount === 1 ? "" : "s"})` : ""}` +
        (extras.length > 0
          ? ` — the ${printCount(fx.length)}-row timeline below also carries ${extras.join(" and ")}, which are not events this position emitted`
          : ""),
    );
    lines.push("");
  }

  if (told) lines.push(...sentencesMarkdown(told.events), ...notesMarkdown(told.notes, TERM_NOTES));
  lines.push(
    ...timelineTable(
      events.filter(isFxEvent),
      colSym,
      tokenSym,
      rateDiffers,
      args.history,
      reads,
      args.before,
      args.page != null,
      args.page?.most,
    ),
  );
  return lines.join("\n");
}

/** The newest events in the page's sentences, as the page holds their reads, and the notes their marked
 *  words and the overview's open. */
function eventSentences(
  events: FxEvent[],
  history: MarkdownHistoryScope | undefined,
  { held, blockPeers, notes: marked }: FxExportPage,
): { events: ExportedEvent[]; notes: Set<string> } {
  const { rows, firstIndex } = markdownTimelineSlice(events, history, { unit: "row" });
  const from = Math.max(0, rows.length - EXPORT_SENTENCE_EVENTS);
  const notes = new Set(marked);
  return {
    notes,
    events: rows.slice(from).map((e, i) => {
      const ctx = e.context.data;
      const read = held(ctx, e.blockNumber, e.txHash);
      const row = { ctx, txHash: e.txHash, blockNumber: e.blockNumber, blockPeers: blockPeers.get(e.blockNumber) };
      return {
        n: history?.numbers?.get(e.id) ?? firstIndex + from + i,
        timestamp: e.timestamp,
        title: eventTitleWords(fxEventTitle(e)),
        sentences: clauseWords(fxEventClauses(row, read), notes),
        notLoaded: !read.settled || read.partial === true,
      };
    }),
  };
}

/** The debt's lines: what the transactions add up to, the pool's own
 *  figure, and what moved the debt between them, part by part where the page
 *  has read each row's block, else the net. */
function debtMovedSection(view: FxPositionView, settledDebts: number, parts: FxNoTxParts | null): string[] {
  const out: string[] = [];
  const implied = view.impliedDebt.amount;
  const gap = view.socializedDebt ?? implied - settledDebts;
  out.push(`## Debt moved by the pool`);
  out.push("");
  if (implied < 0) {
    // The Σ has run BELOW zero: the timeline recorded more debt leaving than
    // it ever recorded arriving, because other positions' bad debt kept
    // raising this position's debt with no transaction and the repay and
    // liquidation rows cleared that too. A bare negative "debt" would read as
    // nonsense, so name what it is.
    out.push(
      `- **Its transactions add up to:** ${amt(implied)} fxUSD — Σ of this position's own event deltas, and it has run **negative**, ` +
        `which is not a debt: the timeline recorded more debt leaving than it ever recorded arriving. Other positions' bad debt ` +
        `kept adding to this position's debt with no transaction, and the repay and liquidation rows cleared that along with ` +
        `the borrowed principal. The overshoot is the measure of what the transactions never saw.`,
    );
  } else {
    out.push(`- **Its transactions add up to:** ${amt(implied)} fxUSD — Σ of this position's own event deltas`);
  }
  out.push(`- **The pool's own figure:** ${amt(settledDebts)} fxUSD`);
  if (Math.abs(gap) <= DUST) {
    out.push(
      `- **Moved by the pool:** nothing — the two agree, so no rebalance, redemption, liquidation or bad debt has touched ` +
        `this position's debt. Funding never shows here: it is charged on collateral (the line under Collateral above).`,
    );
    out.push("");
    return out;
  }
  if (parts && parts.badDebt > -0.0005) {
    const items: string[] = [];
    if (parts.rebalances && parts.rebalances.debt > 0.0005)
      items.push(
        `${amt(parts.rebalances.debt)} fxUSD cleared by ${parts.rebalances.rows === 1 ? "a rebalance" : `${parts.rebalances.rows} rebalances`} (${dateSpan(parts.rebalances.firstTs, parts.rebalances.lastTs)})`,
      );
    if (parts.redemptions && parts.redemptions.debt > 0.0005)
      items.push(
        `${amt(parts.redemptions.debt)} fxUSD by ${parts.redemptions.rows === 1 ? "a redemption" : `${parts.redemptions.rows} redemptions`} (${dateSpan(parts.redemptions.firstTs, parts.redemptions.lastTs)})`,
      );
    if (parts.poolLiquidations && parts.poolLiquidations.debt > 0.0005)
      items.push(
        `${amt(parts.poolLiquidations.debt)} fxUSD by a pool-wide liquidation that repaid ${amt(parts.poolLiquidations.poolRepaid ?? 0)} fxUSD across the pool and wrote off the rest (${dateSpan(parts.poolLiquidations.firstTs, parts.poolLiquidations.lastTs)})`,
      );
    if (parts.leftUnpaid > 0.0005)
      items.push(`${amt(parts.leftUnpaid)} fxUSD written off at this position's liquidation`);
    if (parts.badDebt > 0.0005) items.push(`+${amt(parts.badDebt)} fxUSD of other positions' bad debt`);
    out.push(`- **Moved by the pool:** ${amt(Math.abs(gap))} fxUSD ${gap >= 0 ? "cleared" : "added"}, in parts:`);
    for (const it of items) out.push(`  - ${it}`);
    out.push(
      `- Each part is the pool's own \`getPosition\` read at the block before the row and at the row's block, so it is this ` +
        `position's change and not the whole tick's; the bad debt is the remainder, added through the pool's debt index.`,
    );
  } else {
    out.push(
      `- **Moved by the pool:** ${amt(Math.abs(gap))} fxUSD ${gap >= 0 ? "cleared" : "added"} with no transaction of the owner's, net — ` +
        `${
          gap >= 0
            ? "rebalances, redemptions and liquidations cleared debt the transactions never recorded leaving"
            : "other positions' bad debt added to this position's debt beyond anything the transactions record"
        }. This is why the timeline cannot be replayed to a current figure.`,
    );
  }
  out.push("");
  return out;
}

/** What the pool took from the collateral with no transaction of the owner's;
 *  null where the position's history was not read. */
function collateralMovedLine(moved: FxPoolMoved | null, colSym: string): string | null {
  if (!moved) return null;
  if (moved.collateral <= DUST)
    return `- **Moved by the pool on collateral:** 0 ${colSym} over the position's whole history`;
  return (
    `- **Moved by the pool on collateral:** took ${amt(moved.collateral)} ${colSym} without a transaction of the owner's, over the position's whole history. ` +
    `Funding is charged on collateral through the pool's collateral index, never on debt: this line is where it shows, with what rebalances, redemptions and pool-wide liquidations took.`
  );
}

function timelineTable(
  events: BaseActivityEvent[],
  colSym: string,
  tokenSym: string,
  rateDiffers: boolean,
  history: MarkdownHistoryScope | undefined,
  reads: Record<string, FxStateAt> | null,
  before: FxPositionMarkdownArgs["before"],
  /** The export has said why the timeline does not add up to the position. */
  explained: boolean,
  most: number | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, history, { unit: "row", most });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    out.push("");
    return out;
  }
  const sign = (v: string | undefined) => {
    const n = Number(v ?? 0) || 0;
    return n === 0 ? "—" : `${n > 0 ? "+" : "−"}${amt(Math.abs(n))}`;
  };
  // A block holding several pool rows (rebalances, a pool-wide liquidation)
  // is read once; its change belongs to the block, so only the block's first
  // row here states it and the rest say so.
  const poolRowsPerBlock = new Map<number, number>();
  for (const e of rows) {
    if (!isFxEvent(e)) continue;
    const d = e.context.data;
    if (d.eventType === "tickRebalance" || (d.eventType === "liquidation" && d.poolWide))
      poolRowsPerBlock.set(e.blockNumber, (poolRowsPerBlock.get(e.blockNumber) ?? 0) + 1);
  }
  const statedBlocks = new Set<number>();
  // What moved the debt from the event before to this one's block, stated on
  // the block's first row: "0" for nothing, "—" where a side is not held.
  const movedBlocks = new Set<number>();
  const movedCell = (e: BaseActivityEvent): string => {
    if (!isFxEvent(e) || e.context.data.eventType === "transfer") return "";
    if (e.context.data.isOpen) return "";
    if (movedBlocks.has(e.blockNumber)) return "included above";
    movedBlocks.add(e.blockNumber);
    const from = before?.get(e.id);
    // The history's first event has none before it; without the page's readings
    // no row can say.
    if (from == null) return before ? "" : "—";
    if (from === "reading" || from.debt == null || from.debtNow == null) return "—";
    const m = fxDebtMove(from, from.debtNow);
    return m ? `${m.amount > 0 ? "+" : "−"}${amt(Math.abs(m.amount))}${m.key === "moved" ? "" : ` (${m.label})`}` : "0";
  };
  const ownChange = (e: BaseActivityEvent): { coll: string; debt: string } | null => {
    if (e.blockNumber == null) return null;
    const peers = poolRowsPerBlock.get(e.blockNumber) ?? 1;
    if (statedBlocks.has(e.blockNumber))
      return { coll: "this position included above", debt: "this position included above" };
    const change = fxBlockChange(reads, e.blockNumber);
    if (!change) return { coll: "this position not read", debt: "this position not read" };
    statedBlocks.add(e.blockNumber);
    const who = peers > 1 ? `this position, the block's ${peers} rows together` : "this position";
    return { coll: `${who} ${changeCell(change.coll, colSym)}`, debt: `${who} ${changeCell(change.debt, "fxUSD")}` };
  };
  // What the run took across the pool or the tick, named so beside the
  // position's own change (rails-ops ui-jobs 1243).
  const wholeRun = (e: BaseActivityEvent, d: FxContext, scope: "pool" | "tick") => {
    const took = Number(d.tickRebColls ?? "0") || 0;
    const repaid = Number(d.tickRebFxusdDebts ?? "0") || 0;
    const rate = rateDiffers ? reads?.[String(e.blockNumber)]?.rate : null;
    const converted = rate != null ? ` (${amt((took * Number(rate)) / 1e18)} ${colSym})` : "";
    return {
      coll: took > 0 ? `whole ${scope} −${amt(took)} ${tokenSym}${converted}` : null,
      debt: repaid > 0 ? `whole ${scope} repaid ${amt(repaid)}` : null,
    };
  };
  out.push(
    `| # | Date | Action | Collateral Δ | fxUSD Δ | Collateral after (${colSym}) | Debt after (fxUSD) | Moved since previous | Implied debt after |${txHead()}`,
  );
  out.push(
    `|---|------|--------|--------------|---------|-----------------------|--------------------|----------------------|--------------------|${txRule()}`,
  );
  rows.forEach((e, i) => {
    if (!isFxEvent(e)) return;
    const d = e.context.data;
    let action: string;
    let colD: string;
    let debtD = sign(d.debtDelta);
    // The running Σ only advances on the position's OWN emitted rows. Derived
    // tick rows and NFT transfers carry no meaningful figure — printing their
    // zero would read as the debt having gone to zero.
    let impliedCell = d.impliedDebtAfter != null ? amt(Number(d.impliedDebtAfter)) : "—";
    switch (d.eventType) {
      case "liquidation": {
        if (d.poolWide) {
          // A pool-wide Liquidate run: its amounts are the whole run's; the
          // position's own change first, where the page read the block.
          action = `Pool-wide liquidation (tick ${d.rebalancedTick}${d.emptiesPosition ? ", liquidated whole" : ""})`;
          const own = ownChange(e);
          const run = wholeRun(e, d, "pool");
          colD = [own?.coll, run.coll].filter(Boolean).join("; ") || "—";
          debtD = [own?.debt, run.debt].filter(Boolean).join("; ") || "—";
          impliedCell = "—";
          break;
        }
        // The collateral the liquidator received, in the token as transferred.
        action = "Liquidated";
        colD = d.liqColls && Number(d.liqColls) > 0 ? `−${amt(Number(d.liqColls))} ${tokenSym} to the liquidator` : "—";
        break;
      }
      case "tickRebalance": {
        // This position's own change first (the pool's getPosition at the
        // block before and at the block), then the TICK-level amounts — the
        // whole tick's clear, NOT this position's slice — with their scope
        // word, so a reader skimming the table cannot mistake them for an
        // own-position amount.
        const scope = d.poolWide ? "pool" : "tick";
        action = d.redemption
          ? `Redemption (took from tick ${d.rebalancedTick})`
          : d.poolWide
            ? `Pool-wide rebalance (moved tick ${d.rebalancedTick})`
            : `Tick ${d.rebalancedTick} rebalanced (whole tick)`;
        const own = ownChange(e);
        const run = wholeRun(e, d, scope);
        colD = [own?.coll, run.coll].filter(Boolean).join("; ") || "—";
        debtD = [own?.debt, run.debt].filter(Boolean).join("; ") || "—";
        impliedCell = "—";
        break;
      }
      case "transfer": {
        action = d.transferFrom && /^0x0+$/.test(d.transferFrom) ? "Mint (position NFT)" : "NFT transfer";
        colD = "—";
        debtD = "—";
        impliedCell = "—";
        break;
      }
      default: {
        action = d.isOpen ? "Open (operate)" : d.emptiesPosition ? "Operate (emptied the position)" : "Operate";
        colD = d.collDelta ? `${sign(d.collDelta)} ${tokenSym}` : "—";
      }
    }
    out.push(
      `| ${firstIndex + i} | ${fmtUtc(e.timestamp)} | ${actionCell(e, action)} | ${colD} | ${debtD} | ${d.collAfter != null ? amt(Number(d.collAfter)) : "—"} | ${d.debtAfter != null ? amt(Number(d.debtAfter)) : "—"} | ${movedCell(e)} | ${impliedCell} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    `_Collateral deltas on an **Operate** row are ${tokenSym} TOKEN units (as transferred), and so are the amounts named for ` +
      `the liquidator, the whole tick or the whole pool; "this position" amounts are RATE-NORMALIZED ${colSym} units${rateDiffers ? ` — a different quantity, via the pool's own token rate` : ` at 18dp rather than the token's own`}. ` +
      (explained
        ? ""
        : `The two systems never mix or sum — and neither reconciles against the settled ` +
          `collateral above, because funding moves collateral with no transaction at all. `) +
      `On a **rebalance**, **redemption** or ` +
      `**pool-wide liquidation** row, "this position …" is the pool's own getPosition at the block before the row and at ` +
      `the row's block — the position's own change; a block holding several such rows is read once and its first row ` +
      `states it. The "whole tick" and "whole pool" amounts beside it are what the WHOLE TICK or pool gave up, not this position's ` +
      `slice. "Collateral after" and "Debt after" are the pool's getPosition at the row's block; "Moved since ` +
      `previous" is what the pool moved on the debt between the event just before and this one, in fxUSD: a rise is ` +
      `other positions' bad debt where the row says so. "0" is no move; "—" means the page did not hold the debt ` +
      `on one side when this was copied; a block holding several rows states it on the first. "Implied debt after" is the running Σ of this position's own deltas._`,
  );
  out.push("");
  return out;
}
