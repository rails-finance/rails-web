// The spine column of a Liquity V2 event: the nodes the
// timeline's card draws, read by the card (liquity-event-card.tsx) and by the
// Trove page's first view, whose small timeline draws the same nodes.

import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import type { SpineColumnProps, SpineTokenRow, SpineWarningLeg } from "@/components/shared/spine-column";
import { isNoChangeAdjust, isSmallAdjust, REDIST_FLOOR } from "@/lib/liquity/trove-ops";
import { exactCollChange, exactDebtChange } from "@/lib/liquity/utils/interest-calculator";
import { soleFlowAddress } from "@/lib/shared/format-event";
import {
  collChangeProv,
  debtChangeProv,
  liquityRedistOnAdjust,
  rateAfterProv,
  LIQUITY_V2_GAS_ESCROW,
} from "@/lib/liquity/event-provenance";
import { L1_WORDS } from "@/lib/liquity/event-templates";
import {
  LIQUIDATION_LEFT_WORDS,
  LIQUIDATION_SURPLUS_WORD,
  liquityV2LiquidationSplit,
} from "@/lib/shared/trove-liquidation";

export type LiquitySpineEvent = BaseActivityEvent & {
  context: { protocol: "liquity-v2-troves"; data: LiquityContext };
};

/** The event's spine column: token rows for an owner's move, the warning
 *  legs of a redemption or a liquidation, the rate node of a rate change or
 *  a delegation, the custody plane or the no-change mark otherwise. */
export function liquitySpine(event: LiquitySpineEvent, isLast: boolean): SpineColumnProps {
  const ctx = event.context.data;
  const wallet = event.wallet;
  // Column 2 — Spine column with semantic icon modes
  const WARNING_ACTIONS = new Set(["redeemCollateral", "liquidate", "applyPendingDebt"]);
  const RATE_ACTIONS = new Set(["adjustTroveInterestRate", "setBatchManagerAnnualInterestRate"]);
  const DELEGATE_ACTIONS = new Set(["setInterestBatchManager", "removeFromBatch"]);
  const isWarning = WARNING_ACTIONS.has(ctx.operation);
  const isRateChange = RATE_ACTIONS.has(ctx.operation);
  const isDelegate = DELEGATE_ACTIONS.has(ctx.operation);

  const rateUp = isRateChange
    ? (ctx.stateAfter?.annualInterestRate ?? 0) >= (ctx.stateBefore?.annualInterestRate ?? 0)
    : false;
  const isJoin = isDelegate ? ctx.operation === "setInterestBatchManager" : false;
  // A rate change, a delegate's join and a leave draw the rate after on the
  // spine's flank, in a rate pill echoing the detail grid's rate receipt; the
  // timeline row's phone caption states it ("Rate 3.60%"). Before and after
  // stand in the opened card and the event page.
  // An opening's rate stands as a third node below its two legs, with no
  // prior rate to point an arrow from.
  const isOpen = ctx.operation === "openTrove" || ctx.operation === "openTroveAndJoinBatch";
  const rateAfter = ctx.stateAfter?.annualInterestRate ?? 0;
  const rateSpan: [number, number] | undefined =
    isOpen && rateAfter > 0
      ? [0, rateAfter]
      : (isRateChange || (isDelegate && rateAfter > 0)) && ctx.stateBefore && ctx.stateAfter
        ? [ctx.stateBefore.annualInterestRate, ctx.stateAfter.annualInterestRate]
        : undefined;
  const rateP = rateSpan ? rateAfterProv(ctx, { txHash: event.txHash, blockNumber: event.blockNumber }) : undefined;
  const rateFlank = {
    rateSpan,
    // The delegate's pink where the delegate set the rate; a leave's rate is
    // the owner's own.
    rateTone:
      isJoin || ctx.operation === "setBatchManagerAnnualInterestRate" || ctx.operation === "openTroveAndJoinBatch"
        ? ("delegate" as const)
        : undefined,
    rateProv: rateP ? { info: rateP.info, value: rateP.value, echo: true } : undefined,
  };

  const isRedemption = ctx.operation === "redeemCollateral";
  const isLiquidation = ctx.operation === "liquidate";
  // A redemption's or a liquidation's legs, drawn as nodes on the spine:
  // the collateral that left the Trove below the debt it cleared, a
  // liquidation's surplus for the owner on a leg of its own. The same
  // change receipts the header's figures trace.
  // A pending debt applied draws one leg: the debt the event added, on the
  // BOLD node in the caution tone, its figure on the flank.
  const warningLegs = (() => {
    const isPendingDebt = ctx.operation === "applyPendingDebt";
    if (!isRedemption && !isLiquidation && !isPendingDebt) return undefined;
    const coords = { txHash: event.txHash, blockNumber: event.blockNumber };
    const collCp = collChangeProv(ctx, coords);
    const debtCp = debtChangeProv(ctx, coords);
    const debtSym = ctx.assetType ?? "BOLD";
    const legs: SpineWarningLeg[] = [];
    if (isPendingDebt) {
      if (debtCp && Math.abs(debtCp.change) >= 0.01)
        legs.push({
          label: L1_WORDS.spine_debt_added,
          service: true,
          value: Math.abs(debtCp.change),
          symbol: debtSym,
          address: soleFlowAddress(event.flows, debtSym),
        });
      return legs;
    }
    const collLeg = (label: string, value: number, least = 0.01, more: Pick<SpineWarningLeg, "surplus"> = {}) => {
      if (value >= least)
        legs.push({
          label,
          direction: "left",
          value,
          symbol: ctx.collateralType,
          address: soleFlowAddress(event.flows, ctx.collateralType),
          ...more,
        });
    };
    const liq = liquityV2LiquidationSplit(ctx);
    if (liq) {
      collLeg(liq.state === "unread" ? LIQUIDATION_LEFT_WORDS : L1_WORDS.liquidated, liq.taken);
      collLeg(LIQUIDATION_SURPLUS_WORD, liq.surplus, 0.0001, { surplus: true });
    } else if (collCp) collLeg(L1_WORDS.reduced, Math.abs(collCp.change));
    if (debtCp && Math.abs(debtCp.change) >= 0.01)
      legs.push({
        label: L1_WORDS.cleared,
        value: Math.abs(debtCp.change),
        symbol: debtSym,
        address: soleFlowAddress(event.flows, debtSym),
      });
    return legs;
  })();

  // An owner's move: the collateral and BOLD it moved, as token rows, and on
  // the open and the close the gas compensation escrow.
  const tokenRows = (): SpineTokenRow[] => {
    const debtOp = ctx.troveOperation?.debtChangeFromOperation ?? 0;
    const collOp = ctx.troveOperation?.collChangeFromOperation ?? 0;
    const boldDir = debtOp < 0 ? ("right" as const) : ("left" as const);
    const collDir = collOp < 0 ? ("left" as const) : ("right" as const);
    // A close moves BOLD only when it repaid debt: closing a zombie a
    // redemption already cleared to zero returns collateral and nothing else.
    const closeRepaid =
      ctx.operation === "closeTrove" && (Math.abs(debtOp) >= 0.01 || (ctx.stateBefore?.debt ?? 0) >= 0.01);
    const showBold = closeRepaid || Math.abs(debtOp) >= 0.01 || !ctx.troveOperation;
    const showColl = ctx.operation === "closeTrove" || Math.abs(collOp) >= 0.01 || !ctx.troveOperation;
    const isActiveOp = ![
      "redeemCollateral",
      "liquidate",
      "applyPendingDebt",
      "adjustTroveInterestRate",
      "setBatchManagerAnnualInterestRate",
      "setInterestBatchManager",
      "removeFromBatch",
      "transferTrove",
    ].includes(ctx.operation);
    const collVal = isActiveOp ? Math.abs(collOp) : undefined;
    const debtVal = isActiveOp ? Math.abs(debtOp) : undefined;

    // The chip draws a mark from a contract address; a symbol alone only
    // gets it as far as the house lookup table. Liquity V2's branches and
    // BOLD are fixed, so both symbols are already in that table and no glyph
    // on this explorer is currently a letter — but the event's flows state
    // the contracts outright, and preferring the stated fact to the looked-up
    // one is the same reason the rest of these cards read from flows. The
    // helper answers only where a symbol appears on one flow alone.
    // The gas compensation escrow: the owner's WETH into the GasPool at the
    // open, back to the wallet at the close. Handed first, in the family's
    // order escrow, collateral, debt, so the spine's sort draws it beneath
    // the collateral (rails-ops reference/shared-event-card-spec.md, "Spine
    // order").
    const escrowDir = isOpen ? ("right" as const) : ctx.operation === "closeTrove" ? ("left" as const) : null;
    return [
      ...(escrowDir
        ? [
            {
              symbol: LIQUITY_V2_GAS_ESCROW.symbol,
              address: LIQUITY_V2_GAS_ESCROW.address,
              direction: escrowDir,
              verb: escrowDir === "right" ? L1_WORDS.spine_escrow_sent : L1_WORDS.spine_escrow_returned,
              value: LIQUITY_V2_GAS_ESCROW.amount,
              display: String(LIQUITY_V2_GAS_ESCROW.amount),
            },
          ]
        : []),
      ...(showColl
        ? [
            {
              symbol: ctx.collateralType,
              address: soleFlowAddress(event.flows, ctx.collateralType),
              direction: collDir,
              verb: collDir === "left" ? "withdrawn" : "added",
              value: collVal,
              side: "collateral" as const,
            },
          ]
        : []),
      ...(showBold
        ? [
            {
              symbol: "BOLD",
              address: soleFlowAddress(event.flows, "BOLD"),
              direction: boldDir,
              verb: boldDir === "left" ? "borrowed" : "repaid",
              value: debtVal,
              side: "debt" as const,
            },
          ]
        : []),
    ];
  };

  // A Trove transfer: the NFT changed hands, so the Trove's collateral and
  // debt at the transfer went with it. Each wears the custody badge, its
  // figure on the flank the owner's side moved by, out on a transfer sent and
  // in on one received (rails-ops decision 0045, "Ruled since"). The Figures
  // sheet's Collateral and Debt cells carry their receipts.
  const transferRows = ((): SpineTokenRow[] | undefined => {
    if (ctx.operation !== "transferTrove" || ctx.transfer?.transferType !== "transfer") return undefined;
    const coll = ctx.stateAfter?.coll ?? 0;
    const debt = ctx.stateAfter?.debt ?? 0;
    const sent = ctx.transfer.toAddress?.toLowerCase() !== wallet?.toLowerCase();
    const dir = sent ? ("left" as const) : ("right" as const);
    // Spoken on the phone spine, as the owner's legs below name theirs.
    const verb = sent ? "transferred out" : "transferred in";
    const debtSym = ctx.assetType ?? "BOLD";
    const rows: SpineTokenRow[] = [
      ...(coll > 0
        ? [
            {
              symbol: ctx.collateralType,
              address: soleFlowAddress(event.flows, ctx.collateralType),
              badge: "send" as const,
              direction: dir,
              value: coll,
              verb,
              side: "collateral" as const,
            },
          ]
        : []),
      ...(debt >= 0.01
        ? [
            {
              symbol: debtSym,
              address: soleFlowAddress(event.flows, debtSym),
              badge: "send" as const,
              direction: dir,
              value: debt,
              verb,
              side: "debt" as const,
            },
          ]
        : []),
    ];
    return rows.length > 0 ? rows : undefined;
  })();

  const runRows = ((): SpineTokenRow[] => {
    const small = isSmallAdjust(ctx);
    const collNet = small ? exactCollChange(ctx) : ctx.noChangeRun?.collNet;
    const debtNet = small ? exactDebtChange(ctx) : ctx.noChangeRun?.totalDebtChange;
    const row = (net: number, side: "collateral" | "debt", symbol: string, out: string, into: string) => ({
      symbol,
      address: soleFlowAddress(event.flows, symbol),
      direction: (side === "collateral") === net < 0 ? ("left" as const) : ("right" as const),
      verb: net < 0 ? out : into,
      value: Math.abs(net),
      side,
    });
    return [
      ...(collNet ? [row(collNet, "collateral", ctx.collateralType, "withdrawn", "gained")] : []),
      ...(debtNet ? [row(debtNet, "debt", ctx.assetType ?? "BOLD", "repaid", "borrowed")] : []),
    ];
  })();

  // An adjustment that moved nothing itself, on a Trove that took in debt or
  // collateral from another Trove's liquidation: what was taken in, on the
  // caution nodes interest applied draws. The owner sent it, so the row names
  // no other actor.
  const arrivalLegs = ((): SpineWarningLeg[] | undefined => {
    if (ctx.operation !== "adjustTrove" || isSmallAdjust(ctx) || ctx.noChangeRun || tokenRows().length > 0)
      return undefined;
    const redist = liquityRedistOnAdjust(ctx);
    if (!redist) return undefined;
    const leg = (value: number, symbol: string): SpineWarningLeg[] =>
      value > REDIST_FLOOR
        ? [
            {
              label: L1_WORDS.from_liquidation,
              service: true,
              value,
              symbol,
              address: soleFlowAddress(event.flows, symbol),
            },
          ]
        : [];
    return [...leg(redist.coll, ctx.collateralType), ...leg(redist.debt, ctx.assetType ?? "BOLD")];
  })();
  if (arrivalLegs?.length)
    return { icon: "warning", warningTone: "caution", warningLegs: arrivalLegs, actor: "owner", isLast };

  return isWarning
    ? // A redemption changes the Trove without the owner acting: caution
      // (color-grammar.md §5). Liquidation stays critical red.
      {
        icon: "warning",
        warningTone: ctx.operation === "liquidate" ? "critical" : "caution",
        warningLegs,
        isLast,
      }
    : isDelegate
      ? // Delegation reads as an external-party event via the pink +/- glyph
        // badge (color-grammar.md §4b); the spine line stays neutral.
        { icon: "delegate", iconDirection: isJoin ? "up" : "down", ...rateFlank, isLast }
      : isRateChange
        ? { icon: "rate-change", iconDirection: rateUp ? "up" : "down", ...rateFlank, isLast }
        : ctx.operation === "transferTrove"
          ? transferRows
            ? { tokens: transferRows, isLast }
            : // A mint, a burn or an empty Trove: the custody plane
              // (detail-page-anatomy.md, "The custody row").
              { icon: "custody", isLast }
          : isSmallAdjust(ctx) || (ctx.noChangeRun && !isNoChangeAdjust(ctx))
            ? // Small adjustments: the net each side moved, or the "not known"
              // glyph where the page cannot compare them.
              runRows.length
              ? { tokens: runRows, isLast }
              : { icon: "unknown", isLast }
            : isNoChangeAdjust(ctx)
              ? // Zero-delta touch: no flows to draw, but an empty spine slot
                // reads as a rendering hole — mark the event with the neutral
                // "nothing moved" glyph.
                { icon: "no-change", isLast }
              : { tokens: tokenRows(), ...(isOpen ? rateFlank : {}), isLast };
}
