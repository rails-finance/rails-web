"use client";

// Liquity V1 event head (chain-state tier) — the card's `head` slot (ui-jobs
// 309), drawn by the shared ChainTruthRow.
//
// The timeline's head (mode "row") is words (rails-ops decision 0045,
// TO-DO-ui-jobs 367): the past-participle kind and at most one clause
// (`liquityV1T1Words`). The figures are the spine's: the card draws the
// owner's legs as token rows and a redemption's or a liquidation's as warning
// legs (`liquityV1Legs`).
//
// The title mode, drawn on the event page where the Explanation has no first
// sentence, keeps the amounts: each side's signed change, after − before over
// two emitted absolutes (chain-derived), traced via <Prov>.

import { Fragment } from "react";
import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { ChainTruthDelta, ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import {
  collDeltaProv,
  debtDeltaProv,
  closeRepaidProv,
  liqSurplusProv,
  liqTakenProv,
  receivedProv,
  redemptionLegProv,
  redemptionLegVals,
  type LiquityV1Coords,
} from "@/lib/liquity-v1/event-provenance";
import {
  COLLATERAL_ADDRESS,
  COLLATERAL_SYMBOL,
  DEBT_SYMBOL,
  LIQUITY_V1_ADDRESSES,
} from "@/lib/liquity-v1/asset-catalog";
import {
  LIQUIDATION_SURPLUS_WORD,
  LIQUIDATION_DEBT_VERB,
  LIQUITY_V1_RESERVE,
  drawOf,
  lessReserveExact,
  liquidationSplit,
  type LiquityV1LiquidationSplit,
  type LiquityV1DrawRead,
  redemptionSplit,
  surplusValue,
} from "@/lib/liquity-v1/event-figures";
import { COLL_VERB, DEBT_VERB } from "@/lib/shared/liquity-fork-ops";
import type { SpineWarningLeg } from "@/components/shared/spine-column";
import { liquityV1T1Words, type LiquityV1T1Clause, type LiquityV1T1Options } from "@/lib/liquity-v1/head-words";
import { Prov } from "@/components/shared/provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { formatDate } from "@/lib/date";

/** Each side's signed change with its receipt, a redemption's legs debt
 *  first: the title's amounts, and the spine's warning legs. `surplusRaw`, the
 *  CollSurplusPool's credit once its read lands, sets a full redemption's ETH
 *  taken (`redemptionSplit`); `liq` divides a liquidation's ETH. */
function liquityV1Deltas(
  ctx: LiquityV1Context,
  coords: LiquityV1Coords,
  read?: LiquityV1DrawRead | null,
  surplusRaw?: string | null,
  liq: LiquityV1LiquidationSplit | null = liquidationSplit(ctx),
): ChainTruthDelta[] {
  const deltas: ChainTruthDelta[] = [];

  // A redemption borrows the V2 grammar, debt first: debt "Cleared", collateral
  // "Reduced", both in the caution orange, magnitudes only (the labels carry
  // direction); the spine draws them as its legs, collateral first.
  const isRedemption = ctx.eventType === "redemption";

  // Opens + owner adjusts get V2's per-axis grammar: each axis its own imperative
  // verb (Add/Withdraw ETH, Borrow/Repay LUSD) — the SAME classification the CSV
  // label uses (forkAdjustLabel), so the split can't disagree with the export. No
  // rate pill: V1 has no user-set rate, and that absence is the fact about V1.
  const isOpen = ctx.eventType === "openTrove";
  const isAdjust = ctx.eventType === "adjustTrove";
  const perAxis = isOpen || isAdjust;

  // A liquidation names what happened to each side: the ETH was seized, the
  // debt cleared, with a surplus set aside for the owner on a leg of its own.
  // A full redemption splits the collateral: the redeemer's
  // ETH is "Reduced", the rest moved to the CollSurplusPool for the owner.
  // A redemption's surplus is not a leg: the spine draws what the redeemer ordered, ETH
  // for LUSD, and the surplus the order left behind is the head's clause, the
  // sheet's Surplus row and the Explanation's (Miles, 20 Oct 2026).
  const isLiq = ctx.eventType === "liquidation";
  const split = redemptionSplit(ctx, surplusRaw);
  const coll = Number(ctx.collDelta) || 0;
  if (coll !== 0 && split?.full) {
    deltas.push({
      value: -split.ethToRedeemer,
      raw: split.ethToRedeemerExact ?? undefined,
      symbol: COLLATERAL_SYMBOL,
      address: COLLATERAL_ADDRESS,
      prov: redemptionLegProv(coords, "redeemer", redemptionLegVals(ctx, split)),
      label: "Reduced",
      tone: "caution",
    });
  } else if (liq) {
    const leg = { symbol: COLLATERAL_SYMBOL, address: COLLATERAL_ADDRESS, tone: "caution" as const };
    if (liq.taken > 0)
      deltas.push({
        ...leg,
        value: -liq.taken,
        raw: liq.takenExact,
        prov: liqTakenProv(coords, ctx, liq),
        label: liq.label,
      });
    if (liq.state === "split")
      deltas.push({
        ...leg,
        value: -liq.surplus,
        raw: liq.surplusExact,
        prov: liqSurplusProv(coords, liq.from),
        label: LIQUIDATION_SURPLUS_WORD,
      });
  } else if (coll !== 0)
    deltas.push({
      value: coll,
      raw: ctx.collDelta,
      symbol: COLLATERAL_SYMBOL,
      address: COLLATERAL_ADDRESS,
      // Operand values ride into the receipt: the emitted after, and the
      // previous event's value it was diffed against, as the row states them.
      prov: collDeltaProv(coords, {
        after: ctx.collAfter,
        before: ctx.collBefore,
      }),
      ...(isRedemption
        ? { label: "Reduced", tone: "caution" as const }
        : perAxis
          ? { label: coll > 0 ? COLL_VERB.add : COLL_VERB.withdraw, axisVerb: true }
          : {}),
    });

  const debt = Number(ctx.debtDelta) || 0;
  // A close takes the debt less the 200 LUSD reserve from the owner's wallet;
  // the GasPool burns the reserve.
  const isClose = ctx.eventType === "closeTrove";
  const draw = perAxis ? drawOf(ctx, read) : null;
  if (debt !== 0 && isClose) {
    const repaid = Math.max(0, Math.abs(debt) - LIQUITY_V1_RESERVE);
    deltas.push({
      value: -repaid,
      raw: lessReserveExact(ctx) ?? undefined,
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
      prov: closeRepaidProv(coords, ctx.debtBefore),
    });
  } else if (draw) {
    // An open or draw states what the owner received (the read's LUSD minted
    // once it lands, as the sheet and the notes do); the receipt names the
    // borrowing fee and, on an open, the 200 LUSD gas compensation.
    deltas.push({
      value: Number(draw.received),
      raw: draw.received,
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
      prov: receivedProv(coords, ctx, draw),
      label: DEBT_VERB.borrow,
      axisVerb: true,
    });
  } else if (debt !== 0)
    deltas.push({
      value: debt,
      raw: ctx.debtDelta,
      symbol: DEBT_SYMBOL,
      address: LIQUITY_V1_ADDRESSES.LUSD,
      prov: debtDeltaProv(coords, {
        after: ctx.debtAfter,
        before: ctx.debtBefore,
      }),
      ...(isRedemption
        ? { label: "Cleared", tone: "caution" as const }
        : isLiq
          ? { label: LIQUIDATION_DEBT_VERB, tone: "caution" as const }
          : perAxis
            ? { label: debt > 0 ? DEBT_VERB.borrow : DEBT_VERB.repay, axisVerb: true }
            : {}),
    });

  // A redemption names the debt first.
  if (isRedemption) deltas.sort((a, b) => Number(b.symbol === DEBT_SYMBOL) - Number(a.symbol === DEBT_SYMBOL));
  return deltas;
}

/** A redemption's or a liquidation's legs on the warning spine: the
 *  collateral below the debt. A full redemption's surplus is no leg; a
 *  liquidation's is. */
export function liquityV1Legs(
  ctx: LiquityV1Context,
  coords: LiquityV1Coords,
  surplusRaw?: string | null,
  liq?: LiquityV1LiquidationSplit | null,
): SpineWarningLeg[] {
  const rank = (d: ChainTruthDelta) => (d.symbol === DEBT_SYMBOL ? 1 : 0);
  return liquityV1Deltas(ctx, coords, null, surplusRaw, liq ?? undefined)
    .sort((a, b) => rank(a) - rank(b))
    .map((d) => ({
      label: d.label,
      value: Math.abs(d.value),
      symbol: d.symbol,
      address: d.address,
      direction: rank(d) ? ("right" as const) : ("left" as const),
      ...(d.label === LIQUIDATION_SURPLUS_WORD ? { surplus: true as const } : {}),
    }));
}

/** One clause of the head, drawn: words, or the full redemption's surplus
 *  with its receipt, the word green while it is still the owner's to claim
 *  (the forks' liquidation clause, `liquity-fork-event-header.tsx`). */
function clauseNode(c: LiquityV1T1Clause, ctx: LiquityV1Context, coords: LiquityV1Coords, surplusRaw?: string | null) {
  if ("text" in c) return <span key={c.text}>{c.text}</span>;
  // The clause stands only on a full redemption, which always has a split.
  const split = redemptionSplit(ctx, surplusRaw);
  if (!split) return null;
  // A fragment: the figure, the icon and the word sit as the clause's own
  // flex items, on one line.
  return (
    <Fragment key="surplus">
      <Prov
        info={redemptionLegProv(coords, "surplus", redemptionLegVals(ctx, split))}
        value={surplusValue(split)}
        symbol={c.symbol}
      >
        <span className="font-bold text-foreground">{c.surplus.toFixed(4)}</span>
      </Prov>
      <TokenChipIcon
        symbol={c.symbol}
        address={c.symbol === COLLATERAL_SYMBOL ? COLLATERAL_ADDRESS : undefined}
        size={16}
      />
      <span className={c.claimedAt === undefined ? "text-green-700 dark:text-green-400" : undefined}>
        {c.word}
        {c.claimedAt != null && <> {formatDate(c.claimedAt)}</>}
      </span>
    </Fragment>
  );
}

/** The head's spec: words in the timeline ("row"), the amounts on the event
 *  page's title ("title"). */
export function liquityV1HeadSpec(
  actionLabel: string,
  ctx: LiquityV1Context,
  coords: LiquityV1Coords,
  mode: "row" | "title" = "row",
  opts: LiquityV1T1Options & { read?: LiquityV1DrawRead | null; liq?: LiquityV1LiquidationSplit | null } = {},
): ChainTruthRowSpec {
  const isOpen = ctx.eventType === "openTrove";
  const isRedemption = ctx.eventType === "redemption";
  const critical = ctx.eventType === "liquidation";
  if (mode === "row") {
    const words = liquityV1T1Words(ctx, opts);
    return {
      sameBlock: {
        off: "No same-block place is stated for this family's events yet.",
        standard: "S104",
      },
      label: words.kind,
      status: isOpen ? "open" : ctx.eventType === "closeTrove" ? "close" : undefined,
      critical,
      labelOnSpine: isRedemption,
      clauses: words.clauses.map((c) => clauseNode(c, ctx, coords, opts.surplusRaw)),
      deltas: [],
    };
  }
  const deltas = liquityV1Deltas(ctx, coords, opts.read, opts.surplusRaw, opts.liq ?? undefined);
  const isAdjust = ctx.eventType === "adjustTrove";
  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: isOpen ? "Open" : isAdjust && deltas.length > 0 ? "" : actionLabel,
    status: isOpen ? "open" : undefined,
    critical,
    labelOnSpine: isRedemption,
    deltas,
  };
}
