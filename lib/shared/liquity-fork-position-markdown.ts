// Serialize an Ebisu / Asymmetry Trove + activity timeline into a
// plain-Markdown snapshot, suitable for pasting into an LLM ("here's my
// position — am I at risk?"). Sibling of lib/compound/position-to-markdown.ts,
// shared by both forks (the contract family is the same V2 architecture):
// Rails has already done the drift-resistant computation (the TroveManager's
// own getCurrentICR, the branch PriceFeed's price, the live entire debt/coll
// that redemptions shrink between events), so the markdown carries those
// computed numbers rather than leaving an LLM to guess. A PURE function of
// the data already in scope on the detail page — no fetching.

import { priceFallText } from "@/lib/shared/price-fall";
import { fmtLtv, liquityFamilyTerms } from "@/lib/liquity/ltv";
import { liquidatesAfterShutdown, type BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { forkLiquidationSplit } from "@/lib/shared/trove-liquidation";
import { shutdownDay } from "@/lib/shared/liquity-family-shutdown";
import { claimMarkdownLabel } from "@/lib/shared/liquity-coll-surplus-claim";
import { isCollSurplusClaimEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import { num, amt, usd, fmtUtc, actionCell, txHead, txRule, txTail } from "@/lib/shared/position-markdown";
import {
  drawsOverview,
  eventNumber,
  exportPageEvents,
  exportPageHead,
  exportPageOverview,
  type ExportPage,
} from "@/lib/shared/export-page";
import {
  markdownFirstTimestamp,
  markdownTimelineSlice,
  markdownTotalEvents,
  type MarkdownHistoryScope,
} from "@/lib/shared/markdown-history";

/** The card view both forks share (EbisuTroveView / AsymmetryTroveView are
 *  structural twins — this is the subset the serializer reads). */
export interface LiquityForkTroveViewLike {
  id: string;
  status: "open" | "closed" | "liquidated";
  collateralType: string;
  collateral: number;
  debt: number;
  /** Peak balances over the life (display units) — the terminal
   *  snapshot's headline (a closed Trove reads 0/0). */
  peakCollateral: number;
  peakDebt: number;
  interestRate: number;
  isBatched: boolean;
  lastActivityAt: number;
}

/** The fork event context subset the timeline table reads (EbisuContext /
 *  AsymmetryContext are structural twins). */
interface LiquityForkEventContextLike {
  eventType: string;
  collateralSymbol: string;
  collDelta: string;
  debtDelta: string;
  collAfter: string;
  debtAfter: string;
  collBefore: string;
  debtBefore: string;
  interestRate?: string;
  liquidation?: { collSurplus: string };
}

export interface LiquityForkTroveMarkdownArgs {
  /** What `events` covers, when the page drew a window over a longer history.
   *  Absent means `events` IS the whole history and answers for itself. */
  history?: MarkdownHistoryScope;
  /** Display name ("Ebisu" | "Asymmetry"). */
  protocolLabel: string;
  /** The fork's stablecoin ("ebUSD" | "USDaf"). */
  debtSymbol: string;
  view: LiquityForkTroveViewLike;
  /** The live chain read; null (or stale) simply omits the live risk lines. */
  chain: LiquityForkTroveChainResponse | null;
  /** Chronologically sorted (oldest → newest) fork event list. */
  events: (BaseActivityEvent & { context: { data: LiquityForkEventContextLike } })[];
  /** When the snapshot was taken (copy time) — passed in so the serializer
   *  stays pure. */
  generatedAt: Date;
  /** The branch's shutdown (ui-jobs 612): stated under Status, and the lines on
   *  liquidation, the queue and the branch ratio go. */
  shutdown?: BranchShutdownState | null;
  /** What the page says and holds at the press of the copy; absent on Basedollar's. */
  page?: ExportPage;
}

const pct = (f: number, d = 1) => `${num(f * 100, d)}%`;

type Live = LiquityForkTroveChainResponse;

/** What of the live debt is interest, and what came from liquidated neighbours; empty where there is none. */
const interestPart = (live: Live, view: LiquityForkTroveViewLike, debtSymbol: string): string[] =>
  live.accruedInterest > 0.01
    ? [
        `**${amt(live.accruedInterest)} ${debtSymbol}** is interest accrued at ${view.isBatched ? "its batch's" : "the trove's"} ${num(live.annualInterestRatePct, 2)}% annual rate`,
      ]
    : [];
const redistPart = (live: Live, coll: string, debtSymbol: string): string[] =>
  live.redistDebtGain > 0.01 || live.redistCollGain > 0
    ? [
        `${amt(live.redistCollGain)} ${coll} / ${amt(live.redistDebtGain)} ${debtSymbol}, pending until the Trove's next event`,
      ]
    : [];

const priceLine = (live: Live, coll: string): string[] =>
  live.priceUsd == null
    ? []
    : [
        `- **${coll} price:** ${usd(live.priceUsd)}, the branch's PriceFeed${live.priceStale ? " (lastGoodPrice; the live fetch failed on this read; it lags between user operations)" : " (fetchPrice simulated at head)"}`,
      ];

/** The branch's figures; on a shut-down branch, its pool alone. */
function branchLine(live: Live, shut: boolean, coll: string, debtSymbol: string, ltv: boolean): string[] {
  if (shut) return live.branchColl != null ? [`- **Pool now:** holds ${amt(live.branchColl)} ${coll}`] : [];
  if (live.branchTcr != null)
    return [
      ltv
        ? `- **Branch:** Total Collateral Ratio (TCR) ${pct(live.branchTcr, 0)} (${amt(live.branchDebt ?? 0)} ${debtSymbol} total debt); new borrowing gates below the ${pct(live.ccr, 0)} Critical Collateral Ratio (CCR), shutdown possible below ${pct(live.scr, 0)}`
        : `- **Branch:** ${pct(live.branchTcr, 0)} collateralised overall (${amt(live.branchDebt ?? 0)} ${debtSymbol} total debt); new borrowing gates below ${pct(live.ccr, 0)} (CCR), shutdown possible below ${pct(live.scr, 0)} (SCR)`,
    ];
  return live.branchDebt != null && live.branchDebt < 1
    ? [
        `- **Branch:** carries no ${debtSymbol} debt at present, so it has no ${ltv ? "TCR" : "branch-level collateral ratio"} to state`,
      ]
    : [];
}

/** What an open Trove's overview does not state of the live read. */
function besideOverview(
  live: Live,
  view: LiquityForkTroveViewLike,
  shut: BranchShutdownState | null,
  debtSymbol: string,
  t: ReturnType<typeof liquityFamilyTerms>,
): string[] {
  const coll = view.collateralType;
  return [
    `## Live read (at block ${live.blockNumber})`,
    "",
    `- **Collateral, to more places:** ${amt(live.entireColl)} ${coll}`,
    ...interestPart(live, view, debtSymbol).map((said) => `- **Within the debt:** ${said}`),
    ...redistPart(live, coll, debtSymbol).map((said) => `- **Included from liquidated neighbours:** ${said}`),
    ...priceLine(live, coll),
    ...(!shut || liquidatesAfterShutdown(shut)
      ? [
          t.ltv
            ? `- **The branch's Max LTV:** ${fmtLtv(100 / live.mcr, 2)} (1 ÷ its ${pct(live.mcr, 0)} MCR)`
            : `- **The branch's ${t.limitText}:** ${pct(live.mcr, 0)}`,
        ]
      : []),
    ...branchLine(live, shut != null, coll, debtSymbol, t.ltv),
    "",
  ];
}

export function liquityForkTroveToMarkdown(args: LiquityForkTroveMarkdownArgs): string {
  const { protocolLabel, debtSymbol, view, chain, events, generatedAt } = args;
  const live = chain && !chain.chainStale ? chain : null;
  const coll = view.collateralType;
  const shut = view.status === "open" ? (args.shutdown ?? null) : null;
  const drawn = drawsOverview(args.page) ? args.page : null;
  const head = exportPageHead(args.page, args.history);
  const lines: string[] = [];
  // The deployment's documented terms (decision 0065).
  const t = liquityFamilyTerms(protocolLabel);

  lines.push(`# ${protocolLabel} Trove (${coll} branch)`);
  lines.push("");
  lines.push(
    `> Point-in-time snapshot ${head.of}generated ${fmtUtc(generatedAt.getTime() / 1000)}. ${head.events}` +
      `Balances are the replayed TroveUpdated events upgraded to the branch contracts' live reads where taken ` +
      `(getLatestTroveData: entire debt/coll incl. accrued interest and pending redistribution; redemptions can ` +
      `shrink these between events), USD is the branch's PriceFeed (the price it liquidates and redeems with), ` +
      `${t.ltv ? "the LTV is 1 ÷ the TroveManager's getCurrentICR" : `the ${t.ratioText} is the TroveManager's getCurrentICR`}, and ${debtSymbol} debt is stated at its $1 ` +
      `redemption face (the protocol's mechanism). Everything drifts as the market and position change. ` +
      `Not financial advice.`,
  );
  lines.push("");
  lines.push(`- **Trove:** ${view.id} (${coll} branch)`);
  if (shut) {
    const rec = shut.record;
    lines.push(
      `- **Status:** Shut down on ${shutdownDay(shut.at)}` +
        (rec
          ? ` by the ${t.branch}'s ${rec.by} (transaction ${rec.shutdown.tx}, block ${rec.shutdown.block.toLocaleString("en-US")})`
          : ""),
    );
    if (rec?.withdrawal)
      lines.push(
        `- **Pool:** the ${rec.by} withdrew the pool's collateral on ${shutdownDay(rec.withdrawal.at)} (transaction ${rec.withdrawal.tx}, block ${rec.withdrawal.block.toLocaleString("en-US")})` +
          (rec.withdrawal.amount ? `: ${rec.withdrawal.amount} ${coll}` : ""),
      );
    if (rec?.reverts?.length) lines.push(`- **Owner operations:** ${rec.reverts.join(", ")} revert`);
    if (shut.disagree)
      lines.push(`- **Live read:** the branch's contracts now answer that it is live, against this record`);
  } else lines.push(`- **Status:** ${view.status[0].toUpperCase() + view.status.slice(1)}`);
  if (view.isBatched) lines.push(`- **Interest batch:** managed by a ${t.delegate} (debt derived from batch shares)`);
  lines.push("");

  if (drawn) {
    lines.push(...exportPageOverview(drawn));
    if (view.status === "open" && live) lines.push(...besideOverview(live, view, shut, debtSymbol, t));
  } else if (view.status !== "open") {
    // Terminal: the life ended at 0/0, so the snapshot states the OUTCOME
    // (the ending mechanism is exact on these forks: closed = the owner's
    // closeTrove, liquidated = the seizure — redemption cannot close a
    // V2-family Trove) and the life's highest recorded balances.
    const lastLiq = events.find((e) => e.context.data.eventType === "liquidate");
    lines.push(`## Outcome`);
    lines.push("");
    if (view.status === "liquidated") {
      const split = lastLiq ? forkLiquidationSplit(lastLiq.context.data as LiquityForkEventContextLike) : null;
      const lastColl =
        split?.state === "split"
          ? `seized ${amt(split.taken)} ${coll} of collateral, set ${amt(split.surplus)} ${coll} aside for the owner`
          : split?.state === "whole"
            ? `seized its last ${amt(split.taken)} ${coll} of collateral`
            : `took the last ${amt(Number(lastLiq?.context.data.collBefore) || 0)} ${coll} of collateral out of the Trove (how much was set aside for the owner was not read)`;
      lines.push(
        lastLiq
          ? `- This Trove life ended in liquidation: the final liquidate event ${lastColl} and cleared the ${amt(Number(lastLiq.context.data.debtBefore) || 0)} ${debtSymbol} it still owed.`
          : `- This Trove life ended in liquidation: the branch seized its remaining collateral and cleared its remaining debt in one whole-Trove seizure.`,
      );
    } else {
      lines.push(
        `- This Trove life was closed by its owner: the ${debtSymbol} debt repaid, the ${coll} collateral withdrawn, and the Trove's NFT burned at close.`,
      );
    }
    lines.push(`- No balances remain on this Trove.`);
    lines.push("");
    lines.push(`## Peak balances`);
    lines.push("");
    lines.push(`- **Peak collateral:** ${amt(view.peakCollateral)} ${coll}`);
    lines.push(`- **Peak debt:** ${amt(view.peakDebt)} ${debtSymbol}`);
    lines.push(`- Each peak is its own lifetime maximum, and the two can come from different moments.`);
    lines.push("");
  } else {
    lines.push(`## Position`);
    lines.push("");
    if (live) {
      const collUsd =
        live.priceUsd != null && !shut?.record?.withdrawal ? ` (${usd(live.entireColl * live.priceUsd)})` : "";
      lines.push(
        `- **Collateral:** ${amt(live.entireColl)} ${coll}${collUsd} (live entire collateral, pending redistribution included)`,
      );
      lines.push(
        `- **Debt:** ${amt(live.entireDebt)} ${debtSymbol} (${usd(live.entireDebt)} at the $1 redemption face; live entire debt)`,
      );
      lines.push(
        ...interestPart(live, view, debtSymbol).map((said) => `  - of which ${said}`),
        ...redistPart(live, coll, debtSymbol).map(
          (said) => `  - includes redistribution from liquidated neighbours: ${said}`,
        ),
      );
      // A batch member accrues at the manager's rate and cannot adjust it
      // per-trove (the entrypoint reverts on batch members) — "user-set,
      // adjustable any time" is only true of an unbatched trove.
      lines.push(
        `- **Interest rate:** ${num(live.annualInterestRatePct, 2)}% annual ${
          view.isBatched
            ? `(the batch's current rate, set by its ${t.delegate} for every member)`
            : shut
              ? "(user-set)"
              : "(user-set, adjustable any time)"
        }`,
      );
      lines.push("");
      lines.push(shut ? `## Live read (at block ${live.blockNumber})` : `## Live risk (at block ${live.blockNumber})`);
      lines.push("");
      lines.push(...priceLine(live, coll));
      const canLiquidate = !shut || liquidatesAfterShutdown(shut);
      if (live.icr != null && canLiquidate)
        lines.push(
          t.ltv
            ? `- **LTV:** ${num(100 / live.icr, 1)}% (1 ÷ the TroveManager's getCurrentICR) vs the branch's Max LTV ${fmtLtv(100 / live.mcr, 2)} (1 ÷ its ${pct(live.mcr, 0)} MCR)`
            : `- **${t.ratio}:** ${pct(live.icr)} (the TroveManager's getCurrentICR) vs the branch's ${t.limitText} ${pct(live.mcr, 0)}`,
        );
      if (live.liqPriceUsd != null && canLiquidate)
        lines.push(
          `- **Liquidation price:** ${usd(live.liqPriceUsd)} per ${coll} (${t.ltv ? "entire debt ÷ (entire collateral × Max LTV)" : "entire debt × MCR ÷ entire collateral"})` +
            (live.priceUsd != null && live.priceUsd > live.liqPriceUsd
              ? `, ${priceFallText(live.priceUsd, live.liqPriceUsd)} below the current price`
              : ""),
        );
      if (shut) {
        // No queued redemption and no branch ratio on a shut-down branch.
      } else if (live.status === "zombie") {
        lines.push(
          live.redeemedFirst
            ? `- **Redemption queue:** ${t.dormant === "Zombie" ? "Zombie" : `${t.dormant} (Zombie in the contracts)`}: a partial redemption left the Trove below the minimum debt; it is the branch's lastZombieTroveId, which the next redemption on this branch takes first`
            : live.entireDebt > 0 && live.redeemedFirst == null
              ? `- **Redemption queue:** ${t.dormant === "Zombie" ? "Zombie" : `${t.dormant} (Zombie in the contracts)`}: below the minimum debt, so outside the queue; the branch's lastZombieTroveId was not read, so whether the next redemption takes it is not known`
              : live.entireDebt > 0
                ? `- **Redemption queue:** ${t.dormant === "Zombie" ? "Zombie" : `${t.dormant} (Zombie in the contracts)`}: below the minimum debt and not the branch's lastZombieTroveId, so no redemption reaches it`
                : `- **Redemption queue:** ${t.dormant === "Zombie" ? "Zombie" : `${t.dormant} (Zombie in the contracts)`}: redemption cancelled all of its debt; it sits outside the queue with nothing left to redeem, and closing it returns its ${coll} to the owner`,
        );
      } else if (live.debtInFront != null) {
        lines.push(
          `- **Redemption queue (this branch):** ${amt(live.debtInFront)} ${debtSymbol} of debt is redeemed before this one (${live.trovesAhead ?? 0} trove${(live.trovesAhead ?? 0) === 1 ? "" : "s"}): the branch's last ${t.dormantNoun} (lastZombieTroveId) when it has debt, then the same or lower interest rates; redemptions take it at $1 face`,
        );
      } else if (live.status === "active" && live.entireDebt > 0) {
        lines.push("- **Redemption queue (this branch):** not read");
      }
      lines.push(...branchLine(live, shut != null, coll, debtSymbol, t.ltv));
      lines.push("");
    } else {
      // Index-only fallback: the replayed figures, basis stated.
      lines.push(
        `- **Collateral:** ${amt(view.collateral)} ${coll} (replayed from the last TroveUpdated event; the live read didn't land)`,
      );
      lines.push(`- **Debt:** ${amt(view.debt)} ${debtSymbol} (as last emitted; interest since then not included)`);
      lines.push(
        `- **Interest rate:** ${num(view.interestRate, 2)}% annual ${
          view.isBatched
            ? `(its batch's rate as of the trove's last event; the ${t.delegate} can have moved the batch since)`
            : "(user-set)"
        }`,
      );
      lines.push("");
    }
  }

  // ── Lifetime ──
  const opened = markdownFirstTimestamp(events, args.history);
  const last = (args.page?.rows ?? events).at(-1)?.timestamp;
  lines.push("## Lifetime");
  if (opened) lines.push(`- **First captured activity:** ${fmtUtc(opened)}`);
  if (last) lines.push(`- **Last activity:** ${fmtUtc(last)}`);
  const eventTotal = markdownTotalEvents(args.page?.rows ?? events, args.history);
  if (eventTotal != null) lines.push(`- **Events:** ${eventTotal.toLocaleString("en-US")}`);
  lines.push("");

  lines.push(...exportPageEvents(args.page));
  lines.push(...timelineTable(events, debtSymbol, args.history, args.page));
  return lines.join("\n");
}

function timelineTable(
  events: (BaseActivityEvent & { context: { data: LiquityForkEventContextLike } })[],
  debtSymbol: string,
  history: MarkdownHistoryScope | undefined,
  page: ExportPage | undefined,
): string[] {
  const out: string[] = [];
  const { rows, heading, firstIndex } = markdownTimelineSlice<BaseActivityEvent>(page?.rows ?? events, history, {
    most: page?.most,
  });
  out.push(heading);
  out.push("");
  if (rows.length === 0) {
    out.push("_No transaction history available._");
    return out;
  }
  out.push(`| # | Date | Action | Collateral Δ | ${debtSymbol} Δ | Debt after |${txHead()}`);
  out.push(`|---|------|--------|--------------|-----------------|------------|${txRule()}`);
  rows.forEach((e, i) => {
    const at = eventNumber(page, e, firstIndex + i);
    // The claim of a liquidation's surplus moves nothing in the Trove.
    if (isCollSurplusClaimEvent(e)) {
      out.push(
        `| ${at} | ${fmtUtc(e.timestamp)} | ${actionCell(e, claimMarkdownLabel(e.context.data))} | — | — | — |${txTail(e)}`,
      );
      return;
    }
    const d = (e as (typeof events)[number]).context.data;
    // The fork verbs, prettified: adjustTroveInterestRate → "Adjust trove interest rate".
    const label = (d.eventType[0].toUpperCase() + d.eventType.slice(1)).replace(/([A-Z])/g, " $1").trim();
    const sign = (v: string) => {
      const n = Number(v) || 0;
      return n === 0 ? "—" : `${n > 0 ? "+" : "−"}${amt(Math.abs(n))}`;
    };
    // A liquidation gives what it seized and what it set aside for the owner as two amounts.
    const struck = d.eventType === "liquidate";
    const liq = struck ? forkLiquidationSplit(d as LiquityForkEventContextLike) : null;
    const moved = `${liq ? sign(`-${liq.takenExact}`) : sign(d.collDelta)} ${d.collateralSymbol}`;
    const collCell = !struck
      ? moved
      : liq?.state === "split"
        ? `${moved} seized, ${sign(`-${liq.surplusExact}`)} set aside for the owner`
        : liq?.state === "whole"
          ? `${moved} seized`
          : `${moved} left the Trove; how much was set aside for the owner was not read`;
    out.push(
      `| ${at} | ${fmtUtc(e.timestamp)} | ${actionCell(e, label)} | ${collCell} | ${sign(d.debtDelta)}${struck ? " cleared" : ""} | ${amt(Number(d.debtAfter) || 0)} |${txTail(e)}`,
    );
  });
  out.push("");
  out.push(
    "_Deltas are chain-derived (after − before from the emitted absolutes); debt after is the TroveUpdated figure (batched troves: derived from batch shares). Interest accrued between events is real and lands in the next event's figures._",
  );
  out.push("");
  return out;
}
