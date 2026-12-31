// Serialize a Polaris CDP + activity timeline into a plain-Markdown snapshot,
// suitable for pasting into an LLM. Rails has already done the drift-resistant
// work (the CDP's own getters at head, the summed ledger), so the markdown
// carries those computed numbers rather than leaving an LLM to guess.
//
// UNITS ARE NATIVE and the header says so: pETH collateral, the market's
// stablecoin as debt; USD only where the protocol's own feed produced it, and
// every figure a SEPOLIA TESTNET figure. A PURE function of the data already
// in scope on the detail page — no fetching.

import {
  drawsOverview,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  eventNumber,
  type ExportPage,
} from "@/lib/shared/export-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { polarisEquity } from "@/lib/polaris/usd-receipt";
import { POLARIS_NO_LIVE } from "@/lib/polaris/price-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";
import type { PolarisPositionView } from "@/components/protocol/polaris/polaris-position-card";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import type { PolarisMarket } from "@/lib/polaris/asset-catalog";
import {
  POLARIS_LIQ_CONSTANTS,
  polarisLiquidationFigures,
  polarisValueFormat,
} from "@/components/protocol/polaris/polaris-liquidation-forensics";
import { crPct2, polarisCrAtEvent } from "@/lib/polaris/cr-at-event";
import { formatPolarisRatio } from "@/lib/polaris/ratio-format";
import { polarisDebtOwed, polarisLifetime, polarisPendingAtFeed, polarisPsmShareValue } from "@/lib/polaris/economics";
import { polarisPsmOutcomeSentence } from "@/lib/polaris/economics-explanation";
import {
  polarisSinceLabel,
  polarisSinceLastTouch,
  polarisSinceLastTouchSentence,
} from "@/lib/polaris/since-last-touch";
import { polarisAgainstHolding, againstHoldingText, isAgainstHoldingNone } from "@/lib/polaris/against-holding";
import { formatPeth } from "@/lib/polaris/figure-format";
import { markdownTimelineSlice } from "@/lib/shared/markdown-history";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  anchorMarketNotes,
  marketNoteHeadline,
  marketNoteReceiptLine,
  marketNoteRowAnnotation,
  marketNoteSentence,
  formatRatePercent,
  mergePsmGapRanges,
  RATE_STEP_MIN_PP,
  type MarketNote,
} from "@/lib/shared/market-note";
import { printCount } from "@/lib/shared/plural";

/** A medianiser figure at its last accepted price (ui-jobs 921). */
const LAST_ACCEPTED = ` (the medianiser's last accepted price; ${POLARIS_NO_LIVE})`;
export interface PolarisPositionMarkdownArgs {
  view: PolarisPositionView;
  /** The live per-CDP chain read; null (or stale) simply omits the live lines. */
  chain: PolarisChainResponse | null;
  /** Chronologically sorted (oldest → newest) event list. */
  events: BaseActivityEvent[];
  /** Market notes for this CDP — receipted facts about the market's own
   *  primary rate, observed between two of this CDP's own touches
   *  (lib/shared/market-note.ts). A note is NEVER an event: it is counted in
   *  no total here, the timeline table's row count and numbering are
   *  identical with and without them, and the CSV never carries one. */
  notes?: MarketNote[];
  /** This CDP's live note (lib/shared/market-note.ts's `liveRateStepNote`) —
   *  the market's primary rate read at the chain head, against this CDP's own
   *  last touch that carries one.
   *  Never anchored (the later end is the chain head, past every touch's
   *  block) and never in the timeline table; listed alongside the historical
   *  notes in the "Market notes" section only. */
  liveNotes?: MarketNote[];
  /** The head read is still in flight: the page offers the export as soon as
   *  the index answers, before the live read lands. */
  livePending?: boolean;
  /** The page's words for peg defence (`pegDefenceSays`), said once over the swaps' notes. */
  pegDefence?: string;
  /** What the page draws and holds, read at the press. */
  page?: ExportPage;
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
}

const pct = (f: number): string => `${num(f * 100, 2)}%`;
/** A figure of the live read, or the words where its call failed. */
const orNotRead = (f: number | null, text: (f: number) => string): string => (f == null ? "not read" : text(f));
/** A signed native amount, the real minus and an explicit plus. */
const sAmt = (n: number): string => `${n < 0 ? "−" : "+"}${amt(Math.abs(n))}`;
/** Two places always — a derived premium reads as a measurement, and never
 *  collapses into the round constant it is being checked against. */
const pct2 = (f: number): string => `${(f * 100).toFixed(2)}%`;

export function polarisPositionToMarkdown(d: PolarisDeployment, args: PolarisPositionMarkdownArgs): string {
  const { view, chain, events, generatedAt } = args;
  const live = chain && !chain.chainStale ? chain : null;
  const stable = view.stableSymbol;
  const head = exportPageHead(args.page, undefined);
  const drawn = drawsOverview(args.page) ? args.page : null;
  const lines: string[] = [];

  lines.push(`# Polaris (Sepolia testnet) ${stable} position #${view.cdpId}`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `SEPOLIA TESTNET: every figure here is a test figure — the tokens are test tokens and the prices come from ` +
      `the protocol's own testnet oracles. The position is an NFT in the ${stable} market; the holder is whoever ` +
      `holds the NFT. ALL UNITS ARE NATIVE: collateral in pETH (the protocol's own collateral token, bought with ETH from its bonding curve), debt in ` +
      `${stable}. Rates are algorithmic, set by the market. Interest accrues continuously ` +
      `and is written into the debt at each event; stability gains, reward pETH and the pro-rata peg stability module (PSM) shares are ` +
      `applied the same way. Not financial advice.`,
  );
  lines.push("");

  // The notes as the PAGE places them: anchored against this same event
  // list, so a note the timeline drops is absent here too, and the
  // annotation below lands on the row the note renders beside on screen.
  const anchoredNotes = anchorMarketNotes(args.notes ?? [], events, "asc");
  const noteList = [...anchoredNotes.values()].flat();
  const allNotes = [...noteList, ...(args.liveNotes ?? [])];

  lines.push(`- **Market:** ${stable}`);
  lines.push(`- **Position id:** ${stable} #${view.cdpId}`);
  if (view.owner) lines.push(`- **Holder:** ${view.owner}`);
  lines.push(`- **Status:** ${view.status[0].toUpperCase() + view.status.slice(1)}`);
  // The PSM's trades between touches (ui-jobs 402) are counted on their own
  // line; "Market notes" counts the rate's.
  const psmGaps = allNotes.filter((n) => n.kind === "psm-gap");
  const notesLine = marketNotesLine(allNotes.filter((n) => n.kind !== "psm-gap"));
  if (notesLine) lines.push(notesLine);
  if (psmGaps.length > 0)
    lines.push(
      `- **Gaps with PSM swaps:** ${printCount(psmGaps.length)} — each closed by an event that wrote this position's PSM share (see below)`,
    );
  lines.push("");

  if (drawn) lines.push(...exportPageOverview(drawn));
  else if (view.status !== "open") {
    if (view.peakColl > 0) lines.push(`- **Peak collateral:** ${amt(view.peakColl)} pETH`);
    if (view.peakDebt > 0) lines.push(`- **Peak debt:** ${amt(view.peakDebt)} ${stable}`);
    if (view.peakColl > 0 || view.peakDebt > 0) lines.push("");
  } else {
    lines.push(`## Position now`);
    lines.push("");
    lines.push(
      `- **Collateral:** ${amt(view.coll)} pETH${view.collUsd != null ? ` (≈ ${usd(view.collUsd)} by the protocol's own feed)` : ""}`,
    );
    lines.push(
      view.debt > 0
        ? `- **Debt:** ${amt(view.debt)} ${stable}`
        : polarisDebtOwed(view.debt) > 0
          ? `- **Debt:** Owed ${amt(polarisDebtOwed(view.debt))} ${stable} (below zero: the next event mints it to the holder)`
          : `- **Debt:** none${view.recordedDebt != null && view.recordedDebt > 0 ? ` (the pending legs clear the ${amt(view.recordedDebt)} ${stable} recorded at the last event)` : ""}`,
    );
    if (view.icr != null)
      lines.push(
        `- **Collateral ratio:** ${formatPolarisRatio(view.icr, 1, view.mcr != null && view.mcr > 0 ? view.mcr : undefined)}${view.mcr != null && view.mcr > 0 ? ` (minimum ${pct(view.mcr)})` : ""}`,
      );
    lines.push("");
  }

  if (live && view.status === "open") {
    lines.push(`## Live chain state (Sepolia block ${live.blockNumber})`);
    lines.push("");
    // The overview states the rate, its yearly cost, what is not recorded yet and the equity.
    if (!drawn)
      lines.push(
        `- **Interest rate in force:** ${orNotRead(live.interestRate, (r) => `${pct(r)} per year`)} (${orNotRead(live.primaryRate, pct)} primary + ${orNotRead(live.secondaryRate, pct)} safety)`,
      );
    // The same projection the card's Costs figure states, on the same base —
    // the RECORDED debt, which is what the contract accrues on. Naming the
    // base in the line itself is what stops a reader recomputing it against
    // the entire debt printed a few lines above and calling this wrong.
    if (!drawn && live.recordedDebt > 0 && live.interestRate != null)
      lines.push(
        `- **Interest cost at this rate:** ~${amt(live.recordedDebt * live.interestRate)} ${stable} per year, on the debt as recorded (recorded debt × rate)`,
      );
    // MCR is the minimum in every mode; DEFENSIVE_MODE_MCR gates opens only. A
    // ratio whose read failed is null and its clause is left out.
    const whole = (f: number): string => `${Number((f * 100).toFixed(1))}%`;
    const minimum = live.mcr != null && live.mcr > 0 ? ` — minimum ratio ${whole(live.mcr)}` : "";
    const opening =
      live.defensiveMcr != null && live.defensiveMcr > 0
        ? `, and a new position needs ${whole(live.defensiveMcr)} to open`
        : "";
    lines.push(
      `- **Market mode:** ${live.defensiveMode == null ? `not read${minimum}` : live.defensiveMode ? `defensive${minimum}; borrowing, withdrawing and closing with debt are blocked${opening}` : `normal${minimum}`}; reserve-to-debt ratio ${orNotRead(live.reserveToDebtRatio, (r) => num(r, 3))}`,
    );
    if (!drawn && live.accruedInterest > 0)
      lines.push(`- **Interest not recorded yet:** ${amt(live.accruedInterest)} ${stable}`);
    if (!drawn && live.accruedStables > 0)
      lines.push(
        `- **Stability gain not recorded yet:** ${amt(live.accruedStables)} ${stable} (credited against the debt at the next event)`,
      );
    if (!drawn && live.bcTokenGain > 0) lines.push(`- **Reward pETH not recorded yet:** ${amt(live.bcTokenGain)} pETH`);
    if (!drawn && (live.mintRedeemCollChange !== 0 || live.mintRedeemDebtChange !== 0))
      lines.push(
        `- **PSM share not recorded yet:** ${sAmt(live.mintRedeemCollChange)} pETH / ${sAmt(live.mintRedeemDebtChange)} ${stable}`,
      );
    const feed = live.price?.pethInDebt ?? null;
    if (!drawn && feed != null) {
      // The page's "Not recorded yet": the four legs above netted at the feed.
      const p = polarisPendingAtFeed(live, feed);
      if ([p.interest, p.stabilityGain, p.psm, p.reward].some((x) => x !== 0))
        lines.push(
          `- **Not recorded yet:** ${sAmt(p.total)} ${stable} at the feed (interest ${sAmt(p.interest)}, stability gain ${sAmt(p.stabilityGain)}, PSM share ${sAmt(p.psm)}, reward pETH ${sAmt(p.reward)}, each in ${stable})`,
        );
    }
    if (live.price) {
      lines.push(
        `- **pETH price (protocol feed):** ${orNotRead(feed, (f) => `${amt(f)} ${stable}`)} — bonding curve ${orNotRead(live.price.curve, (c) => `${num(c, 4)} ETH per pETH`)} × ETH/USD ${orNotRead(live.price.ethUsd, usd)}${live.price.ethState === "fallback" ? LAST_ACCEPTED : ""}${live.price.xauUsd != null ? ` ÷ XAU/USD ${usd(live.price.xauUsd)}${live.price.xauState === "fallback" ? LAST_ACCEPTED : ""}` : ""}`,
      );
      if (!drawn && live.entireColl > 0 && feed != null) {
        // The card's figure: from the shown rows (ui-jobs 743).
        // No price, no equity line.
        const equity = polarisEquity(d, {
          market: view.market,
          coll: live.entireColl,
          debt: live.entireDebt,
          pethInDebt: feed,
          block: live.blockNumber,
        })?.equity;
        if (equity != null)
          lines.push(
            `- **Equity at the feed:** ${amt(equity)} ${stable} (collateral × feed − debt; a debt below zero is owed to the holder and adds to it; a valuation at block ${live.blockNumber}, not a profit)`,
          );
      }
    }
    lines.push("");
  }

  // The live window's two causes — the same sentence the page's "Since its
  // last touch" row states ("Since its open" where the last touch is the
  // open), omitted wherever that row does not render, and under the overview,
  // whose equity states both.
  const sinceTouch = !drawn && live && events.length > 0 ? polarisSinceLastTouch(live, events) : null;
  if (sinceTouch) {
    lines.push(`## ${polarisSinceLabel(sinceTouch)}`);
    lines.push("");
    lines.push(polarisSinceLastTouchSentence(sinceTouch, stable));
    lines.push("");
  }

  if (!drawn?.overview.some((line) => line.startsWith("- **Against holding pETH:**")))
    lines.push(...againstHoldingSection(events, chain, stable, args.livePending === true));

  const lifetime = events.length > 0 ? polarisLifetime(events) : null;
  if (lifetime && lifetime.rows > 0) {
    lines.push("## Lifetime (summed from the position's own events)");
    lines.push("");
    lines.push(`- **Deposited / withdrawn:** ${amt(lifetime.deposited)} / ${amt(lifetime.withdrawn)} pETH`);
    lines.push(`- **Borrowed / repaid:** ${amt(lifetime.borrowed)} / ${amt(lifetime.repaid)} ${stable}`);
    lines.push(`- **Interest charged:** ${amt(lifetime.interestCharged)} ${stable}`);
    lines.push(`- **Stability gains since open:** ${amt(lifetime.stableGains)} ${stable}`);
    lines.push(`- **Reward pETH added:** ${amt(lifetime.rewardPeth)} pETH`);
    lines.push(
      `- **Net PSM shares:** +${amt(lifetime.collFromPsm)} / −${amt(lifetime.collToPsm)} pETH; +${amt(lifetime.debtFromPsm)} / −${amt(lifetime.debtToPsm)} ${stable}`,
    );
    if (lifetime.mintedToSettle > 0)
      lines.push(
        `- **Minted to the holder:** ${amt(lifetime.mintedToSettle)} ${stable}, where the debt had gone below zero (Σ \`_stablesMintedToEnsureZeroDebt\`)`,
      );
    if (!drawn && (lifetime.collLiquidated > 0 || lifetime.debtLiquidated > 0))
      lines.push(
        `- **Liquidated:** ${amt(lifetime.collLiquidated)} pETH taken, ${amt(lifetime.debtLiquidated)} ${stable} cleared`,
      );
    const psmOutcome = polarisPsmOutcomeSentence(lifetime, stable, live?.price?.pethInDebt ?? undefined);
    // The text under More carries it where the page draws its flows.
    const lead = psmOutcome?.split(" by ")[0];
    if (psmOutcome && !(lead && args.page?.more.some((line) => line.includes(lead))))
      lines.push(`- **PSM outcome at the feed:** ${psmOutcome}`);
    lines.push("");
    if (!drawn)
      lines.push(
        "The difference in each unit above is the realised outcome. Converting the two units into one figure " +
          "requires a price for each flow at its own block, which the feed series can supply once a basis is chosen.",
        "",
      );
  }

  const opened = events[0]?.timestamp;
  const last = events[events.length - 1]?.timestamp;
  lines.push("## Activity");
  if (opened) lines.push(`- **Opened:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  lines.push(`- **Events:** ${printCount(events.length)}`);
  lines.push("");

  lines.push(
    ...marketNotesSection(
      allNotes,
      missingRateNotes(events, chain, view.status === "open", args.notes ?? [], args.liveNotes ?? []),
      args.page != null,
      args.pegDefence,
    ),
  );
  lines.push(...liquidationForensicsSection(events, view.market, stable, drawn != null));
  lines.push(...exportPageEvents(args.page));
  lines.push(...timelineTable(events, stable, anchoredNotes, args.page));
  return lines.join("\n");
}

/** "Against holding pETH" (ui-jobs 695): the page's figure, its terms, and
 *  the feed and block it was valued at; where it is not stated, why. */
function againstHoldingSection(
  events: BaseActivityEvent[],
  chain: PolarisChainResponse | null,
  stable: string,
  livePending: boolean,
): string[] {
  const r = polarisAgainstHolding(events, chain);
  if (r == null) return [];
  const out = ["## Against holding pETH", ""];
  if (isAgainstHoldingNone(r)) {
    out.push(
      r.none === "live-read"
        ? livePending
          ? "The live read was still loading, so this snapshot carries no figure against holding pETH."
          : "The live read was unavailable, so this snapshot carries no figure against holding pETH."
        : "The index has not reached the position's latest event, so this snapshot carries no figure against holding pETH.",
      "",
    );
    return out;
  }
  const surplus = r.surplusClaimed + r.surplusOwed + r.surplusUnread;
  const became = [
    r.surplusClaimed > 0 ? "claimed" : null,
    r.surplusOwed > 0 ? "still to claim, counted as held" : null,
    r.surplusUnread > 0 ? "claim not read, counted as held" : null,
  ].filter((w) => w != null);
  out.push(
    `- **Against holding pETH:** ${againstHoldingText(r, formatPeth)}`,
    `- **Formula:** (collateral now + withdrawn + surplus − escrow lost − deposited) + (borrowed + settled − repaid − debt now) ÷ feed`,
    `- **Collateral now:** ${amt(r.collNow)} pETH${r.closed ? " (closed)" : ` (getCDPEntireColl at block ${r.feed.block})`}`,
    `- **Withdrawn / deposited:** ${amt(r.withdrawn)} / ${amt(r.deposited)} pETH`,
  );
  if (surplus > 0) out.push(`- **Liquidation surplus:** ${amt(surplus)} pETH (${became.join("; ")})`);
  if (r.escrowLost > 0)
    out.push(
      `- **Gas compensation escrow lost:** ${amt(r.escrowLost)} pETH (paid to the liquidator, the LiquidationGasComp log's _flatComp)`,
    );
  out.push(
    `- **Borrowed / repaid:** ${amt(r.borrowed)} / ${amt(r.repaid)} ${stable}`,
    ...(r.settled > 0 ? [`- **Minted to the holder:** ${amt(r.settled)} ${stable}, where a debt went below zero`] : []),
    `- **Debt now:** ${amt(r.debtNow)} ${stable}${r.closed ? " (closed)" : ` (getCDPEntireDebt at block ${r.feed.block}${r.debtNow < 0 ? ", below zero: the next event mints it to the holder" : ""})`}`,
    `- **Feed:** ${amt(r.feed.pethInDebt)} ${stable} per pETH (previewPrice() at block ${r.feed.block})`,
    `- **Terms:** ${sAmt(r.collTerm)} pETH on the collateral side, ${sAmt(r.debtTerm)} ${stable} on the debt side (${sAmt(r.debtTermPeth)} pETH at the feed)`,
    "",
    "Interest, stability gains, reward pETH and PSM shares are in the collateral and debt now. The gas compensation " +
      "escrow is held outside the collateral: a close returns it, and a liquidation pays it to the liquidator, so it " +
      "counts only on a liquidated position.",
    "",
  );
  return out;
}

/** The valued breakdown of every liquidation on this CDP — the same legs,
 *  premium and collateral ratio at fire the event card renders, so the export
 *  cannot lag the page. Empty on a CDP that was never liquidated, and on a
 *  liquidation whose block the oracle-at-block lane has not priced. */
function liquidationForensicsSection(
  events: BaseActivityEvent[],
  market: PolarisMarket,
  stable: string,
  /** The overview states what was seized and cleared. */
  drawn: boolean,
): string[] {
  const rows: string[] = [];
  const value = polarisValueFormat(market);
  for (const e of events) {
    if (!isPolarisEvent(e)) continue;
    const d = e.context.data;
    if (d.eventType !== "liquidate") continue;
    const f = polarisLiquidationFigures(d);
    if (!f) continue;
    const constant = POLARIS_LIQ_CONSTANTS[f.path];
    const peth = (v: string | undefined) => (v == null ? "not read" : `${amt(parseFloat(v))} pETH`);
    const holder = f.path === "sp" ? "Earn Pool" : "market's other positions";
    rows.push(`### Block ${e.blockNumber} — ${fmtUtc(e.timestamp)}`);
    rows.push("");
    if (!drawn) rows.push(`- **Collateral seized (entire):** ${peth(d.collLiquidated)}`);
    rows.push(
      `- **Collateral to the ${holder}:** ${f.leg == null ? "not read" : `${amt(f.leg)} pETH`} — the seized total less the owner's surplus (${peth(d.collSurplus)}) and the liquidator's collateral compensation (${peth(d.collateralComp)})`,
    );
    rows.push(`- **pETH price at that block:** ${value(f.priceInDebt)} ${stable} (the market's own feed)`);
    rows.push(
      `- **That leg valued at the block:** ${f.legValue == null ? "not read" : `${value(f.legValue)} ${stable}`}`,
    );
    if (!drawn) rows.push(`- **Debt cleared:** ${value(f.cleared)} ${stable} at face`);
    rows.push(
      `- **Premium:** ${f.premium == null ? "not read" : pct2(f.premium)} — the leg's value over the debt it cleared, minus one; the cdpManager's own \`${constant.fn}\` is ${constant.label}`,
    );
    rows.push(
      `- **Collateral ratio at liquidation:** ${pct2(f.icrAtFire)} — the ENTIRE seized collateral at the same price over the same debt, against the market's minimum of ${POLARIS_LIQ_CONSTANTS.mcr.label}`,
    );
    rows.push("");
  }
  if (rows.length === 0) return [];
  return [
    "## Liquidation",
    "",
    `Every figure below is in the market's own unit (${stable}), never dollars: the market prices pETH in its own ` +
      "stablecoin and nothing here converts it further. The collateral leg is valued at the market's own price feed " +
      "read at the liquidation's own block, and the debt is taken at the face the protocol's own collateral-ratio " +
      "math uses. The premium is measured on the leg the penalty applies to, not on the whole seized amount — the " +
      "whole amount over the same debt is the collateral ratio at the moment the liquidation fired, stated " +
      "separately.",
    "",
    ...rows,
  ];
}

/** One line stating that notes exist, and where to read them. Null when this
 *  CDP has none. */
function marketNotesLine(notes: MarketNote[]): string | null {
  if (notes.length === 0) return null;
  if (notes.length === 1) return `- **Market notes:** 1 — ${marketNoteHeadline(notes[0])} (see below)`;
  return `- **Market notes:** ${printCount(notes.length)} — stretches where the market's primary rate moved between two of this position's events, and the live reading since its last event (see below)`;
}

/** The notes' own section: one paragraph each, with the two touches (and, when
 *  observed, the PrimaryRateSet log) the fact was read from. Placed before the
 *  timeline table. */
function marketNotesSection(
  notes: MarketNote[],
  missing: string[],
  /** Under a page's copy a PSM note goes without its receipt, whose shares the table lists. */
  paged: boolean,
  pegDefence?: string,
): string[] {
  if (notes.length === 0 && missing.length === 0) return [];
  const out: string[] = ["## Market notes", ""];
  if (notes.length === 0) return [...out, ...missing.flatMap((l) => [l, ""])];
  out.push(
    "Each note is a receipted fact about the market this position borrows in, observed between two of the position's own " +
      "events and stated between them, or between its last event and the chain head for a live note. A note is " +
      "not an event: this snapshot's totals leave it out, and the timeline table below reads as it " +
      "would without any of them. The rate is not fetched for a historical note — every event on this position " +
      "already carries the market's primary rate in force at its block; a live note's later end is read from the " +
      "market's own contracts at the head. The derived figures hold the earlier event's debt fixed and move " +
      "only the rate, so the later one is what that debt came to cost. A note " +
      "leads with the rate at its later end — what the market charged by then — and consecutive stretches that " +
      "moved the rate the same way are stated as one note, from the first event to the last, with each step it " +
      "took in named on its receipt. PSM gaps that meet end to end are stated as one note the same way, " +
      (paged ? "and each listed event's share is in the timeline table." : "with each event's share on its receipt."),
  );
  out.push("");
  if (pegDefence && notes.some((n) => n.kind === "psm-gap")) out.push(pegDefence, "");
  // PSM gaps that meet end to end are stated once over their whole range
  // (ui-jobs 692), so a busy position's trades read as a few paragraphs.
  for (const n of mergePsmGapRanges(notes)) {
    out.push(marketNoteSentence(n));
    out.push("");
    if (!paged || n.kind !== "psm-gap") out.push(marketNoteReceiptLine(n), "");
  }
  for (const l of missing) out.push(l, "");
  return out;
}

/** Why a rate note the section could hold is not in it (ui-jobs 693): no
 *  touch carries the market's primary rate, the rate never moved enough
 *  between touches, or the live read did not answer or saw no move. The
 *  section states each instead of dropping out. */
function missingRateNotes(
  events: BaseActivityEvent[],
  chain: PolarisChainResponse | null,
  open: boolean,
  notes: readonly MarketNote[],
  liveNotes: readonly MarketNote[],
): string[] {
  const touches = events.filter(isPolarisEvent).filter((e) => e.context.data.eventType !== "transfer");
  const rated = touches.filter((e) => e.context.data.primaryRate != null);
  const out: string[] = [];
  if (touches.length > 0 && rated.length === 0)
    out.push(
      touches.length === 1
        ? "This position opened before the market set its first primary rate, so there is no rate at open."
        : "Every event on this position came before the market set its first primary rate, so no event carries a rate to compare.",
    );
  else if (rated.length === 1)
    out.push("Only one of this position's events carries the market's primary rate, so no two events can be compared.");
  else if (rated.length > 1 && !notes.some((n) => n.kind === "rate-step"))
    out.push(
      `Between this position's events the market's primary rate never moved by ${RATE_STEP_MIN_PP} percentage point or more.`,
    );
  if (!open) return out;
  // The page's live-note gate (position-view.tsx): a fresh head read of an
  // open position, with a price.
  const answered =
    chain != null && !chain.chainStale && chain.isOpen && chain.price != null && chain.primaryRate != null;
  if (!answered) out.push("The live read was unavailable, so this snapshot carries no live rate note.");
  else if (rated.length > 0 && !liveNotes.some((n) => n.kind === "rate-step"))
    out.push(
      `At the latest block ${chain.blockNumber.toLocaleString("en-US")} the market's primary rate is ` +
        `${formatRatePercent(chain.primaryRate as number)} per year, unchanged to two places since this position's last event.`,
    );
  return out;
}

function timelineTable(
  events: BaseActivityEvent[],
  stable: string,
  /** The notes anchored to a row here, keyed by that row's event id — they
   *  annotate the row's last cell and change nothing else: the numbering,
   *  the row count and every figure read as they would with no notes at
   *  all. */
  anchoredNotes: ReadonlyMap<string, MarketNote[]>,
  page: ExportPage | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice(events, undefined, {
    most: page?.most ?? events.length,
  });
  out.push(page ? heading : "## Timeline");
  out.push("");
  if (events.length === 0) {
    out.push("_No captured history yet — the indexed backend for this explorer is still being built._");
    return out;
  }
  out.push(
    `| # | Date | Action | Collateral after (pETH) | Debt after (${stable}) | Interest charged | PSM share (pETH / ${stable}) | PSM share at block price (${stable}) | Minted to the holder (${stable}) | pETH price at block (${stable}) | Collateral ratio at block |${txHead()}`,
  );
  out.push(
    `|---|------|--------|-------------------------|------------------------|------------------|-------------------------------|------------------------------------|----------------------|----------------------------------|---------------------------|${txRule()}`,
  );
  rows.forEach((e, i) => {
    if (!isPolarisEvent(e)) return;
    const d = e.context.data;
    // A liquidation names both sides beside the balances it left.
    const struck = page != null && d.eventType === "liquidate";
    const took = (v: string | undefined, unit: string, verb: string) =>
      !struck ? "" : v != null ? ` (${amt(parseFloat(v))} ${unit} ${verb})` : ` (${unit} ${verb}: not read)`;
    const coll = `${d.newColl != null ? amt(parseFloat(d.newColl)) : "—"}${took(d.collLiquidated, "pETH", "taken")}`;
    const debt = `${d.newDebt != null ? amt(parseFloat(d.newDebt)) : "—"}${took(d.debtLiquidated, stable, "cleared")}`;
    const interest = d.accruedInterest != null ? amt(parseFloat(d.accruedInterest)) : "—";
    // The CDP's settled pro-rata share of the market's PSM mints (+) and
    // redemptions (−) at this touch — signed, "—" when this touch carried
    // none.
    const mrColl = d.mintRedeemCollGain != null ? parseFloat(d.mintRedeemCollGain) : 0;
    const mrDebt = d.mintRedeemDebtGain != null ? parseFloat(d.mintRedeemDebtGain) : 0;
    const psm = mrColl !== 0 || mrDebt !== 0 ? `${sAmt(mrColl)} / ${sAmt(mrDebt)}` : "—";
    // The row face's one figure: the two legs netted at the row's price at
    // block, "—" with no share or no price.
    const psmNet =
      (mrColl !== 0 || mrDebt !== 0) && d.priceAtBlock != null
        ? sAmt(polarisPsmShareValue(mrColl, mrDebt, d.priceAtBlock.pethInDebt))
        : "—";
    // The oracle-at-block lane's feed price at this touch's own block — the
    // feed at the END of the block (§1 of the build plan), "—" unfilled.
    const priceAtBlock = d.priceAtBlock != null ? amt(d.priceAtBlock.pethInDebt) : "—";
    // The stables this touch minted to the holder (a debt below zero), "—"
    // where it minted none.
    const mintedN = d.stablesMintedToEnsureZeroDebt != null ? parseFloat(d.stablesMintedToEnsureZeroDebt) : 0;
    const minted = mintedN > 0 ? amt(mintedN) : "—";
    // The CDP's collateral ratio at this row: the resulting figures at that
    // same price, or the ratio at fire on a liquidation (the same figure the
    // Liquidation section states), "—" where the lane has no price or the
    // row leaves no debt. The same function the card reads.
    const cr = polarisCrAtEvent(d);
    const ratioAtBlock = cr ? crPct2(cr.pct) : "—";
    const noted = (anchoredNotes.get(e.id) ?? []).map(marketNoteRowAnnotation).join("; ");
    out.push(
      `| ${eventNumber(page, e, firstIndex + i)} | ${fmtUtc(e.timestamp)} | ${actionCell(e, e.actionLabel, noted)} | ${coll} | ${debt} | ${interest} | ${psm} | ${psmNet} | ${minted} | ${priceAtBlock} | ${ratioAtBlock} |${txTail(e, noted)}`,
    );
  });
  out.push("");
  out.push(
    "_Collateral after / Debt after are the position's resulting figures on each event, as the cdpManager emitted them. A transfer row moves custody only. A liquidation row's debt and collateral went to the Earn Pool or were redistributed. pETH price at block is the market's own price feed at the END of that block, from the oracle-at-block lane — not necessarily the price the row's own transaction saw. PSM share at block price is the pETH leg at that price less the debt leg, the one figure the row's face states. Minted to the holder is the CDPUpdated log's \`_stablesMintedToEnsureZeroDebt\`: where the debt had gone below zero, the event minted the difference to the holder (a Transfer from 0x0 in the same transaction) and wrote the debt at zero. Collateral ratio at block is the resulting collateral at that price over the resulting debt; on a liquidation row it is the ratio at the moment the liquidation fired, the entire seized collateral over the debt cleared; a row without a price, or without debt after it, carries none._",
  );
  out.push("");
  return out;
}
