"use client";

// Liquity V2's T2 (ui-jobs 309 step 4): the card's `cells` slot, typed, and
// its `notes` (the redeemer line). The shell draws the grid
// (components/shared/event-cells.tsx). The figures are the generator's
// (lib/liquity/event-prose.ts `liquityL2`); the receipts are built here.

import { collUsdAfterProv, debtFaceProv, priceNoteAt, productRow } from "@/components/protocol/liquity/read-after";
import { sheetOnRead } from "@/components/shared/sheet-on-read";
import { amountText, priceText, shownUsd } from "@/lib/shared/holder-usd-receipt";
import { exactDifference } from "@/lib/shared/shown-usd";
import { collSheetUsd } from "@/lib/liquity/sheet-usd";
import {
  LIQUIDATION_LEFT_WORDS,
  LIQUIDATION_SURPLUS_WORD,
  liquityV2LiquidationSplit,
} from "@/lib/shared/trove-liquidation";
import {
  DIFFERENCE_NOTE,
  differenceValue,
  exactAbs,
  formatExact,
  formatUsdValue,
  numberText,
} from "@/lib/utils/format";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { accrualNoun } from "@/lib/liquity/accrual";
import { approximateReceipt } from "@/lib/shared/figure-receipt";
import {
  exactCollAfter,
  exactCollChange,
  exactCollRedist,
  exactDebtAfter,
  exactDebtChange,
  exactDebtRedist,
} from "@/lib/liquity/utils/interest-calculator";
import { REDIST_FLOOR } from "@/lib/liquity/trove-ops";
import { fillText, liquityL1Label, wordsAround, type LiquityEventProse } from "@/lib/liquity/event-prose";
import { L1_WORDS, L2_WORDS, troveWords } from "@/lib/liquity/event-templates";
import { LinkedAddress } from "@/components/shared/linked-address";
import { formatRatio, useLiquityRatioColorClass } from "@/lib/shared/ratio-format";
import type { RatioMode } from "@/lib/shared/preferences";
import { fmtLtv, mcrInput, maxLtvInput, LTV_LIQUIDATION_PRICE_FORMULA } from "@/lib/liquity/ltv";
import { fmtDebt, fmtColl, fmtUsdWhole, fmtAccrued, fmtRate, fmtRateNum } from "@/lib/liquity/figure-format";
import {
  Prov,
  type ProvInput,
  type Provenance,
  type ProvVerify,
  type ReceiptNote,
} from "@/components/shared/provenance";
import { usdAt } from "@/components/shared/event-ledger";
import { usdShown } from "@/lib/shared/usd-display";
import { faceRows } from "@/lib/shared/flows-timeline-provenance";
import { boldEventLine } from "@/lib/liquity-v2/bold-event-price";
import type { EventCells, EventCellSpec, EventFigure } from "@/components/shared/event-cells";
import {
  streamVia,
  eventInputs,
  originSeg,
  scalingOf,
  collChangeProv,
  liquidationSurplusProv,
  liquidationTakenProv,
  rateAfterProv,
  upfrontFeeProv,
  TROVE_MANAGER,
  LIQUITY_V2_GAS_ESCROW,
  liquityGasEscrowProv,
} from "@/lib/liquity/event-provenance";
import { gasEscrowMove } from "@/lib/shared/liquity-gas-escrow";
import { gasEscrowNote } from "@/components/protocol/liquity-family/gas-escrow";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import { isLiquityEvent } from "@/lib/shared/types/activity";
import { liquityEventSafety } from "@/lib/liquity/event-safety";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { collChangeProv as collCpOf, debtChangeProv } from "@/lib/liquity/event-provenance";
import { SHEET_WORDS, sheetUsd, type EventSheet, type SheetRow, type SheetStat } from "@/components/shared/event-sheet";
import { changeText } from "@/components/shared/change-swap-value";
import { V2_EVENT_NOTES } from "@/lib/liquity-v2/event-notes";
import { redeemerEventHref } from "@/lib/liquity-v2/redeemer-routes";
import { useTxTroves } from "@/lib/liquity-v2/tx-troves";
import { centsParts, faceParts } from "@/lib/shared/sheet-usd-rows";
import { NO_FIGURE, noPriceWords } from "@/lib/shared/flows-sum";

const tmContractOf = (addr?: string) => ({ name: "TroveManager", address: addr });

// The grid's formats live in lib/liquity/figure-format.ts, shared with the T3
// explanation so an echoed figure reads the same in both.
const formatColl = fmtColl;
const formatUsd = fmtUsdWhole;

/** A figure with its receipt, where it has one. */
// Optional-prov wrapper — pass no prov → plain children. `value` threads the
// exact figure into the receipt key so other surfaces can echo it.
const P = ({ info, value, children }: { info?: Provenance; value?: string; children: React.ReactNode }) =>
  info ? (
    <Prov info={info} value={value}>
      {children}
    </Prov>
  ) : (
    <>{children}</>
  );

const fig = (text: EventFigure["text"], info?: Provenance, value?: string, n?: number): EventFigure => ({
  text,
  info,
  value,
  n,
});

/** T2's cells, or why the event has none; and its balance sheet (ui-jobs
 *  330), where the event carries the Trove's state. */
export function useLiquityCells({
  ctx,
  txHash,
  blockNumber,
  prose,
  previousEvent,
}: {
  /** The Trove's previous event: the sheet's carry-forward layer and the
   *  changes its Risk and Limits values swap to start there. */
  previousEvent?: BaseActivityEvent;
  ctx: LiquityContext;
  txHash: string;
  /** Block of the emitting event — threaded into the after-state provenance so
   *  the dock shows the concrete coordinates behind each decoded value. */
  blockNumber?: number;
  prose: LiquityEventProse;
}): { cells: EventCells; sheet?: EventSheet } {
  const crColor = useLiquityRatioColorClass();
  const { stateBefore, stateAfter, troveOperation, liquidation } = ctx;
  const l2 = prose.L2;

  if (!stateBefore || !stateAfter || !l2) return { cells: { none: "the event carries no Trove state" } };
  if (!l2.showGrid) return { cells: { none: "the event moves no figure of the Trove" } };
  const { accrual, batchFee } = l2;

  // The grid's figures: before rebuilt where the event logs only the after,
  // the ratio before at this event's price (lib/liquity/event-prose.ts `liquityL2`).
  const { isClose, isLiquidation, isRedemption } = l2;
  const collPrice = l2.price;
  const beforeDebt = l2.debt.before;
  const beforeColl = l2.coll.before;
  const beforeInterestRate = l2.rate.before;
  const beforeCollRatio = l2.cr.before;
  const afterCollInUsd = l2.coll.afterUsd;
  const beforeCollAtEventUsd = l2.coll.beforeUsd;
  const afterCollRatio = l2.cr.after;

  // ── Provenance ──────────────────────────────────────────────────────────────
  // The AFTER value is what this event records; the BEFORE value is the trove's
  // prior state — carried from the PREVIOUS transaction for a normal adjust, or
  // RECONSTRUCTED for events that only report the post-change state (redemption /
  // liquidation / close). So before and after get distinct provenance.
  const tm = TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()];
  const tmContract = tmContractOf(tm);
  const collSym = ctx.collateralType;
  const debtSym = ctx.assetType ?? "BOLD";
  // BOLD's market price at the event, a line in the debt's $1-face receipt
  // (ui-jobs 757); none where the row carries no boldPrice.
  const boldLine = boldEventLine(ctx.boldPrice, blockNumber)?.text;
  // Carries the concrete tx / block coordinates into the after-state provenance.
  const coords = { txHash, blockNumber };
  // Emitted log fields carry a real third-party proof: the tx's event logs.
  // Point the spine's verify at Etherscan (a link-out, never a live read on our
  // side) instead of the generic "rolls up" default the context asset triggers.
  const txVerify: ProvVerify | undefined = txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;
  // The per-event price is the on-chain oracle value at THIS event's block: the
  // indexer reads the Chainlink feeds + LST canonical rates at the event block
  // (getOraclePricesAtBlock) and applies Liquity's MIN/MAX-of-market-vs-
  // canonical math (calculateLiquityV2Prices). Every leaf is on-chain, so the
  // price — and the USD / ratio derived from it — is chain-derived. (On the
  // live-chain source lane collPrice is 0, so these
  // gate out rather than assert an unpriced figure.)
  const priceNote = priceNoteAt(collSym, blockNumber);
  const priceInput =
    collPrice > 0
      ? [
          {
            label: "price",
            value: formatUsd(collPrice),
            kind: "chain-derived" as const,
            pclass: "oracle" as const,
            note: priceNote,
          },
        ]
      : [];
  const opCollChange = troveOperation ? Math.abs(troveOperation.collChangeFromOperation) : 0;
  const opDebtChange = troveOperation ? Math.abs(troveOperation.debtChangeFromOperation) : 0;
  const redistributed = Math.max(0, exactDebtRedist(ctx));
  const waitingColl = isLiquidation ? Math.max(0, exactCollRedist(ctx)) : 0;
  const isCloseRecon = isClose && !!troveOperation && stateBefore.debt === 0 && stateBefore.coll === 0;

  // The collateral's delta toggle's `after − before` figure usually IS the
  // header's change figure — they part only when a redistribution share
  // wedges between them. When they agree to display precision (4dp), the
  // delta ECHOES the header's change receipt so the locator pulse reaches it;
  // else it keeps its derived after − before receipt. The Debt cell has
  // no toggle (ui-jobs 285).
  const collCp = collChangeProv(ctx, coords);
  const collDeltaEcho =
    collCp && Math.abs(Math.abs(l2.coll.after - beforeColl) - Math.abs(collCp.change)) < 0.00005 ? collCp : undefined;

  // A wallet-to-wallet transfer row's balances are the trove's state at its
  // previous event, and no log of this transaction states them, so the
  // receipt names the previous event's log and links no transaction. A mint
  // or a burn rides the open's or the close's transaction, whose logs do.
  const carried = ctx.operation === "transferTrove" && ctx.transfer?.transferType === "transfer";
  const carriedProv = (what: string, field: string, asset: string, words: ReceiptNote): Provenance => ({
    words,
    kind: "chain",
    pclass: "indexed",
    summary: `${what} the trove held at its previous event, carried to this row. The TroveNFT's Transfer log in this transaction moves the trove and none of its balances.`,
    contract: tmContract,
    via: `${streamVia()} · the trove's previous event · TroveUpdated log · ${field}`,
    inputs: eventInputs({ ...coords, asset }),
  });
  const collAfterProv: Provenance = carried
    ? carriedProv(`The ${collSym} collateral`, "_coll", collSym, V2_EVENT_NOTES.heldLast)
    : {
        kind: "chain",
        pclass: "emitted",
        verify: txVerify,
        words: V2_EVENT_NOTES.heldAfter,
        summary: `Collateral (${collSym}) held by the trove after this event. Every time a trove changes, the TroveManager contract writes the trove's full ${collSym} balance into its log. This is that balance as it stood after this event.`,
        contract: tmContract,
        via: `${streamVia()} · ${originSeg(stateAfter.origin?.coll, {
          event: "TroveUpdated",
          param: "_coll",
          scale: 18,
          raw: stateAfter.raw?.coll,
        })}`,
        scaling: scalingOf(stateAfter.origin?.coll, { scale: 18, raw: stateAfter.raw?.coll }, { token: collSym }),
        inputs: eventInputs({ ...coords, asset: collSym }),
      };
  // A batched trove's debt is NOT one emitted field: it is shares/total × the
  // batch's recorded debt. The backend's origin{} says so by omission (an
  // envelope section with no debt entry); pre-envelope responses fall back to
  // the batch-shares signal. Either way the receipt drops the fake _debt claim.
  const batchedDebt = stateAfter.origin ? !stateAfter.origin.debt : stateAfter.batchDebtShares != null;
  // Same omission signal one event back: stateBefore.origin arrives only when
  // the MV knows the PREVIOUS event's batchedness (was_batched, mig 083) — an
  // origin section with no debt entry means the previous state was batched and
  // its debt share-derived. No origin at all (first event / pre-083 response)
  // keeps the plain-TroveUpdated fallback.
  const batchedDebtBefore = stateBefore.origin != null && !stateBefore.origin.debt;
  const debtAfterProv: Provenance = carried
    ? carriedProv(`The ${debtSym} debt`, "_debt", debtSym, V2_EVENT_NOTES.owedLast)
    : batchedDebt
      ? {
          kind: "chain-derived",
          pclass: "indexed",
          verify: txVerify,
          words: V2_EVENT_NOTES.owedAfter,
          summary: `Trove debt (${debtSym}) after this event. This trove is in a delegate's batch, so the contract logs the trove's share of the batch and the batch's total debt. The trove's debt is that share of the total, including interest and any upfront fee.`,
          contract: tmContract,
          via: `${streamVia()} · BatchedTroveUpdated + BatchUpdated logs · _batchDebtShares ∕ total shares × batch debt · ÷10^18`,
          inputs: eventInputs({ ...coords, asset: debtSym }),
        }
      : {
          kind: "chain",
          pclass: "emitted",
          verify: txVerify,
          words: V2_EVENT_NOTES.owedAfter,
          summary: `Trove debt (${debtSym}) after this event. Every time a trove changes, the TroveManager contract writes the trove's full debt into its log. This is that figure after this event, including the interest built up since the last change and any upfront fee.`,
          contract: tmContract,
          via: `${streamVia()} · ${originSeg(stateAfter.origin?.debt, {
            event: "TroveUpdated",
            param: "_debt",
            scale: 18,
            raw: stateAfter.raw?.debt,
          })}`,
          scaling: scalingOf(stateAfter.origin?.debt, { scale: 18, raw: stateAfter.raw?.debt }, { token: debtSym }),
          inputs: eventInputs({ ...coords, asset: debtSym }),
        };
  // The after-rate, upfront-fee and historic-price receipts come from the
  // shared builders (event-provenance.ts): the header's rate pills echo the
  // rate receipt, so the identity must be built in one place.
  const rateP = rateAfterProv(ctx, coords);
  const feeP = upfrontFeeProv(ctx, coords, l2.debt.upfrontFee);
  const collBeforeProv: Provenance =
    isRedemption && troveOperation
      ? {
          kind: "derived",
          words: V2_EVENT_NOTES.heldLast,
          summary:
            "Collateral before this redemption. The collateral left after the redemption plus the collateral redeemed.",
          formula: "collateral after + collateral redeemed",
          inputs: [
            {
              label: "collateral after",
              value: `${formatColl(stateAfter.coll)} ${collSym}`,
              kind: "chain",
              note: "this event",
            },
            {
              label: "collateral redeemed",
              value: `${formatColl(opCollChange)} ${collSym}`,
              kind: "chain",
              note: "operation Δ",
            },
          ],
        }
      : isLiquidation && liquidation
        ? {
            kind: "derived",
            words: V2_EVENT_NOTES.heldLast,
            summary: `Collateral before liquidation. The sum of where the liquidation sent it: the Stability Pool, other Troves, the surplus the owner can claim, and the liquidator's gas compensation${waitingColl > 0 ? "; less the collateral redistributed to the Trove, which the liquidation applied first" : ""}.`,
            formula: `to the Stability Pool + to other Troves + left for the owner + to the liquidator${waitingColl > 0 ? " − redistributed collateral" : ""}`,
            inputs: (
              [
                ["to the Stability Pool", liquidation.collSentToSP, "_collSentToSP"],
                ["to other Troves", liquidation.collRedistributed, "_collRedistributed"],
                ["left for the owner", liquidation.collSurplus, "_collSurplus"],
                ["to the liquidator", liquidation.collGasCompensation, "_collGasCompensation"],
                ...(waitingColl > 0
                  ? [["redistributed collateral", waitingColl, "_collIncreaseFromRedist"] as const]
                  : []),
              ] as const
            ).map(([label, n, field]) => ({
              label,
              value: `${formatExact(n)} ${collSym}`,
              kind: "chain" as const,
              note: `${field === "_collIncreaseFromRedist" ? "TroveOperation" : "Liquidation"} · ${field}`,
            })),
            contract: tmContract,
            via: "Liquidation event",
          }
        : isCloseRecon
          ? {
              kind: "derived",
              words: V2_EVENT_NOTES.heldLast,
              summary:
                "Collateral before close. Closing returns all of a trove's collateral, so this is the amount the close moved.",
              formula: "collateral the close returned",
              inputs: [
                {
                  label: "collateral the close returned",
                  value: `${formatExact(opCollChange)} ${collSym}`,
                  kind: "chain",
                  note: "TroveOperation · _collChangeFromOperation",
                },
              ],
              contract: tmContract,
              via: "TroveOperation log",
            }
          : {
              kind: "chain",
              words: V2_EVENT_NOTES.heldLast,
              summary: `Collateral (${collSym}) before this event. The balance the contract logged at the trove's previous change.`,
              contract: tmContract,
              via: `${streamVia()} · ${originSeg(
                stateBefore.origin?.coll,
                { event: "TroveUpdated", param: "_coll", scale: 18, raw: stateBefore.raw?.coll },
                true,
              )}`,
              scaling: scalingOf(
                stateBefore.origin?.coll,
                { scale: 18, raw: stateBefore.raw?.coll },
                { token: collSym },
              ),
              inputs: [{ label: "asset", value: collSym, kind: "chain" }],
            };
  // The debt before is the one the trove's previous event recorded (L2,
  // ui-jobs 285); a redemption, a liquidation and a close log only the after,
  // so it is the after less this event's move, the accrual included.
  const debtBeforeProv: Provenance =
    (isRedemption && troveOperation) || (isLiquidation && liquidation) || isCloseRecon
      ? {
          kind: "derived",
          words: V2_EVENT_NOTES.owedLast,
          summary: `Debt (${debtSym}) before this event. The debt the trove's previous event recorded. This event logs only the debt after, so it is that plus the debt the operation removed, less the ${accrualNoun(accrual)} accrued since the previous event${redistributed > 0 ? " and the debt redistributed to the trove" : ""}.`,
          formula: `debt after + operation − accrual${redistributed > 0 ? " − redistributed debt" : ""}`,
          inputs: [
            {
              label: "debt after",
              value: `${fmtDebt(l2.debt.after)} ${debtSym}`,
              kind: "chain",
              note: "this event",
            },
            {
              label: "operation",
              value: `${fmtDebt(opDebtChange)} ${debtSym}`,
              kind: "chain",
              note: "operation Δ",
            },
            {
              label: "accrual",
              value: `${fmtAccrued(accrual.total)} ${debtSym}`,
              kind: accrual.source === "rate" ? "derived" : "chain",
              note: "since the previous event",
            },
            ...(redistributed > 0
              ? [
                  {
                    label: "redistributed debt",
                    value: `${fmtDebt(redistributed)} ${debtSym}`,
                    kind: "chain" as const,
                    note: "TroveOperation · _debtIncreaseFromRedist",
                  },
                ]
              : []),
          ],
        }
      : batchedDebtBefore
        ? {
            kind: "chain-derived",
            pclass: "indexed",
            words: V2_EVENT_NOTES.owedLast,
            summary: `Debt (${debtSym}) before this event. The trove's share of its delegate batch's total debt, as the contract logged it at the trove's previous change.`,
            contract: tmContract,
            via: `${streamVia()} · previous BatchedTroveUpdated + BatchUpdated logs · _batchDebtShares ∕ total shares × batch debt · ÷10^18`,
            inputs: [{ label: "asset", value: debtSym, kind: "chain" }],
          }
        : {
            kind: "chain",
            words: V2_EVENT_NOTES.owedLast,
            summary: `Debt (${debtSym}) before this event. The debt the contract logged at the trove's previous change.`,
            contract: tmContract,
            via: `${streamVia()} · ${originSeg(
              stateBefore.origin?.debt,
              { event: "TroveUpdated", param: "_debt", scale: 18, raw: stateBefore.raw?.debt },
              true,
            )}`,
            scaling: scalingOf(stateBefore.origin?.debt, { scale: 18, raw: stateBefore.raw?.debt }, { token: debtSym }),
            inputs: [{ label: "asset", value: debtSym, kind: "chain" }],
          };
  const rateBeforeProv: Provenance = {
    kind: "chain",
    words: V2_EVENT_NOTES.rateLast,
    summary: `Annual interest rate before this event. The rate the contract logged for the trove at its previous change.`,
    contract: tmContract,
    // A batched previous state's envelope names the batch's BatchUpdated —
    // the rate a batched trove accrues at.
    via: `${streamVia()} · ${originSeg(
      stateBefore.origin?.annualInterestRate,
      { event: "TroveUpdated", param: "_annualInterestRate", scale: 16, raw: stateBefore.raw?.annualInterestRate },
      true,
    )}`,
    scaling: scalingOf(
      stateBefore.origin?.annualInterestRate,
      { scale: 16, raw: stateBefore.raw?.annualInterestRate },
      "rate",
    ),
  };
  const usdAfterProv = collUsdAfterProv(collSym, l2.coll.after, collPrice, blockNumber);
  const usdBeforeProv: Provenance | undefined =
    collPrice > 0
      ? {
          kind: "chain-derived",
          words: V2_EVENT_NOTES.heldUsdBefore,
          summary: `Collateral value (before) in USD. The collateral before this event times Liquity's price for ${collSym} at this block, as the rows show them.`,
          formula: "collateral × price",
          inputs: [
            {
              label: "collateral",
              value: `${amountText(l2.coll.before)} ${collSym}`,
              kind: "chain",
              note: "before",
            },
            ...priceInput.map((p) => ({
              ...p,
              value: priceText(l2.coll.beforePrice),
              note: l2.coll.beforePrice !== collPrice ? "the price the liquidation used" : p.note,
            })),
            { ...productRow(l2.coll.before, l2.coll.beforePrice), label: "collateral × price" },
          ],
        }
      : undefined;
  const crAfterProv: Provenance = {
    kind: "chain-derived",
    words: V2_EVENT_NOTES.ltv,
    summary:
      "LTV after this event. The debt divided by the collateral's dollar value, at Liquity's price for this block.",
    formula: "debt ÷ (collateral × price) × 100",
    inputs: [
      {
        label: "collateral",
        value: `${fmtColl(stateAfter.coll)} ${collSym}`,
        kind: "chain",
        note: "after",
      },
      ...priceInput,
      { label: "debt", value: `${fmtDebt(exactDebtAfter(ctx))} ${debtSym}`, kind: "chain", note: "after" },
    ],
  };
  // The terms the accrual and the event's move are each the rest of.
  const bold = (n: number) => `${formatExact(n)} ${debtSym}`;
  const debtTerm = {
    after: { label: "debt after", value: bold(l2.debt.after), kind: "chain" as const },
    fee: { label: "upfront fee", value: bold(l2.debt.upfrontFee), kind: "chain" as const },
    redist: {
      label: "redistributed debt",
      value: bold(redistributed),
      kind: "chain" as const,
      note: "TroveOperation · _debtIncreaseFromRedist",
    },
  };
  const signedExact = (n: number, sym: string) => `${n < 0 ? "−" : ""}${formatExact(Math.abs(n))} ${sym}`;
  const collExact = (n: number) => `${formatExact(n)} ${collSym}`;
  const operation = {
    debt: {
      label: "operation",
      value: signedExact(exactDebtChange(ctx), debtSym),
      kind: "chain" as const,
      note: "TroveOperation · _debtChangeFromOperation",
    },
    coll: {
      label: "operation, collateral",
      value: signedExact(exactCollChange(ctx), collSym),
      kind: "chain" as const,
      note: "TroveOperation · _collChangeFromOperation",
    },
  };
  // The debt and collateral just before the event, each under the figures it
  // is worked from: a liquidation's log states both whole, and a batch
  // manager's rate change moves no collateral and logs no operation.
  const before = { debt: l2.cr.beforeDebt, coll: l2.cr.beforeColl };
  const beforeWorked: ProvInput[] = isLiquidation
    ? []
    : troveOperation
      ? [
          {
            label: "collateral after",
            value: collExact(exactCollAfter(ctx)),
            kind: "chain",
            note: "TroveUpdated · _coll",
          },
          operation.coll,
          { ...debtTerm.after, note: "TroveUpdated · _debt" },
          operation.debt,
          { ...debtTerm.fee, note: "TroveOperation · _debtIncreaseFromUpfrontFee" },
        ]
      : [
          { label: "collateral after", value: collExact(exactCollAfter(ctx)), kind: "chain" },
          debtTerm.after,
          { ...debtTerm.fee, kind: "derived", note: "the debt's move less its interest and management fee" },
        ];
  const beforeKind = isLiquidation
    ? { kind: "chain" as const, note: "the liquidation's log" }
    : { kind: "derived" as const, step: true as const, note: "after, less this event's part" };
  const crBeforeProv: Provenance = {
    kind: "chain-derived",
    words: V2_EVENT_NOTES.ltvLast,
    summary:
      "LTV just before this event. The debt divided by the collateral's dollar value, at Liquity's price for this event's block, so the change from before to after is the event's alone. The debt counts the interest and any management fee since the last event, and both sides count any debt and collateral passed from liquidated Troves.",
    formula: "debt just before ÷ (collateral just before × price) × 100",
    inputs: [
      ...beforeWorked,
      {
        label: "collateral just before",
        value: before.coll != null ? collExact(before.coll) : "—",
        ...beforeKind,
      },
      { label: "debt just before", value: before.debt != null ? bold(before.debt) : "—", ...beforeKind },
      ...priceInput,
    ],
  };
  const accrualRows: ProvInput[] = [
    debtTerm.after,
    { label: "debt before", value: bold(beforeDebt), kind: "chain", note: "the previous event's" },
    operation.debt,
    debtTerm.fee,
    debtTerm.redist,
    ...(accrual.batched && accrual.split
      ? [
          {
            label: "interest",
            value: bold(accrual.interest),
            kind: "derived" as const,
            step: true as const,
            note: "the rate's part",
          },
          {
            label: "management fee",
            value: bold(accrual.fee),
            kind: "derived" as const,
            step: true as const,
            note: "the batch fee's part",
          },
        ]
      : []),
  ];
  const accrualWords = accrual.batched ? V2_EVENT_NOTES.interestAndFee : V2_EVENT_NOTES.interest;
  const accrualInfo: Provenance =
    accrual.source === "ledger"
      ? {
          kind: "derived",
          words: accrualWords,
          summary: `${accrual.batched ? "Interest and batch management fee" : "Interest"} since the previous event. What the debt accrued, as the debt ledger states it: the rest of the debt's move once the operation, any upfront fee and any redistributed debt are taken out${accrual.batched ? ", split by the batch's rate and fee" : ""}.`,
          formula: "debt after − debt before − operation − upfront fee − redistributed debt",
          inputs: accrualRows,
        }
      : accrual.source === "logs"
        ? {
            kind: "derived",
            words: accrualWords,
            summary: `${accrual.batched ? "Interest and batch management fee" : "Interest"} since the previous event. What the debt accrued: the rest of the debt's move once the operation, any upfront fee and any redistributed debt are taken out${accrual.batched && accrual.split ? ", split by the batch's rate and fee" : ""}.`,
            formula: "debt after − debt before − operation − upfront fee − redistributed debt",
            inputs: eventInputs(coords, accrualRows),
          }
        : {
            kind: "derived",
            words: accrualWords,
            summary: `${accrual.batched ? "Interest and batch management fee" : "Interest"} since the previous event. Worked from the recorded debt and rate: Liquity accrues it simply, per second, over a 365-day year.`,
            formula: "recorded debt × (rate + fee) × seconds ÷ 31,536,000",
            inputs: [
              ["recorded debt", accrual.worked && bold(accrual.worked.debt), "the previous event's"],
              ["rate", accrual.worked && `${formatExact(accrual.worked.rate)}%`, "a year, from the previous event"],
              ["fee", accrual.worked && `${formatExact(accrual.worked.fee)}%`, "the batch's management fee a year"],
              ["seconds", accrual.worked?.seconds.toLocaleString("en-US"), "since the previous event"],
            ].map(([label, value, note]) => ({
              label: label as string,
              value: value ?? "—",
              kind: "chain" as const,
              note: value ? note : "the previous event is not loaded",
            })),
          };
  // Its balances are worked in floating point.
  const accrualProv = approximateReceipt(accrualInfo);
  const batchFeeProv: Provenance | undefined = batchFee
    ? batchFee.source === "log"
      ? {
          kind: "chain",
          pclass: "emitted",
          verify: txVerify,
          words: V2_EVENT_NOTES.delegateFee,
          summary:
            "The batch's annual management fee. Charged on top of the interest rate on every trove in the batch, set by its delegate.",
          contract: tmContract,
          via: `${streamVia()} · BatchUpdated log · _annualManagementFee · ÷10^16`,
          inputs: eventInputs(coords),
        }
      : {
          kind: "derived",
          words: V2_EVENT_NOTES.delegateFee,
          summary:
            "The batch's annual management fee. Charged on top of the interest rate on every trove in the batch. Carried from the batch's last BatchUpdated log, as the debt ledger reads it.",
          formula: "rate in force − interest rate",
          inputs: [
            {
              label: "rate in force",
              value: `${formatExact(batchFee.inForce)}%`,
              kind: "chain",
              note: "the interest rate and the fee together, in the debt ledger",
            },
            { label: "interest rate", value: `${formatExact(stateAfter.annualInterestRate)}%`, kind: "chain" },
          ],
          via: `${streamVia()} · previous BatchUpdated log · _annualManagementFee · ÷10^16`,
        }
    : undefined;

  // ── Interest rate ──
  const rateAfter = stateAfter.annualInterestRate;
  const rateCell = (closeRow: boolean): EventCellSpec => {
    const yearlyCost = stateAfter.debt && rateAfter > 0 ? stateAfter.debt * (rateAfter / 100) : 0;
    const yearlyFee = stateAfter.debt && batchFee ? stateAfter.debt * (batchFee.fee / 100) : 0;
    const yearlyProv = (what: "interest" | "fee", pct: number): Provenance => ({
      kind: "derived",
      words: what === "interest" ? V2_EVENT_NOTES.yearlyInterest : V2_EVENT_NOTES.yearlyFee,
      summary:
        what === "interest"
          ? `A year's interest on the debt after this event at this rate (${debtSym}), before any management fee. Interest accrues simply, per second, on the recorded debt.`
          : `A year's batch management fee on the debt after this event (${debtSym}). It accrues the same way as interest, on top of it.`,
      formula: what === "interest" ? "debt × rate" : "debt × management fee",
      inputs: [
        {
          label: "debt",
          value: `${fmtDebt(exactDebtAfter(ctx))} ${debtSym}`,
          kind: "chain",
          note: "after",
        },
        { label: what === "interest" ? "rate" : "management fee", value: `${pct}%`, kind: "chain" },
      ],
    });
    const yearlyWords = wordsAround(L2_WORDS.yearly_interest, ["yearly_interest"], { debt_symbol: debtSym });
    const feeWords = wordsAround(L2_WORDS.yearly_fee, ["batch_fee_rate", "yearly_fee"], { debt_symbol: debtSym });
    // An open sets the rate from nothing: changed, with no `before →` to draw.
    const changed = beforeInterestRate !== rateAfter;
    const batched = ctx.isInBatch;
    return {
      kind: "stat",
      key: "rate",
      label: L2_WORDS.interest_rate,
      changed,
      value: {
        before:
          beforeInterestRate > 0 && beforeInterestRate !== rateAfter
            ? fig(fmtRate(beforeInterestRate), rateBeforeProv)
            : undefined,
        ...(closeRow
          ? { closed: L2_WORDS.closed }
          : rateAfter > 0
            ? { after: fig(fmtRate(rateAfter), rateP?.info, rateP?.value) }
            : { none: L2_WORDS.not_applicable }),
      },
      // The yearly cost qualifies the rate, so it takes the rate's tone. A
      // batched trove's debt also carries the batch's management fee: the
      // line says whether the figure includes it, and states the fee.
      sub: closeRow
        ? undefined
        : [
            ...(yearlyCost > 0.01
              ? [
                  {
                    changed,
                    content: (
                      <>
                        {yearlyWords[0]}
                        <Prov info={yearlyProv("interest", rateAfter)}>{fmtDebt(yearlyCost)}</Prov>
                        {yearlyWords[1]}
                        {batched && !batchFee ? L2_WORDS.excl_fee : null}
                      </>
                    ),
                  },
                ]
              : []),
            ...(batched && batchFee && yearlyFee > 0.01
              ? [
                  {
                    changed,
                    content: (
                      <>
                        {feeWords[0]}
                        {batchFeeProv ? (
                          <Prov info={batchFeeProv}>{fmtRateNum(batchFee.fee)}%</Prov>
                        ) : (
                          <>{fmtRateNum(batchFee.fee)}%</>
                        )}
                        {feeWords[1]}
                        <Prov info={yearlyProv("fee", batchFee.fee)}>{fmtDebt(yearlyFee)}</Prov>
                        {feeWords[2]}
                      </>
                    ),
                  },
                ]
              : []),
          ],
    };
  };

  // A move worked out from rounded balances, where no log states it.
  const aboutProv = (p: Provenance): Provenance => ({ ...p, summary: `${p.summary} ${DIFFERENCE_NOTE}` });

  // ── Collateral ──
  const collAfter = l2.coll.after;
  const collChanged = beforeColl !== collAfter;
  const collShowBefore = isClose ? beforeColl !== collAfter : beforeColl !== 0 && beforeColl !== collAfter;
  const collDelta = collAfter - beforeColl;
  const collDeltaProv: Provenance = {
    kind: "derived",
    words: V2_EVENT_NOTES.heldMoved,
    summary: `Collateral (${collSym}) change at this event. The collateral after minus the collateral before.`,
    via: "after − before",
    formula: "collateral after − collateral before",
    inputs: [
      { label: "collateral after", value: `${formatExact(collAfter)} ${collSym}`, kind: "chain" },
      { label: "collateral before", value: `${formatExact(beforeColl)} ${collSym}`, kind: "chain" },
    ],
  };
  // The opened card states the collateral's USD value at this event's oracle
  // price where that price is known (lib/shared/usd-display.ts), before →
  // after, both at this event's price, as the cell's ledger totals them.
  const collUsdOn = !isClose && collAfter > 0 && afterCollInUsd > 0 && usdShown(afterCollInUsd);
  const collateral: EventCellSpec = {
    kind: "ledger",
    side: "collateral",
    key: "collateral",
    label: L2_WORDS.collateral,
    changed: collChanged,
    value: {
      before: collShowBefore ? fig(formatColl(beforeColl), collBeforeProv, undefined, beforeColl) : undefined,
      // The arrow toggles to the change, echoing the header's change receipt
      // where the two agree; disabled on a close.
      delta:
        collShowBefore && !isClose
          ? {
              text: formatColl(Math.abs(collDelta)),
              n: Math.abs(collDelta),
              sign: collDelta >= 0 ? "+" : "−",
              ...(collDeltaEcho
                ? { info: collDeltaEcho.info, value: collDeltaEcho.value, echo: { symbol: collDeltaEcho.symbol } }
                : { info: collDeltaProv }),
            }
          : undefined,
      ...(isClose
        ? { closed: L2_WORDS.closed }
        : { after: fig(collAfter === 0 ? "0" : formatColl(collAfter), collAfterProv, undefined, collAfter) }),
      icon: ctx.collateralType,
    },
    usd: collUsdOn
      ? {
          before:
            collShowBefore && beforeCollAtEventUsd > 0 && usdShown(beforeCollAtEventUsd) ? (
              <P info={usdBeforeProv}>{formatUsd(beforeCollAtEventUsd)}</P>
            ) : null,
          after: <P info={usdAfterProv}>{formatUsd(afterCollInUsd)}</P>,
          ...usdAt({
            price: collPrice,
            symbol: ctx.collateralType,
            before: beforeColl,
            after: collAfter,
          }),
        }
      : undefined,
  };

  // ── Debt ──
  // One form (ui-jobs 285): before → after, the accrual since the previous
  // event in the ledger, named under the figures; where the accrual is the
  // whole move, "+8,580.12 interest = 667,073.79".
  const { after: debtAfter, upfrontFee, accrued, accrualMove, accrualShown } = l2.debt;
  const debtChanged = fmtDebt(beforeDebt) !== fmtDebt(debtAfter);
  const debtShowBefore = isClose ? debtChanged : beforeDebt !== 0 && debtChanged;
  const noun = accrualNoun(accrual);
  const moveWords = wordsAround(L2_WORDS.accrual_move, ["accrued_total"], { accrual_noun: noun });
  const feeWords = wordsAround(L2_WORDS.fee, ["upfront_fee"]);
  const inLedger = accrued && !accrualMove;
  // The debt's USD at its $1 face, as the cell's ledger counts it.
  const debtUsdOn = !isClose && debtAfter > 0 && usdShown(debtAfter);
  const debt: EventCellSpec = {
    kind: "ledger",
    side: "debt",
    key: "debt",
    label: L2_WORDS.debt,
    changed: debtChanged,
    value: {
      lead: accrualMove ? (
        <>
          {moveWords[0]}
          <P info={accrualProv}>{fmtAccrued(accrualShown)}</P>
          {moveWords[1]}
        </>
      ) : undefined,
      before:
        !accrualMove && debtShowBefore ? fig(fmtDebt(beforeDebt), debtBeforeProv, undefined, beforeDebt) : undefined,
      ...(isClose
        ? { closed: L2_WORDS.closed }
        : { after: fig(fmtDebt(debtAfter), debtAfterProv, undefined, debtAfter) }),
      icon: debtSym,
    },
    usd: debtUsdOn
      ? {
          before:
            debtShowBefore && !accrualMove ? (
              <P info={debtFaceProv(debtSym, beforeDebt, "before", boldLine)}>{formatUsd(beforeDebt)}</P>
            ) : null,
          after: <P info={debtFaceProv(debtSym, debtAfter, "after", boldLine)}>{formatUsd(debtAfter)}</P>,
          price: `At its $1 face, $1 per ${debtSym}`,
        }
      : undefined,
    sub:
      upfrontFee > 0 || inLedger
        ? [
            {
              changed: debtChanged,
              content: (
                <>
                  {upfrontFee > 0 && (
                    <span>
                      {feeWords[0]}
                      <P info={feeP?.info} value={feeP?.value}>
                        {fmtDebt(upfrontFee)}
                      </P>
                      {feeWords[1]}
                    </span>
                  )}
                  {upfrontFee > 0 && inLedger && <span> · </span>}
                  {inLedger && (
                    <span className="text-rb-500" data-debt-accrual-in-ledger="">
                      {fillText(L2_WORDS.accrual_in_ledger, { accrual_noun: noun })}
                    </span>
                  )}
                </>
              ),
            },
          ]
        : undefined,
  };

  // ── LTV, both sides at this event's price ──
  // Liquity V2 states the ratio as LTV (decision 0065): the state carries the
  // collateral ratio, so each side is converted (LTV = 10000 ÷ CR%) and the
  // converted values are diffed. A rising LTV is the riskier move.
  const mode: RatioMode = "ltv";
  // Compared as printed: the before is worked from the log and the after is the
  // index's, so one ratio can differ in its last binary digit.
  const crChanged = formatRatio(beforeCollRatio, mode, 2) !== formatRatio(afterCollRatio, mode, 2);
  const beforeDisp = mode === "ltv" ? 10000 / beforeCollRatio : beforeCollRatio;
  const afterDisp = mode === "ltv" ? 10000 / afterCollRatio : afterCollRatio;
  const ratioDelta = afterDisp - beforeDisp;
  const ratioCanToggle = !isClose && exactDebtAfter(ctx) !== 0 && isFinite(afterDisp);
  const ratioDeltaProv: Provenance = {
    kind: "derived",
    words: V2_EVENT_NOTES.changeAtPrice,
    summary: `${L2_WORDS.ltv} change at this event, in percentage points. The LTV after minus the LTV before.`,
    via: "after − before",
    formula: "LTV after − LTV before",
    inputs: [
      { label: "LTV after", value: `${formatExact(afterDisp)}%`, kind: "derived", step: true },
      { label: "LTV before", value: `${formatExact(beforeDisp)}%`, kind: "derived", step: true },
    ],
  };
  const ratio: EventCellSpec = {
    kind: "stat",
    key: "ratio",
    label: L2_WORDS.ltv,
    changed: crChanged,
    inputs: ["collateral", "debt"],
    value: {
      before: beforeCollRatio !== 0 && crChanged ? fig(formatRatio(beforeCollRatio, mode, 2), crBeforeProv) : undefined,
      delta:
        beforeCollRatio !== 0 && crChanged && ratioCanToggle
          ? fig(`${ratioDelta >= 0 ? "+" : "−"}${Math.abs(ratioDelta).toFixed(2)}%`, ratioDeltaProv)
          : undefined,
      ...(isClose
        ? { closed: L2_WORDS.closed }
        : exactDebtAfter(ctx) === 0
          ? { none: "—" }
          : {
              after: fig(formatRatio(afterCollRatio, mode, 2), crAfterProv),
              afterClass: crChanged ? crColor(afterCollRatio, ctx.collateralType) : undefined,
            }),
    },
  };

  const cells: EventCells = [collateral, debt, ratio, rateCell(isClose)];

  // ── The balance sheet (ui-jobs 330) ──
  const sheet = sheetOnRead(() => {
    const prevCtx = previousEvent && isLiquityEvent(previousEvent) ? previousEvent.context.data : null;
    const safety = liquityEventSafety(ctx, previousEvent);
    const priceNow = isLiquidation && liquidation ? liquidation.price : collPrice;
    const prevPrice = safety.prevPrice;
    const DUST_COLL = 0.00005;
    const DUST_DEBT = 0.005;
    const signed = (n: number, text: string) => (n < 0 ? `−${text}` : text);
    // The event's word on each side: an adjust names its act per side.
    const op = troveOperation;
    const sideWord = (side: "coll" | "debt") =>
      ctx.operation === "adjustTrove" && op
        ? side === "coll"
          ? op.collChangeFromOperation > 0
            ? L1_WORDS.add
            : L1_WORDS.withdraw
          : op.debtChangeFromOperation > 0
            ? L1_WORDS.borrow
            : L1_WORDS.repay
        : liquityL1Label(ctx);
    // The sheet's event row states the operation's move alone, beside its
    // Redistribution row: where the touch applied one, its receipt is the log's
    // _collChangeFromOperation; elsewhere the two agree and it is the head's.
    const sheetCollCp = collCpOf(ctx, coords, { actOnly: exactCollRedist(ctx) !== 0 });
    const sheetDebtCp = debtChangeProv(ctx, coords);
    const debtMoveProv: Provenance = {
      kind: "derived",
      words: V2_EVENT_NOTES.owedMovedApart,
      summary: `Debt (${debtSym}) this event moved. The debt after less the debt before this event, any upfront fee and any redistributed debt.`,
      formula: "debt after − debt before this event − upfront fee − redistributed debt",
      inputs: [
        debtTerm.after,
        {
          label: "debt before this event",
          value: bold(beforeDebt + accrual.total),
          kind: "derived",
          step: true,
          note: `the previous event's debt + the ${accrualNoun(accrual)} since`,
        },
        debtTerm.fee,
        debtTerm.redist,
      ],
    };
    const debtRedistProv: Provenance = {
      kind: "chain",
      pclass: "emitted",
      verify: txVerify,
      words: V2_EVENT_NOTES.owedPassed,
      summary: `Debt (${debtSym}) redistributed to this Trove. The log states it apart from what the event moved.`,
      contract: tmContract,
      via: "TroveOperation · _debtIncreaseFromRedist",
    };
    const collRedistProv: Provenance = {
      kind: "chain",
      pclass: "emitted",
      verify: txVerify,
      words: V2_EVENT_NOTES.heldPassed,
      summary: `Collateral (${collSym}) redistributed to this Trove. The log states it apart from what the event moved.`,
      contract: tmContract,
      via: "TroveOperation · _collIncreaseFromRedist",
    };
    const debtBeforeEventProv: Provenance = {
      kind: "derived",
      words: V2_EVENT_NOTES.owedJustBefore,
      summary: `Debt (${debtSym}) immediately before this event. The debt the Trove's previous event recorded plus the ${accrualNoun(accrual)} accrued since.`,
      formula: "debt at the previous event + accrual",
      inputs: [
        { label: "debt at the previous event", value: `${fmtDebt(beforeDebt)} ${debtSym}`, kind: "chain" },
        {
          label: "accrual",
          value: `${fmtAccrued(accrual.total)} ${debtSym}`,
          kind: accrual.source === "rate" ? "derived" : "chain",
        },
      ],
    };

    // Each row's read-more (L2_words tip_*).
    const TIP = {
      collLast: fillText(L2_WORDS.tip_coll_last, { coll_symbol: collSym }),
      collMarket: fillText(L2_WORDS.tip_coll_market, { coll_symbol: collSym }),
      collBefore: fillText(L2_WORDS.tip_coll_before, { coll_symbol: collSym }),
      collEvent: fillText(L2_WORDS.tip_coll_event, { coll_symbol: collSym }),
      collLiquidated: fillText(L2_WORDS.tip_coll_liquidated, { coll_symbol: collSym }),
      collLeftUnread: fillText(L2_WORDS.tip_coll_left_unread, { coll_symbol: collSym }),
      collSurplus: fillText(L2_WORDS.tip_coll_surplus, { coll_symbol: collSym }),
      collRedist: fillText(L2_WORDS.tip_coll_redistribution, { coll_symbol: collSym }),
      collTotal: fillText(L2_WORDS.tip_coll_total, { coll_symbol: collSym }),
      debtLast: fillText(L2_WORDS.tip_debt_last, { debt_symbol: debtSym }),
      debtInterest: fillText(L2_WORDS.tip_debt_interest, { accrual_noun: accrualNoun(accrual), debt_symbol: debtSym }),
      debtInterestAsset: fillText(L2_WORDS.tip_debt_interest_asset, { debt_symbol: debtSym }),
      debtFee: fillText(L2_WORDS.tip_debt_fee, { debt_symbol: debtSym }),
      debtBefore: fillText(L2_WORDS.tip_debt_before, { accrual_noun: accrualNoun(accrual) }),
      debtEvent: L2_WORDS.tip_debt_event,
      debtUpfront: L2_WORDS.tip_debt_upfront_fee,
      debtRedist: L2_WORDS.tip_debt_redistribution,
      debtTotal: fillText(L2_WORDS.tip_debt_total, { debt_symbol: debtSym }),
      ltv: fillText(L2_WORDS.tip_ltv, { coll_symbol: collSym }),
      liquidatesAt: fillText(L2_WORDS.tip_liquidates_at, { coll_symbol: collSym }),
      rate: L2_WORDS.tip_rate,
      delegateFee: L2_WORDS.tip_delegate_fee,
      maxLtv: fillText(L2_WORDS.tip_max_ltv, { coll_symbol: collSym }),
      criticalRatio: fillText(L2_WORDS.tip_critical_ratio, { coll_symbol: collSym }),
    };

    // Collateral: what the previous event left at its price, the price's move
    // since, the balance before this event at this block's price, the event's
    // move (and any redistribution it applied), the balance after.
    const redistColl = exactCollRedist(ctx);
    const opColl = collAfter - beforeColl - redistColl;
    // The sheet's dollars add up to the cent (lib/liquity/sheet-usd.ts).
    const sheetUsdOf = collSheetUsd({
      beforeColl,
      redistColl,
      priceNow,
      prevPrice,
      before: beforeCollAtEventUsd,
      total: afterCollInUsd,
    });
    const lastUsd = sheetUsdOf.last;
    const redistUsd = sheetUsdOf.redistribution;
    const eventUsd = sheetUsdOf.event;
    const marketUsd = sheetUsdOf.market;
    // A collateral figure with no price at this block: "—", naming the asset.
    const collNoFigure = (what: string) => ({
      text: NO_FIGURE,
      info: { kind: "derived" as const, summary: `${what}. No dollar figure: ${noPriceWords([collSym])}.` },
    });
    const collRows: SheetRow[] = [];
    // A liquidation's row is what it took, and the owner's surplus the next.
    const liq = liquityV2LiquidationSplit(ctx);
    const surplusUsd = liq?.state === "split" && priceNow > 0 ? shownUsd(liq.surplus, priceNow) : 0;
    const takenUsd = Math.round((eventUsd + surplusUsd) * 100) / 100;
    // The same before rounding, which the figures under a cent print from.
    const eventExact = collAfter * collPrice - (beforeColl + redistColl) * priceNow;
    const takenExact = eventExact + (liq?.state === "split" ? liq.surplus * priceNow : 0);
    const marketExact = exactDifference(beforeColl * (priceNow - (prevPrice ?? 0)));
    if (liq && Math.abs(opColl) >= DUST_COLL)
      collRows.push({
        key: "event",
        label: liq.state === "unread" ? LIQUIDATION_LEFT_WORDS : sideWord("coll"),
        amount: {
          text: `−${formatColl(liq.taken)}`,
          symbol: collSym,
          info: liquidationTakenProv(ctx, liq, coords) ?? aboutProv(collDeltaProv),
          value: exactAbs(liq.takenExact, liq.taken),
        },
        usd:
          priceNow > 0
            ? {
                ...centsParts(takenUsd, takenExact),
                info: eventMoveUsdProv(
                  collSym,
                  afterCollInUsd,
                  beforeCollAtEventUsd,
                  redistUsd,
                  takenUsd,
                  takenExact,
                  Boolean(liquidation),
                  surplusUsd,
                ),
              }
            : collNoFigure("The collateral this event moved, in USD"),
        tip: liq.state === "split" ? TIP.collLiquidated : liq.state === "unread" ? TIP.collLeftUnread : TIP.collEvent,
      });
    if (liq?.state === "split")
      collRows.push({
        key: "surplus",
        label: LIQUIDATION_SURPLUS_WORD,
        amount: {
          text: `−${formatColl(liq.surplus)}`,
          symbol: collSym,
          info: liquidationSurplusProv(ctx, coords),
          value: exactAbs(liq.surplusExact, liq.surplus),
        },
        usd:
          priceNow > 0
            ? {
                ...centsParts(-surplusUsd, -liq.surplus * priceNow),
                info: {
                  ...usdMoveProv(collSym, liq.surplus, priceNow, priceNote),
                  words: V2_EVENT_NOTES.heldUsdSurplus,
                  summary: `${collSym} set aside for the owner, in US dollars. The amount times the price the liquidation used, as the rows show them.`,
                },
              }
            : collNoFigure("The surplus, in USD"),
        tip: TIP.collSurplus,
      });
    if (!liq && Math.abs(opColl) >= DUST_COLL)
      collRows.push({
        key: "event",
        label: sideWord("coll"),
        amount: {
          text: signed(opColl, formatColl(Math.abs(opColl))),
          symbol: collSym,
          // The receipt and the value it keys on go together: the log's figure
          // where it is the row's, the after − before otherwise.
          ...(sheetCollCp && Math.abs(Math.abs(sheetCollCp.change) - Math.abs(opColl)) < DUST_COLL
            ? { info: sheetCollCp.info, value: sheetCollCp.value }
            : { info: aboutProv(collDeltaProv), ...differenceValue(Math.abs(opColl), collAfter) }),
        },
        usd:
          priceNow > 0
            ? {
                ...centsParts(eventUsd, eventExact),
                info: eventMoveUsdProv(collSym, afterCollInUsd, beforeCollAtEventUsd, redistUsd, eventUsd, eventExact),
              }
            : collNoFigure("The collateral this event moved, in USD"),
        tip: TIP.collEvent,
      });
    if (Math.abs(redistColl) >= DUST_COLL)
      collRows.push({
        key: "redistribution",
        label: L2_WORDS.sheet_redistribution,
        amount: { text: formatColl(redistColl), symbol: collSym, info: collRedistProv, value: formatExact(redistColl) },
        usd:
          priceNow > 0
            ? {
                ...centsParts(redistUsd, redistColl * priceNow),
                info: usdMoveProv(collSym, redistColl, priceNow, priceNote),
              }
            : collNoFigure("The redistribution's collateral, in USD"),
        tip: TIP.collRedist,
      });
    const collCarry: EventSheet["sides"][number]["carry"] = [];
    if (prevCtx && beforeColl > 0) {
      collCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: { text: formatColl(beforeColl), symbol: collSym, info: collBeforeProv },
        usd:
          lastUsd != null && prevPrice
            ? {
                ...centsParts(lastUsd, beforeColl * prevPrice),
                info: atPriceProv(collSym, beforeColl, prevPrice, "the previous event"),
              }
            : undefined,
        tip: TIP.collLast,
      });
      // The same price at both events moves nothing: the row is left out. A
      // price missing at either event draws "—", so a group's sum is blocked.
      if (lastUsd != null && priceNow > 0 && marketUsd !== 0)
        collCarry.push({
          key: "market",
          label: SHEET_WORDS.market,
          usd: {
            ...centsParts(marketUsd, marketExact, true),
            info: marketMoveProv(collSym, beforeCollAtEventUsd, lastUsd, marketUsd, marketExact),
          },
          tip: TIP.collMarket,
        });
      else if (lastUsd == null || !(priceNow > 0))
        collCarry.push({
          key: "market",
          label: SHEET_WORDS.market,
          usd: {
            text: NO_FIGURE,
            info: { kind: "derived", summary: `Market move. No dollar figure: ${noPriceWords([collSym])}.` },
          },
          tip: TIP.collMarket,
        });
    }
    // A move too small for a row, one event's or a group's: the total says the
    // side is unchanged only where it is.
    const run = ctx.noChangeRun;
    const collUntouched = (run ? run.collNet !== 0 : exactCollChange(ctx) !== 0 || exactCollRedist(ctx) > REDIST_FLOOR)
      ? SHEET_WORDS.after
      : undefined;
    const debtUntouched = (
      run
        ? run.totalDebtChange !== 0
        : exactDebtChange(ctx) !== 0 || exactDebtRedist(ctx) > REDIST_FLOOR || upfrontFee !== 0
    )
      ? SHEET_WORDS.after
      : undefined;
    const collSide: EventSheet["sides"][number] = {
      side: "collateral",
      icons: [collSym],
      carry: collCarry,
      before:
        collCarry.length > 0
          ? {
              key: "before",
              label: SHEET_WORDS.before,
              amount: { text: formatColl(beforeColl), symbol: collSym, info: collBeforeProv },
              usd:
                beforeCollAtEventUsd > 0
                  ? { ...centsParts(beforeCollAtEventUsd, beforeColl * priceNow), info: usdBeforeProv }
                  : beforeColl > 0
                    ? collNoFigure("The collateral just before this event, in USD")
                    : undefined,
              tip: TIP.collBefore,
            }
          : undefined,
      rows: collRows,
      // Collateral held with no price at this block: "—", never "$0".
      total:
        collAfter > 0 && !(collPrice > 0)
          ? collNoFigure("Collateral after this event, in USD")
          : {
              ...centsParts(afterCollInUsd, collAfter * collPrice),
              ...(collAfter > 0 ? {} : { text: "$0" }),
              info: usdAfterProv,
            },
      totalAmount: { text: formatColl(collAfter), symbol: collSym, info: collAfterProv },
      totalTip: TIP.collTotal,
      untouched: collUntouched,
    };

    // The gas compensation escrow: a footnote under Risk and Limits on every
    // event from the open to the close or the liquidation (rails-ops
    // TO-DO-ui-jobs 388). WETH on every branch; the WETH branch's price is
    // WETH's, the other branches' events carry no WETH price and state the
    // amount alone.
    const escrowMove = gasEscrowMove({
      open: ctx.operation === "openTrove" || ctx.operation === "openTroveAndJoinBatch",
      close: isClose,
      liquidation: !!isLiquidation,
    });
    const wethBranch = collSym === "WETH" || collSym === "ETH";
    const escrowNote = gasEscrowNote({
      escrow: LIQUITY_V2_GAS_ESCROW,
      move: escrowMove,
      tip: L2_WORDS.tip_escrow_note,
      price: wethBranch ? priceNow : null,
      info: liquityGasEscrowProv(escrowMove, coords),
      fmt: formatColl,
    });

    // Debt: the debt the previous event recorded, the interest (and any
    // management fee) since, the debt before this event, the event's move, its
    // upfront fee and any redistributed debt, the debt after, all at $1 face.
    const accrualTotal = accrual.total;
    const debtBeforeEvent = beforeDebt + accrualTotal;
    const redistDebt = exactDebtRedist(ctx);
    const opDebt = debtAfter - debtBeforeEvent - upfrontFee - redistDebt;
    // The dollars of the event's rows, the accrual and the debt before at the $1 face, each under a receipt in dollars
    // (the forks' sheet does the same).
    const faceUsdOf = (
      what: string,
      amount: number,
      row: { label: string; note?: string; kind?: "chain" | "derived" },
    ): Provenance => ({
      kind: "derived",
      words: V2_EVENT_NOTES.inDollars,
      summary: `${what}, in US dollars. The debt at its $1 face.${boldLine ? ` ${boldLine}.` : ""}`,
      formula: `${row.label} × $1`,
      inputs: faceRows(debtSym, amount, row),
    });
    const debtMovedWhat = `Debt (${debtSym}) this event moved`;
    const accrualWhat = `${accrual.batched ? "Interest and batch management fee" : "Interest"} since the previous event`;
    const accrualUsdProv = faceUsdOf(accrualWhat, accrualTotal, { label: accrualNoun(accrual), kind: "derived" });
    const split = accrual.batched && accrual.split;
    const interestUsdProv = split
      ? faceUsdOf("Interest since the previous event", accrual.interest, { label: "interest", kind: "derived" })
      : accrualUsdProv;
    const feeUsdProv = faceUsdOf("Batch management fee since the previous event", accrual.fee, {
      label: "management fee",
      kind: "derived",
    });
    const debtBeforeEventUsdProv = faceUsdOf(`Debt (${debtSym}) immediately before this event`, debtBeforeEvent, {
      label: "debt",
      note: "before this event",
      kind: "derived",
    });
    const debtRows: SheetRow[] = [];
    const debtFig = (n: number) => signed(n, fmtDebt(Math.abs(n)));
    if (Math.abs(opDebt) >= DUST_DEBT)
      debtRows.push({
        key: "event",
        label: sideWord("debt"),
        amount: {
          text: debtFig(opDebt),
          symbol: debtSym,
          // The receipt and the value it keys on go together, as on the
          // collateral's event row.
          ...(sheetDebtCp && Math.abs(Math.abs(sheetDebtCp.change) - Math.abs(opDebt)) < DUST_DEBT
            ? { info: sheetDebtCp.info, value: sheetDebtCp.value }
            : { info: aboutProv(debtMoveProv), ...differenceValue(Math.abs(opDebt), debtAfter) }),
        },
        usd: { ...faceParts(opDebt), info: faceUsdOf(debtMovedWhat, opDebt, { label: "debt moved", kind: "derived" }) },
        tip: TIP.debtEvent,
      });
    if (upfrontFee >= DUST_DEBT)
      debtRows.push({
        key: "upfront-fee",
        label: L2_WORDS.sheet_upfront_fee,
        amount: { text: fmtDebt(upfrontFee), symbol: debtSym, info: feeP?.info, value: feeP?.value },
        usd: {
          ...faceParts(upfrontFee),
          info: faceUsdOf(`Upfront Borrowing Fee (${debtSym}) added to the debt by this event`, upfrontFee, {
            label: "upfront fee",
          }),
        },
        tip: TIP.debtUpfront,
      });
    if (Math.abs(redistDebt) >= DUST_DEBT)
      debtRows.push({
        key: "redistribution",
        label: L2_WORDS.sheet_redistribution,
        amount: { text: debtFig(redistDebt), symbol: debtSym, info: debtRedistProv, value: formatExact(redistDebt) },
        usd: {
          ...faceParts(redistDebt),
          info: faceUsdOf(`Debt (${debtSym}) redistributed to this Trove`, redistDebt, {
            label: "redistributed debt",
            kind: "derived",
          }),
        },
        tip: TIP.debtRedist,
      });
    const debtCarry: EventSheet["sides"][number]["carry"] = [];
    if (prevCtx && beforeDebt > 0) {
      debtCarry.push({
        key: "last",
        label: SHEET_WORDS.last,
        amount: { text: fmtDebt(beforeDebt), symbol: debtSym, info: debtBeforeProv },
        usd: { ...faceParts(beforeDebt), info: debtFaceProv(debtSym, beforeDebt, "before", boldLine) },
        tip: TIP.debtLast,
      });
      if (accrualTotal >= DUST_DEBT)
        debtCarry.push({
          key: "interest",
          label: SHEET_WORDS.interest,
          usd: { ...faceParts(accrualTotal), info: accrualUsdProv },
          tip: TIP.debtInterest,
          sub: [
            {
              key: `interest-${debtSym}`,
              label: debtSym,
              note: L2_WORDS.sheet_face,
              amount: {
                text: fmtAccrued(accrual.batched && accrual.split ? accrual.interest : accrualTotal),
                symbol: debtSym,
                info: accrualProv,
              },
              usd: { ...faceParts(split ? accrual.interest : accrualTotal), info: interestUsdProv },
              tip: TIP.debtInterestAsset,
            },
            ...(accrual.batched && accrual.split && accrual.fee >= DUST_DEBT
              ? [
                  {
                    key: "fee",
                    label: L2_WORDS.sheet_fee,
                    amount: { text: fmtAccrued(accrual.fee), symbol: debtSym, info: accrualProv },
                    usd: { ...faceParts(accrual.fee), info: feeUsdProv },
                    tip: TIP.debtFee,
                  },
                ]
              : []),
          ],
        });
    }
    const debtSide: EventSheet["sides"][number] = {
      side: "debt",
      icons: [debtSym],
      carry: debtCarry,
      before:
        debtCarry.length > 0
          ? {
              key: "before",
              label: SHEET_WORDS.before,
              amount: { text: fmtDebt(debtBeforeEvent), symbol: debtSym, info: debtBeforeEventProv },
              usd: { ...faceParts(debtBeforeEvent), info: debtBeforeEventUsdProv },
              tip: TIP.debtBefore,
            }
          : undefined,
      rows: debtRows,
      total: {
        ...faceParts(debtAfter),
        ...(debtAfter > 0 ? {} : { text: "$0" }),
        info: debtFaceProv(debtSym, debtAfter, "after", boldLine),
      },
      totalAmount: { text: fmtDebt(debtAfter), symbol: debtSym, info: debtAfterProv },
      totalTip: TIP.debtTotal,
      untouched: debtUntouched,
    };

    // Risk: the collateral ratio and the price that liquidates the Trove;
    // Limits: its rate, the delegate's fee where it has one. Each swaps to its
    // change since the previous event. The redemption queue is read for today
    // alone, so an event states no debt in front.
    const prevAfter = prevCtx?.stateAfter;
    const prevCr = prevAfter && prevAfter.collateralRatio > 0 && prevAfter.debt > 0 ? prevAfter.collateralRatio : null;
    const disp = (cr: number) => 10000 / cr;
    const open = !isClose && exactDebtAfter(ctx) > 0;
    const pts = (a: number) => `${a.toFixed(2)} pts`;
    const sinceProv = (what: string, after: string, before: string): Provenance => ({
      kind: "derived",
      words: V2_EVENT_NOTES.changeSince,
      summary: `${what}. The figure after this event less the figure after the Trove's previous event.`,
      formula: "after this event − after the previous event",
      inputs: [
        { label: "after this event", value: after, kind: "derived", step: true },
        { label: "after the previous event", value: before, kind: "derived", step: true },
      ],
    });
    const liqOf = (coll: number, d: number) => (safety.mcr > 0 && coll > 0 && d > 0 ? (d * safety.mcr) / coll : null);
    const liqAfter = open ? safety.liqPriceAfter : null;
    const liqPrev = prevAfter ? liqOf(prevAfter.coll, prevAfter.debt) : null;
    const usd2 = (n: number) => `$${numberText(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const liqProv: Provenance = {
      kind: "chain-derived",
      words: V2_EVENT_NOTES.liquidationPrice,
      summary: `The ${collSym} price at which this Trove's LTV reaches the branch's Max LTV${safety.mcr > 0 ? `, ${fmtLtv(100 / safety.mcr, 2)}` : ""}. The debt divided by the collateral times the Max LTV, after this event.`,
      formula: LTV_LIQUIDATION_PRICE_FORMULA,
      inputs: [
        { label: "debt", value: `${fmtDebt(exactDebtAfter(ctx))} ${debtSym}`, kind: "chain", note: "after" },
        { label: "collateral", value: `${formatColl(collAfter)} ${collSym}`, kind: "chain", note: "after" },
        maxLtvInput(collSym),
        mcrInput(collSym),
      ],
    };
    const risk: SheetStat[] = [
      {
        key: "ratio",
        label: L2_WORDS.ltv,
        value: isClose
          ? { none: L2_WORDS.closed }
          : exactDebtAfter(ctx) === 0
            ? { none: "—" }
            : { text: formatRatio(afterCollRatio, mode, 2), info: crAfterProv },
        tone: open ? crColor(afterCollRatio, ctx.collateralType) : undefined,
        tip: TIP.ltv,
        change:
          open && prevCr != null
            ? {
                text: changeText(disp(afterCollRatio) - disp(prevCr), pts),
                info: sinceProv(
                  `${L2_WORDS.ltv} change since the previous event, in percentage points`,
                  `${formatExact(disp(afterCollRatio))}%`,
                  `${formatExact(disp(prevCr))}%`,
                ),
              }
            : null,
      },
      {
        key: "liquidates-at",
        label: L2_WORDS.liquidates_at,
        tip: TIP.liquidatesAt,
        value:
          liqAfter != null
            ? { text: usd2(liqAfter), info: liqProv }
            : { none: isClose ? L2_WORDS.closed : L2_WORDS.not_applicable },
        change:
          liqAfter != null && liqPrev != null
            ? {
                text: changeText(liqAfter - liqPrev, usd2),
                info: sinceProv(
                  "Liquidation price change since the previous event",
                  `$${formatExact(liqAfter)}`,
                  `$${formatExact(liqPrev)}`,
                ),
              }
            : null,
      },
    ];
    const rateBefore = stateBefore.annualInterestRate;
    const limits: SheetStat[] = [
      {
        key: "rate",
        label: L2_WORDS.interest_rate,
        tip: TIP.rate,
        value: isClose
          ? { none: L2_WORDS.closed }
          : rateAfter > 0
            ? { text: `${fmtRateNum(rateAfter)}%`, info: rateP?.info, value: rateP?.value }
            : { none: L2_WORDS.not_applicable },
        change:
          !isClose && rateAfter > 0 && rateBefore > 0
            ? {
                text: changeText(rateAfter - rateBefore, pts),
                info: sinceProv(
                  "Interest rate change since the previous event, in percentage points",
                  `${formatExact(rateAfter)}%`,
                  `${formatExact(rateBefore)}%`,
                ),
              }
            : null,
      },
      ...(ctx.isInBatch && batchFee && !isClose
        ? [
            {
              key: "delegate-fee",
              label: L2_WORDS.delegate_fee,
              tip: TIP.delegateFee,
              value: { text: `${fmtRateNum(batchFee.fee)}%`, info: batchFeeProv },
            },
          ]
        : []),
    ];
    const branch = LIQUITY_V2_BRANCHES[(collSym === "ETH" ? "WETH" : (collSym ?? "")).toLowerCase()];
    const paramProv = (what: string, pct: number): Provenance => ({
      kind: "chain",
      pclass: "state",
      words: V2_EVENT_NOTES.criticalRatio,
      summary: `The ${collSym} branch's ${what}: ${pct.toFixed(0)}%. A constant the branch's contracts were deployed with.`,
      contract: tmContract,
    });
    const params: SheetStat[] = branch
      ? [
          {
            key: "max-ltv",
            label: L2_WORDS.max_ltv,
            tip: TIP.maxLtv,
            value: {
              text: fmtLtv(100 / branch.mcr, 2),
              info: {
                kind: "derived",
                words: V2_EVENT_NOTES.maxLtv,
                summary: `The ${collSym} branch's Max LTV: ${fmtLtv(100 / branch.mcr, 2)}. 1 ÷ the branch's minimum collateral ratio (MCR), a constant its contracts were deployed with.`,
                formula: "1 ÷ MCR",
                inputs: [mcrInput(collSym)],
              },
            },
          },
          {
            key: "critical-ratio",
            label: L2_WORDS.critical_ratio,
            tip: TIP.criticalRatio,
            value: {
              text: `${(branch.ccr * 100).toFixed(0)}%`,
              info: paramProv("Critical Collateral Ratio (CCR)", branch.ccr * 100),
            },
          },
        ]
      : [];
    // A rate change states the year's interest and any management fee at the
    // new rate under Limits, the lines its rate cell carries.
    const rateSub =
      ctx.operation === "adjustTroveInterestRate" || ctx.operation === "setBatchManagerAnnualInterestRate"
        ? (rateCell(isClose).sub ?? [])
        : [];
    // Figures' Overview, under the two sides' totals.
    const topline: SheetStat[] = [risk[0], { ...limits[0], label: troveWords("first_view_rate") }];
    return {
      sides: [collSide, debtSide],
      topline: { figures: topline },
      footnotes: [escrowNote],
      panels: [
        { panel: "risk", rows: risk },
        {
          panel: "limits",
          rows: limits,
          breakdown: params,
          caption:
            rateSub.length > 0 ? (
              <span data-rate-yearly="">
                {rateSub.map((line, i) => (
                  <span key={i} className="block">
                    {line.content}
                  </span>
                ))}
              </span>
            ) : undefined,
        },
      ],
    };
  });
  return { cells, sheet };
}

/** A token amount's dollars at a price, as the rows show them, to the cent. */
function usdMoveProv(sym: string, amount: number, price: number, priceNote: string): Provenance {
  return {
    kind: "chain-derived",
    words: V2_EVENT_NOTES.heldPassedUsd,
    summary: `${sym} this event moved, in US dollars. The amount times Liquity's price for ${sym} at this block, as the rows show them.`,
    formula: "amount × price",
    inputs: [
      { label: "amount", value: `${amountText(amount)} ${sym}`, kind: "chain" },
      {
        label: "price",
        value: priceText(price),
        kind: "chain-derived",
        pclass: "oracle",
        note: priceNote,
      },
      productRow(amount, price),
    ],
  };
}

/** The event's own row on the sheet: what takes the balance before to the
 *  balance after, in dollars, less any redistribution. */
function eventMoveUsdProv(
  sym: string,
  total: number,
  before: number,
  redist: number,
  moved: number,
  /** `moved` before it was rounded to the cent. */
  exact: number,
  liquidation = false,
  /** The part of a liquidation's that is the owner's, on a row of its own. */
  surplus = 0,
): Provenance {
  const formula = `total − before${redist !== 0 ? " − redistribution" : ""}${surplus !== 0 ? " + surplus" : ""}`;
  return {
    kind: "derived",
    words: surplus !== 0 ? V2_EVENT_NOTES.heldUsdTaken : V2_EVENT_NOTES.heldUsdMoved,
    summary:
      surplus !== 0
        ? `${sym} this liquidation took, in US dollars. The balance after less the balance before and any redistribution, with the owner's surplus added back, at the price the liquidation used.`
        : liquidation
          ? `${sym} this liquidation moved, in US dollars. The balance after at Liquity's price for ${sym} at this block, less the balance before and any redistribution at the price the liquidation used.`
          : `${sym} this event moved, in US dollars. The balance after less the balance before and any redistribution, each at Liquity's price for ${sym} at this block.`,
    formula,
    inputs: [
      { label: "total", value: formatUsdValue(total), kind: "derived", step: true },
      { label: "before", value: formatUsdValue(before), kind: "derived", step: true },
      ...(redist !== 0
        ? [{ label: "redistribution", value: formatUsdValue(redist), kind: "derived" as const, step: true as const }]
        : []),
      ...(surplus !== 0
        ? [{ label: "surplus", value: formatUsdValue(surplus), kind: "derived" as const, step: true as const }]
        : []),
      {
        label: formula,
        value: `${moved < 0 ? "−" : ""}${formatUsdValue(Math.abs(moved))}`,
        kind: "derived",
        step: true,
        note: `to the cent, shown as ${sheetUsd(moved, false, exact)}`,
      },
    ],
  };
}

/** A balance's dollars at another event's price. */
function atPriceProv(sym: string, amount: number, price: number, when: string): Provenance {
  return {
    kind: "chain-derived",
    words: V2_EVENT_NOTES.heldUsdLast,
    summary: `${sym} held after ${when}, in US dollars. The amount times Liquity's price for ${sym} then, as the rows show them.`,
    formula: `collateral × price at ${when}`,
    inputs: [
      { label: "collateral", value: `${amountText(amount)} ${sym}`, kind: "chain" },
      { label: `price at ${when}`, value: priceText(price), kind: "chain-derived", pclass: "oracle" },
      productRow(amount, price),
    ],
  };
}

/** The collateral's move in dollars from the previous event's price to this
 *  event's: the balance before at this event's price less the same balance at
 *  the previous event's (the sheet's Before − Last). */
function marketMoveProv(sym: string, before: number, last: number, moved: number, exact: number): Provenance {
  return {
    kind: "derived",
    words: V2_EVENT_NOTES.marketMove,
    summary: `Market move. The change in Liquity's price for ${sym} from the previous event to this one, on the ${sym} the Trove held between them. No ${sym} moved.`,
    formula: "before − last",
    inputs: [
      { label: "before", value: formatUsdValue(before), kind: "derived", step: true },
      { label: "last", value: formatUsdValue(last), kind: "derived", step: true },
      {
        label: "before − last",
        value: `${moved < 0 ? "−" : ""}${formatUsdValue(Math.abs(moved))}`,
        kind: "derived",
        step: true,
        note: `to the cent, shown as ${sheetUsd(moved, true, exact)}`,
      },
    ],
  };
}

/** The redemption's redeemer, under the grid, linked to this redemption on
 *  its redeemer page. A
 *  row the timeline serves without one reads the sender of its transaction
 *  from the transaction's Trove operations (lib/liquity-v2/tx-troves.ts),
 *  once the card opens. */
export function LiquityRedeemerNote({
  ctx,
  txHash,
  blockNumber,
  eventId,
}: {
  ctx: LiquityContext;
  txHash: string;
  blockNumber?: number;
  /** The event's id on the Trove's timeline, which the redeemer page's row shares. */
  eventId: string;
}) {
  const isRedemption = ctx.operation === "redeemCollateral";
  const tx = useTxTroves(isRedemption && !ctx.redeemer ? txHash : "");
  const sent = tx?.rows.find((r) => r.operation === "redeemCollateral")?.transaction_from;
  const redeemer = ctx.redeemer ?? sent;
  if (!isRedemption || !redeemer) return null;
  const coords = { txHash, blockNumber };
  const summary = "Redeemer — the account that sent the transaction holding this redemption.";
  // The timeline's own field is the redemption event's; the fallback is the
  // transaction's `from`, which no log carries: the transaction page shows it.
  const addrProv: Provenance = ctx.redeemer
    ? {
        kind: "chain",
        pclass: "emitted",
        verify: txHash
          ? {
              kind: "etherscan",
              href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", txHash),
              text: "Confirm in the tx event logs",
            }
          : undefined,
        words: V2_EVENT_NOTES.redeemer,
        summary,
        contract: tmContractOf(TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()]),
        via: `${streamVia()} · redemption event`,
        inputs: eventInputs(coords),
      }
    : {
        kind: "chain",
        pclass: "input",
        verify: txHash
          ? {
              kind: "etherscan",
              href: explorerUrl(MAINNET_CHAIN_ID, "tx", txHash),
              text: "Confirm the From on the transaction page",
            }
          : undefined,
        words: V2_EVENT_NOTES.redeemer,
        summary,
        via: "GET /api/liquity-v2/tx/:hash/troves · transaction_from",
        inputs: eventInputs(coords),
      };
  return (
    <div className="px-5 py-2">
      <span className="text-xs text-rb-500">
        {L2_WORDS.redeemed_by}{" "}
        <Prov info={addrProv}>
          <LinkedAddress address={redeemer} href={redeemerEventHref(redeemer, eventId)} />
        </Prov>
      </span>
    </div>
  );
}
