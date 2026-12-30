// Liquity V1 (LUSD) provenance vocabulary (chain-state tier).
// ----------------------------------------------------------------------------
// Liquity V1's TroveUpdated(borrower, debt, coll, stake, operation) emits the
// Trove's ABSOLUTE debt + collateral after every change. That makes the after-
// values directly EMITTED from the chain (kind "chain", pclass "emitted") — stronger
// than Spark, where a balance is a replayed SUM of deltas. The BEFORE-values are the
// previous TroveUpdated's emitted values (kind "chain", one step less direct →
// pclass "indexed"), and the signed DELTA this event applied is after − before:
// deterministic arithmetic over two chain values, so kind "chain-derived" — it
// survives the chain-state gate (unlike Spark's derived before-values).
//
// Liquity V1 charges NO ongoing interest (a one-time borrowing fee only), so the
// emitted debt is the Trove's exact obligation, not a principal approximation. The
// live-read vocabulary (ratio, price, queue) lives in ./position-provenance.

import { priceOperand } from "@/lib/shared/price-operand";
import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { formatExact, formatExactFromString, groupDigits } from "@/lib/utils/format";
import { amountText, priceText } from "@/lib/shared/holder-usd-receipt";
import { EVENT_NOTES } from "@/lib/liquity/event-notes";
import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import { LIQUITY_V1_ADDRESSES } from "./asset-catalog";
import { V1_EVENT_NOTES, V1_TROVE_NOTES } from "./receipt-notes";
import { ratioConstantProv } from "./position-provenance";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { priceCell } from "@/lib/shared/sheet-usd-rows";
import { faceRows, faceUsdProv } from "@/lib/shared/flows-timeline-provenance";
import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { LiquityV1Draw, LiquityV1LiquidationSplit, LiquityV1RedemptionSplit } from "./event-figures";

const TROVE_MANAGER = { name: "Liquity V1 TroveManager", address: LIQUITY_V1_ADDRESSES.TROVE_MANAGER };

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const LIQUITY_V1_VIA = "captured Liquity V1 events (liquity_v1_*)";

export interface LiquityV1Coords {
  txHash?: string;
  blockNumber?: number;
  /** The price at the event's block in every digit the row holds. */
  priceExact?: string;
  wallet?: string;
}

const atBlock = (coords?: LiquityV1Coords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** Etherscan tx-logs link for an emitted event field — zero-RPC, link only. */
const txVerify = (coords?: LiquityV1Coords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

function eventInputs(coords: LiquityV1Coords | undefined): ProvInput[] {
  const inputs: ProvInput[] = [];
  if (coords?.wallet) inputs.push({ label: "borrower", value: coords.wallet, kind: "chain", note: "Trove owner" });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords?.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain",
      note: "captured log",
    });
  return inputs;
}

// ── Header: the signed collateral / debt this event applied ──────────────────
// TroveUpdated emits absolutes, not a delta, so the moved amount is after − before —
// deterministic arithmetic over two emitted values → "chain-derived" (survives the
// on-chain-only view). openTrove's delta is the full opening amount (before = 0).

/** Operand value a caller threads in (the same figure the card renders): a
 *  plain decimal string keeps its digits, grouped; a number prints as
 *  formatExact. Absent/non-numeric values leave the row label-only. */
const opVal = (v: number | string | null | undefined): string | undefined => {
  if (v == null) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return typeof v === "string" ? formatExactFromString(v.trim(), n) : formatExact(n);
};

/** Operand values for the delta reconstructions — pass the emitted after and
 *  the reconstructed previous-event value so the receipt traces both. */
export interface DeltaOps {
  after?: number | string | null;
  before?: number | string | null;
}

export const collDeltaProv = (coords: LiquityV1Coords, ops?: DeltaOps): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: EVENT_NOTES.heldMoved,
  verify: txVerify(coords),
  summary: `The ETH collateral this operation moved — the change in the Trove's emitted collateral across this event (after − the previous event's balance)${atBlock(coords)}. Absolute balances are emitted; the delta is exact arithmetic over two of them.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · TroveUpdated logs · Δ_coll · ÷10^18`,
  formula: "coll after − coll before",
  inputs: [
    {
      label: "coll after",
      value: opVal(ops?.after),
      kind: "chain",
      pclass: "emitted",
      note: "this TroveUpdated's _coll",
    },
    {
      label: "coll before",
      value: opVal(ops?.before),
      kind: "chain",
      pclass: "emitted",
      note: "the previous TroveUpdated's _coll",
    },
    ...eventInputs(coords),
  ],
});

export const debtDeltaProv = (coords: LiquityV1Coords, ops?: DeltaOps): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: EVENT_NOTES.owedMoved,
  verify: txVerify(coords),
  summary: `The LUSD debt this operation moved — the change in the Trove's emitted debt across this event (after − the previous event's debt)${atBlock(coords)}. Liquity V1 has no ongoing interest, so this is the exact debt change (draw / repay / fee / redemption).`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · TroveUpdated logs · Δ_debt · ÷10^18`,
  formula: "debt after − debt before",
  inputs: [
    {
      label: "debt after",
      value: opVal(ops?.after),
      kind: "chain",
      pclass: "emitted",
      note: "this TroveUpdated's _debt",
    },
    {
      label: "debt before",
      value: opVal(ops?.before),
      kind: "chain",
      pclass: "emitted",
      note: "the previous TroveUpdated's _debt",
    },
    ...eventInputs(coords),
  ],
});

// ── Detail: absolute after-values (directly emitted) ─────────────────────────

export const collAfterProv = (coords: LiquityV1Coords): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: EVENT_NOTES.heldAfter,
  verify: txVerify(coords),
  summary: `ETH collateral the Trove held AFTER this event — the absolute balance the TroveManager emitted at this event${atBlock(coords)}, scaled by 18 decimals. Emitted whole, not a reconstructed sum.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · TroveUpdated log · _coll · ÷10^18`,
  inputs: eventInputs(coords),
});

export const debtAfterProv = (coords: LiquityV1Coords): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: EVENT_NOTES.owedAfter,
  verify: txVerify(coords),
  summary: `LUSD debt the Trove owed AFTER this event — the absolute debt the TroveManager emitted at this event${atBlock(coords)}, scaled by 18 decimals. Interest-free protocol, so this is the Trove's whole debt (LUSD received + one-time fees + the 200 LUSD liquidation reserve).`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · TroveUpdated log · _debt · ÷10^18`,
  inputs: eventInputs(coords),
});

// ── Detail: before-values (the previous event's emitted absolute) ────────────

export const collBeforeProv = (coords: LiquityV1Coords): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: EVENT_NOTES.heldLast,
  summary: `ETH collateral the Trove held BEFORE this event — the absolute balance the previous event emitted for this borrower (the Trove's state entering this event), joined by block order${atBlock(coords)}. An emitted chain value, one step less direct than this event's own.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · previous TroveUpdated log · _coll · ÷10^18`,
  inputs: eventInputs(coords),
});

export const debtBeforeProv = (coords: LiquityV1Coords): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: EVENT_NOTES.owedLast,
  summary: `LUSD debt the Trove owed BEFORE this event — the absolute debt the previous event emitted for this borrower, joined by block order${atBlock(coords)}. An emitted chain value, one step less direct than this event's own.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · previous TroveUpdated log · _debt · ÷10^18`,
  inputs: eventInputs(coords),
});

// ── Liquidation forensics (the valued legs) ──────────────────────────────────
//
// V1 liquidates the whole Trove: all its debt cleared, and its collateral seized
// (to the Stability Pool or redistributed) but for the surplus a capped Recovery
// Mode liquidation sets aside for the owner (`liquidationSplit`). The ETH leg is valued at the protocol's
// own PriceFeed.lastGoodPrice captured at the event's block (mig 110) — the
// figure liquidate() itself read via fetchPrice() before acting. The LUSD leg
// needs no price: the protocol's own ICR math counts debt at $1 redemption
// face value (the convention of the Lifetime flows panel). The premium
// (seized ÷ cleared − 1) is what the Stability
// Pool depositors — or, in a redistribution, the surviving troves — realized.

/** The protocol's own ETH:USD at the event's block. */
export const atBlockPriceProv = (coords: LiquityV1Coords, priceUsd: number): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  words: V1_EVENT_NOTES.price,
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the PriceFeed.lastGoodPrice eth_call at block ${coords.blockNumber} against an archive node`
        : "Re-run the PriceFeed.lastGoodPrice eth_call against an archive node",
  },
  summary: `ETH:USD at this event's block — the protocol's own PriceFeed.lastGoodPrice (Chainlink with Tellor fallback), read at the block and captured into the index. liquidate() calls fetchPrice() before acting, so this IS the figure the TroveManager judged and executed this liquidation at — not a market approximation.`,
  contract: { name: "Liquity V1 PriceFeed", address: LIQUITY_V1_ADDRESSES.PRICE_FEED },
  via: "PriceFeed.lastGoodPrice eth_call at the event's block · ÷10^18",
  inputs: [
    {
      label: "ETH price",
      kind: "chain",
      ...priceOperand(priceUsd, coords.priceExact, { note: "lastGoodPrice, at block" }),
    },
    ...eventInputs(coords),
  ],
});

/** The ETH a liquidation took, or the ETH that left the Trove where its surplus was not read
 *  (`liquidationSplit`). */
export const liqTakenProv = (
  coords: LiquityV1Coords,
  ctx: LiquityV1Context,
  split: LiquityV1LiquidationSplit,
): Provenance => {
  const moved = collDeltaProv(coords, { after: ctx.collAfter, before: ctx.collBefore });
  if (split.state === "whole") return { ...moved, words: V1_EVENT_NOTES.liquidationTakenWhole };
  if (split.state === "unread") return { ...moved, words: V1_EVENT_NOTES.liquidationLeftUnread };
  return {
    kind: "chain-derived",
    pclass: split.from === "pool" ? "state" : "emitted",
    words: V1_EVENT_NOTES.liquidationTaken,
    verify: txVerify(coords),
    summary:
      "ETH the liquidation took — the Trove's collateral less the ETH this transaction set aside for the owner in the CollSurplusPool.",
    formula: "collateral − surplus",
    inputs: [
      { label: "collateral", value: opVal(ctx.collBefore), kind: "chain", note: "before" },
      { label: "surplus", value: opVal(split.surplusExact), kind: "chain" },
      ...eventInputs(coords),
    ],
  };
};

/** The ETH a liquidation set aside for the owner, by where it was read. */
export const liqSurplusProv = (
  coords: LiquityV1Coords,
  from: LiquityV1LiquidationSplit["from"],
  route?: { trovesInTx: number; share: "trove" | "transaction" } | null,
): Provenance =>
  from === "pool"
    ? {
        kind: "chain",
        pclass: "state",
        words: V1_EVENT_NOTES.leftAfterLiquidation,
        verify: txVerify(coords),
        summary:
          "Surplus to the owner — the ETH this transaction credited the owner in the CollSurplusPool. The owner claims it through BorrowerOperations.claimCollateral().",
        contract: COLL_SURPLUS_POOL,
        via: "the transaction's CollBalanceUpdated log for the owner, less the pool's balance for them the block before · ÷10^18",
        inputs: eventInputs(coords),
      }
    : liqRouteProv(coords, "surplus", route ?? undefined);

/** The seized-collateral leg — the ETH the liquidation took × the at-block price. `split`: part of the Trove's
 *  ETH was set aside for the owner. */
export const liqSeizedUsdProv = (
  coords: LiquityV1Coords,
  vals: { amount: string; priceUsd: number; split: boolean },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: V1_EVENT_NOTES.seizedUsd,
  formula: "collateral taken × price at block",
  verify: txVerify(coords),
  summary: vals.split
    ? "What the seized collateral was worth when the Trove was liquidated — the Trove's ETH less the ETH set aside for the owner in the CollSurplusPool, times the protocol's own PriceFeed price at the event's block."
    : "What the seized collateral was worth when the Trove was liquidated — the Trove's entire ETH (the previous TroveUpdated's emitted balance) times the protocol's own PriceFeed price at the event's block.",
  contract: TROVE_MANAGER,
  via: "collateral taken × lastGoodPrice at block",
  inputs: [
    {
      label: "collateral taken",
      value: groupDigits(vals.amount),
      kind: vals.split ? "chain-derived" : "chain",
      note: vals.split ? "the Trove's ETH less the surplus" : "the Trove's ETH entering the event",
    },
    {
      label: "price at block",
      kind: "chain",
      ...priceOperand(vals.priceUsd, coords.priceExact, { note: "PriceFeed.lastGoodPrice" }),
    },
    ...eventInputs(coords),
  ],
});

/** The cleared-debt leg — LUSD at the protocol's own $1 redemption face. */
export const liqClearedFaceProv = (coords: LiquityV1Coords, vals: { amount: string }): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  words: TROVE_NOTES.debtUsd,
  rule: "Each unit of the cleared debt counts as $1, its redemption face value.",
  verify: txVerify(coords),
  summary: `What the cleared debt counts as — the trove's entire LUSD obligation (the previous TroveUpdated's emitted debt) at the $1 redemption face value the protocol itself uses: the ICR math that judged this liquidation (collateral × price ÷ debt) counts each LUSD as one dollar, and redemptions enforce that face on chain. No market price for LUSD is asserted.`,
  contract: TROVE_MANAGER,
  via: "debt · $1 redemption face (the protocol's own ICR denominator)",
  inputs: [
    {
      label: "debt cleared",
      value: groupDigits(vals.amount),
      kind: "chain",
      note: "the trove's LUSD entering the event",
    },
    ...eventInputs(coords),
  ],
});

/** The seized-collateral leg and the premium where the surplus was not read: neither can be stated. */
export const liqSeizedUnreadProv = (coords: LiquityV1Coords, leg: "seized" | "premium"): Provenance => ({
  kind: "chain-derived",
  words: leg === "seized" ? V1_EVENT_NOTES.seizedUnread : V1_EVENT_NOTES.overDebtUnread,
  summary:
    leg === "seized"
      ? "What the liquidation took is the Trove's collateral less the ETH set aside for the owner in the CollSurplusPool, and that ETH was not read."
      : "The premium divides what the liquidation took by the debt it cleared, and the ETH set aside for the owner was not read.",
  inputs: eventInputs(coords),
});

/** The premium — seized ÷ cleared − 1. `capped`: the liquidation left the owner a surplus. */
export const liqPremiumProv = (
  coords: LiquityV1Coords,
  vals: { seizedUsd: string; clearedUsd: string; capped: boolean },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: vals.capped ? V1_EVENT_NOTES.overDebtCapped : V1_EVENT_NOTES.overDebt,
  formula: "seized ÷ cleared − 1",
  verify: txVerify(coords),
  summary: vals.capped
    ? "The premium realized on this liquidation — seized collateral value over cleared debt, minus one. Recovery Mode liquidated a Trove above the 110% minimum, so it gave up collateral worth 110% of its debt, and the CollSurplusPool holds the rest."
    : "The premium realized on this liquidation — seized collateral value over cleared debt, minus one. The liquidation took the whole Trove, so this is its collateral ratio at liquidation minus 100%: what the Stability Pool depositors (or, in a redistribution, the surviving Troves) gained for absorbing the debt.",
  contract: TROVE_MANAGER,
  via: "seized ÷ cleared − 1 · both legs at the block's own figures",
  inputs: [
    { label: "seized", value: vals.seizedUsd, kind: "chain", note: "collateral taken × price at block" },
    { label: "cleared", value: vals.clearedUsd, kind: "chain", note: "debt at $1 face" },
    ...eventInputs(coords),
  ],
});

// ── Position card: current Trove state ───────────────────────────────────────

export const positionCollateralProv = (atBlockNum?: number): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: TROVE_NOTES.collateralLogged,
  summary: `ETH collateral the Trove currently holds — the latest absolute balance the TroveManager emitted for this borrower${atBlockNum ? ` at block ${atBlockNum}` : ""}. Emitted whole.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · latest TroveUpdated log · _coll · ÷10^18`,
});

export const positionDebtProv = (atBlockNum?: number): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: V1_TROVE_NOTES.debtLogged,
  summary: `LUSD debt the Trove currently owes — the latest absolute debt the TroveManager emitted for this borrower${atBlockNum ? ` at block ${atBlockNum}` : ""}.`,
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · latest TroveUpdated log · _debt · ÷10^18`,
});

// ── Closed-life peaks — the terminal card's headline figures ──────────────────
//
// A closed or liquidated life ends at zero, so its card face carries what it
// held at its height: the LARGEST of the absolute balances the TroveUpdated
// events emitted across that life. Each candidate is an emitted whole (V1
// emits absolutes, not deltas); the index selects the maximum. The two peaks
// are each their own lifetime maximum — the collateral peak and the debt peak
// can come from different moments of the life.

export const peakCollateralProv = (): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: V1_TROVE_NOTES.peakCollateral,
  summary:
    "The highest ETH collateral this Trove life recorded — the largest of the absolute balances the TroveManager emitted across the life's TroveUpdated events. Its own lifetime maximum: the debt peak beside it can come from a different moment.",
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · max(_coll) over this life's TroveUpdated logs · ÷10^18`,
});

export const peakDebtProv = (): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: V1_TROVE_NOTES.peakDebt,
  summary:
    "The highest LUSD debt this Trove life recorded — the largest of the absolute debts the TroveManager emitted across the life's TroveUpdated events. Interest-free, so every candidate is an exact obligation; its own lifetime maximum, from whichever moment the debt peaked.",
  contract: TROVE_MANAGER,
  via: `${LIQUITY_V1_VIA} · max(_debt) over this life's TroveUpdated logs · ÷10^18`,
});

// ── The event's receipt (/api/chain/liquity-v1/event) ─────────────────────────
//
// Figures the TroveUpdated stream does not carry, read from the event's
// transaction receipt: the borrowing fee, the LUSD the owner received or burned,
// the reserve, where a liquidation's debt and ETH went, and the PriceFeed price
// at the end of the block, which values the collateral ratio either side.

const BORROWER_OPS = { name: "Liquity V1 BorrowerOperations", address: LIQUITY_V1_ADDRESSES.BORROWER_OPERATIONS };
const LUSD_TOKEN = { name: "LUSD", address: LIQUITY_V1_ADDRESSES.LUSD };
const RECEIPT_VIA = "the transaction receipt, read over RPC";

/** The PriceFeed's ETH price at the end of the event's block. */
export const eventPriceProv = (coords: LiquityV1Coords, priceUsd: number): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the PriceFeed.lastGoodPrice eth_call at block ${coords.blockNumber} against an archive node`
        : "Re-run the PriceFeed.lastGoodPrice eth_call against an archive node",
  },
  words: V1_EVENT_NOTES.price,
  summary: `ETH price at this event's block — Liquity V1's PriceFeed.lastGoodPrice (Chainlink, with Tellor as fallback) read at the end of the block. The TroveManager and BorrowerOperations value collateral at this price.`,
  contract: { name: "Liquity V1 PriceFeed", address: LIQUITY_V1_ADDRESSES.PRICE_FEED },
  via: "PriceFeed.lastGoodPrice eth_call at the event's block · ÷10^18",
  inputs: [
    {
      label: "ETH price",
      kind: "chain",
      ...priceOperand(priceUsd, coords.priceExact, { note: "lastGoodPrice, at block" }),
    },
    ...eventInputs(coords),
  ],
});

/** Collateral value at the event's price. */
export const collUsdAtBlockProv = (
  coords: LiquityV1Coords,
  vals: { coll: string; priceUsd: number; side: "before" | "after" },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: V1_EVENT_NOTES.collateralUsd,
  summary: `Collateral value ${vals.side} this event, in USD — the Trove's ETH ${vals.side} the event times the PriceFeed price at this block.`,
  formula: "collateral × price at block",
  inputs: [
    { label: "collateral", value: opVal(vals.coll), kind: "chain", note: vals.side },
    { label: "price at block", kind: "chain", pclass: "oracle", ...priceOperand(vals.priceUsd, coords.priceExact) },
  ],
});

/** What a surplus claim paid the owner, valued at the price at the claim's block. `ethExact`: the amount's decimal
 *  string, where the read carries one. */
export const claimPaidUsdProv = (
  coords: LiquityV1Coords,
  vals: { eth: number; ethExact?: string | null; priceUsd: number },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: V1_EVENT_NOTES.collateralMovedUsd,
  summary:
    "ETH the claim paid the owner, in USD — the amount the CollSurplusPool sent, times the PriceFeed price at the claim's block.",
  formula: "ETH paid × price at block",
  inputs: [
    { label: "ETH paid", value: vals.ethExact ?? formatExact(vals.eth), kind: "chain" },
    { label: "price at block", kind: "chain", pclass: "oracle", ...priceOperand(vals.priceUsd, coords.priceExact) },
    ...eventInputs(coords),
  ],
});

/** Collateral ratio either side of the event, both at this block's price. */
export const ratioAtBlockProv = (
  coords: LiquityV1Coords,
  vals: { coll: string; debt: string; priceUsd: number; side: "before" | "after" },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: V1_EVENT_NOTES.ratio,
  summary: `Collateral ratio ${vals.side} this event — the Trove's ETH ${vals.side} the event, valued at the PriceFeed price at this block, divided by its LUSD debt counted at $1. The same formula the TroveManager checks against the 110% minimum.`,
  formula: "collateral × price ÷ debt",
  inputs: [
    { label: "collateral", value: opVal(vals.coll), kind: "chain", note: vals.side },
    { label: "debt", value: opVal(vals.debt), kind: "chain", note: vals.side },
    { label: "price at block", kind: "chain", pclass: "oracle", ...priceOperand(vals.priceUsd, coords.priceExact) },
    ...eventInputs(coords),
  ],
});

/** The one-time borrowing fee, emitted by BorrowerOperations. */
export const borrowingFeeProv = (coords: LiquityV1Coords, fee: string): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: EVENT_NOTES.fee,
  verify: txVerify(coords),
  summary: `Borrowing fee — the one-time fee this draw added to the Trove's debt, from BorrowerOperations' LUSDBorrowingFeePaid log for this borrower. The fee's LUSD is minted to LQTY stakers.`,
  contract: BORROWER_OPS,
  via: `${RECEIPT_VIA} · LUSDBorrowingFeePaid(_borrower, _LUSDFee) · ÷10^18`,
  inputs: [{ label: "fee", value: fee, kind: "chain", pclass: "emitted" }, ...eventInputs(coords)],
});

/** How an open's or a draw's debt added divides: the row's debt change and the receipt's fee (`drawOf`). */
export interface DrawSplitOps {
  debtAdded: string;
  fee: string;
  open: boolean;
}

/** LUSD minted to the borrower on an open or a draw; `split`, where the card has the row beside the read, names
 *  how the debt added divides. */
export const lusdReceivedProv = (coords: LiquityV1Coords, amount: string, split?: DrawSplitOps): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: split?.open ? V1_EVENT_NOTES.receivedOnOpen : V1_EVENT_NOTES.received,
  verify: txVerify(coords),
  summary: `LUSD the owner received — the LUSD minted to the borrower in this transaction, from the LUSD token's Transfer log out of the zero address. The debt added is this plus the borrowing fee (and on an open, the 200 LUSD reserve).`,
  contract: LUSD_TOKEN,
  via: `${RECEIPT_VIA} · Transfer(0x0 → borrower) · ÷10^18`,
  inputs: [
    { label: "minted", value: amount, kind: "chain", pclass: "emitted" },
    ...(split
      ? [
          {
            label: "added debt",
            value: opVal(split.debtAdded),
            kind: "chain-derived" as const,
            pclass: "indexed" as const,
            note: "TroveUpdated _debt after − before",
          },
          {
            label: "borrowing fee",
            value: opVal(split.fee),
            kind: "chain" as const,
            pclass: "emitted" as const,
            note: "LUSDBorrowingFeePaid _LUSDFee",
          },
        ]
      : []),
    ...eventInputs(coords),
  ],
});

/** The 200 LUSD reserve (LUSD_GAS_COMPENSATION): minted to the GasPool at the
 *  open, held there while the Trove is open, burned at a close or a full
 *  redemption, paid to the liquidator at a liquidation. */
export const reserveProv = (
  coords: LiquityV1Coords,
  how: "minted" | "burned" | "redeemed" | "paid" | "held",
): Provenance =>
  how === "held"
    ? {
        kind: "chain-derived",
        pclass: "state",
        words: V1_EVENT_NOTES.reserveHeld,
        verify: {
          kind: "recompute",
          text: "Every open mints 200 LUSD to the GasPool and every close burns it: read the open's or the close's LUSD Transfer logs.",
        },
        summary: `Liquidation reserve held by the GasPool${atBlock(coords)} — the 200 LUSD (LUSD_GAS_COMPENSATION) minted into the Trove's debt at its open and held by the GasPool since. It counts in the debt and the collateral ratio; no event between the open and the close moves it.`,
        contract: { name: "Liquity V1 GasPool", address: LIQUITY_V1_ADDRESSES.GAS_POOL },
        via: "the protocol constant LUSD_GAS_COMPENSATION (200 LUSD) · held since the open",
        inputs: eventInputs({ blockNumber: coords.blockNumber }),
      }
    : {
        kind: "chain",
        pclass: "emitted",
        words: {
          minted: V1_EVENT_NOTES.reserveMinted,
          burned: V1_EVENT_NOTES.reserveBurned,
          redeemed: V1_EVENT_NOTES.reserveRedeemed,
          paid: V1_EVENT_NOTES.reservePaid,
        }[how],
        verify: txVerify(coords),
        summary: {
          minted:
            "Liquidation reserve — 200 LUSD minted to the GasPool when the Trove opened, from the LUSD token's Transfer log. It counts in the debt and pays whoever liquidates the Trove; on a close or a full redemption it is burned.",
          burned:
            "Liquidation reserve burned — the 200 LUSD the GasPool held for this Trove, burned when it closed, from the LUSD token's Transfer log. It cancels the last 200 LUSD of the debt, so the owner repaid the debt less 200.",
          redeemed:
            "Liquidation reserve burned — the 200 LUSD the GasPool held for this Trove, burned when a redemption cleared the rest of its debt, from the LUSD token's Transfer log. It cancels the last 200 LUSD of the debt (TroveManager._redeemCloseTrove).",
          paid: "Liquidation reserve paid to the liquidator — the 200 LUSD the GasPool held for this Trove, sent to the address that called the liquidation, from the LUSD token's Transfer log. The debt the liquidation cleared includes it.",
        }[how],
        contract: LUSD_TOKEN,
        via: `${RECEIPT_VIA} · Transfer(${how === "minted" ? "0x0 → GasPool" : how === "paid" ? "GasPool → liquidator" : "GasPool → 0x0"}) · ÷10^18`,
        inputs: eventInputs(coords),
      };

/** LUSD the owner burned on a close. */
export const ownerRepaidProv = (coords: LiquityV1Coords, amount: string): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: V1_EVENT_NOTES.repaidToClose,
  verify: txVerify(coords),
  summary: `LUSD the owner repaid — the LUSD burned from the borrower's wallet in this transaction, from the LUSD token's Transfer log into the zero address.`,
  contract: LUSD_TOKEN,
  via: `${RECEIPT_VIA} · Transfer(borrower → 0x0) · ÷10^18`,
  inputs: [{ label: "burned", value: amount, kind: "chain", pclass: "emitted" }, ...eventInputs(coords)],
});

/** Where a liquidation's debt and ETH went. */
export const liqRouteProv = (
  coords: LiquityV1Coords,
  leg: "stability pool debt" | "stability pool eth" | "liquidator" | "redistributed" | "surplus",
  l?: { trovesInTx: number; share: "trove" | "transaction" },
): Provenance => {
  const split = l != null && l.trovesInTx > 1 && l.share === "trove";
  const base = liqRouteLeg(coords, leg);
  if (!split) return base;
  const share = `This is this Trove's share of the ${l.trovesInTx} Troves the transaction liquidated, replayed from each Trove's TroveLiquidated log in the order the TroveManager applied them; the shares add up to the transaction's logs.`;
  return { ...base, kind: "chain-derived", summary: [base.summary, share].join(" ") };
};

const liqRouteLeg = (
  coords: LiquityV1Coords,
  leg: "stability pool debt" | "stability pool eth" | "liquidator" | "redistributed" | "surplus",
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  words: {
    "stability pool debt": V1_EVENT_NOTES.poolRepaid,
    "stability pool eth": V1_EVENT_NOTES.poolPaid,
    liquidator: V1_EVENT_NOTES.liquidatorPaid,
    redistributed: V1_EVENT_NOTES.sharedOut,
    surplus: V1_EVENT_NOTES.leftAfterLiquidation,
  }[leg],
  verify: txVerify(coords),
  summary: {
    "stability pool debt":
      "Debt the Stability Pool cleared — the LUSD burned out of the Stability Pool in this liquidation, from the LUSD token's Transfer log into the zero address.",
    "stability pool eth":
      "ETH the Stability Pool received — the ActivePool's EtherSent log to the Stability Pool in this liquidation. Its depositors share it in proportion to their deposits.",
    liquidator:
      "Liquidator's compensation — the 200 LUSD reserve the GasPool paid out (LUSD Transfer log) and 0.5% of the liquidated ETH the ActivePool sent (EtherSent log) to the address that called the liquidation.",
    redistributed:
      "Redistributed to other Troves — the liquidation's debt and ETH the Stability Pool did not cover: the TroveManager's Liquidation log totals less what the Stability Pool burned and received. Every other open Trove takes a share in proportion to its collateral.",
    surplus:
      "Surplus to the owner — ETH the ActivePool sent to the CollSurplusPool in this liquidation (EtherSent log). A Recovery Mode liquidation takes collateral worth 110% of the debt and leaves the rest there for the owner to claim.",
  }[leg],
  contract: TROVE_MANAGER,
  via: `${RECEIPT_VIA} · Transfer / EtherSent / Liquidation logs · ÷10^18`,
  inputs: eventInputs(coords),
});

/** The operands a redemption's leg receipts carry, from the split every site draws (`redemptionSplit`). */
export interface RedemptionLegVals {
  debt: string | number;
  priceUsd: number;
  coll: string;
  /** The ETH taken from the Trove, as the split states it. */
  taken: string | number;
  /** The CollSurplusPool's credit as a decimal string, once its read lands: the split keys on it. */
  surplus: string | null;
}

export const redemptionLegVals = (ctx: LiquityV1Context, split: LiquityV1RedemptionSplit): RedemptionLegVals => ({
  debt: split.lusdRedeemedExact ?? split.lusdRedeemed,
  priceUsd: split.price,
  coll: ctx.collBefore,
  taken: split.ethToRedeemerExact ?? split.ethToRedeemer,
  surplus: split.ethFrom === "surplus" ? split.ethSurplusExact : null,
});

const REDEMPTION_FEE_NOTE =
  "The redeemer receives it less the redemption fee, which TroveManager.redeemCollateral sends to LQTY staking.";
const COLL_SURPLUS_POOL = { name: "Liquity V1 CollSurplusPool", address: LIQUITY_V1_ADDRESSES.COLL_SURPLUS_POOL };

/** A redemption's ETH taken from the Trove and a full redemption's surplus. Once the CollSurplusPool read
 *  lands, the surplus is its credit and the ETH taken the collateral less it. */
export const redemptionLegProv = (
  coords: LiquityV1Coords,
  leg: "redeemer" | "surplus",
  vals: RedemptionLegVals,
): Provenance => {
  const collateral: ProvInput = { label: "collateral", value: opVal(vals.coll), kind: "chain", note: "before" };
  if (leg === "redeemer")
    return vals.surplus != null
      ? {
          kind: "chain-derived",
          pclass: "state",
          words: V1_EVENT_NOTES.redemptionTaken,
          summary: `ETH taken from the Trove — the Trove's collateral less the ETH this transaction credited the owner in the CollSurplusPool. ${REDEMPTION_FEE_NOTE}`,
          formula: "collateral − surplus credited",
          inputs: [
            collateral,
            { label: "surplus credited", value: opVal(vals.surplus), kind: "chain", pclass: "state" },
            ...eventInputs(coords),
          ],
        }
      : {
          kind: "chain-derived",
          pclass: "oracle",
          words: V1_EVENT_NOTES.redemptionTaken,
          summary: `ETH taken from the Trove — the debt the redeemer's LUSD cancelled, divided by the PriceFeed price at this block. On a full redemption the last 200 LUSD of the debt is the reserve the GasPool burns, so the redeemer pays for the debt less 200. ${REDEMPTION_FEE_NOTE}`,
          formula: "LUSD redeemed ÷ price at block",
          inputs: [
            { label: "LUSD redeemed", value: opVal(vals.debt), kind: "chain" },
            {
              label: "price at block",
              kind: "chain",
              pclass: "oracle",
              ...priceOperand(vals.priceUsd, coords.priceExact),
            },
            ...eventInputs(coords),
          ],
        };
  return vals.surplus != null
    ? {
        kind: "chain",
        pclass: "state",
        words: V1_EVENT_NOTES.leftAfterRedemption,
        verify: txVerify(coords),
        summary:
          "ETH left over — the ETH this transaction credited the owner in the CollSurplusPool when the full redemption closed the Trove. The owner claims it through BorrowerOperations.claimCollateral().",
        contract: COLL_SURPLUS_POOL,
        via: "the transaction's CollBalanceUpdated log for the owner, less the pool's balance for them the block before · ÷10^18",
        inputs: eventInputs(coords),
      }
    : {
        kind: "chain-derived",
        pclass: "oracle",
        words: V1_EVENT_NOTES.leftAfterRedemption,
        summary:
          "ETH left over — the Trove's collateral less the ETH taken from it. A fully redeemed Trove closes and this ETH moves to the CollSurplusPool, where the owner claims it through BorrowerOperations.claimCollateral().",
        formula: "collateral − ETH taken",
        inputs: [
          collateral,
          { label: "ETH taken", value: opVal(vals.taken), kind: "chain-derived", pclass: "oracle" },
          ...eventInputs(coords),
        ],
      };
};

/** A redemption's net outcome for the owner. */
export const redemptionNetProv = (
  coords: LiquityV1Coords,
  vals: {
    debt: string | number;
    eth: string | number;
    priceUsd: number;
    when: "redemption" | "today";
    /** The price now is the last one stored: the live read failed. */
    stale?: boolean;
  },
): Provenance => ({
  kind: "derived",
  words:
    vals.when === "redemption"
      ? EVENT_NOTES.redemptionNet
      : vals.stale
        ? V1_EVENT_NOTES.redemptionNetStored
        : EVENT_NOTES.redemptionNetNow,
  summary:
    vals.when === "redemption"
      ? "Net outcome at the redemption price — the debt cancelled, counted at $1 per LUSD, less the ETH taken from the Trove, valued at the PriceFeed price at this block."
      : "Net outcome at the latest block's price — the debt cancelled, counted at $1 per LUSD, less the ETH taken from the Trove, valued at the PriceFeed price at the latest block.",
  formula: "debt cancelled − ETH taken × price",
  inputs: [
    { label: "debt cancelled", value: opVal(vals.debt), kind: "chain" },
    { label: "ETH taken", value: opVal(vals.eth), kind: "chain-derived" },
    {
      label: vals.when === "redemption" ? "price at block" : "price now",
      ...priceOperand(vals.priceUsd, coords.priceExact),
      kind: "chain",
      pclass: "oracle",
    },
    ...eventInputs(coords),
  ],
});

/** The reserve a Trove opens with, which a close or a full redemption burns. */
const RESERVE_ROW: ProvInput = {
  label: "liquidation reserve",
  value: "200 LUSD",
  kind: "chain",
  note: "LUSD_GAS_COMPENSATION, minted to the GasPool",
};

/** What a close took from the owner's wallet: the debt less the reserve. */
export const closeRepaidProv = (coords: LiquityV1Coords, debtBefore: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: V1_EVENT_NOTES.repaidToClose,
  verify: txVerify(coords),
  summary:
    "LUSD the owner repaid to close — the Trove's debt less the 200 LUSD liquidation reserve, which the GasPool burns in the same transaction (BorrowerOperations.closeTrove).",
  contract: BORROWER_OPS,
  formula: "debt before − 200 LUSD reserve",
  inputs: [
    { label: "debt before", value: debtBefore, kind: "chain", pclass: "emitted" },
    RESERVE_ROW,
    ...eventInputs(coords),
  ],
});

/** LUSD the owner received on an open or a draw, from the indexed row: the
 *  debt added less the borrowing fee and, on an open, the 200 LUSD reserve. */
export const drawReceivedProv = (
  coords: LiquityV1Coords,
  v: { debtAdded: string; fee: string; open: boolean },
): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: v.open ? V1_EVENT_NOTES.receivedOnOpen : V1_EVENT_NOTES.received,
  verify: txVerify(coords),
  summary: v.open
    ? "LUSD the owner received — the debt the open added, less the one-time borrowing fee and the 200 LUSD liquidation reserve (gas compensation) minted to the GasPool. Both stay in the Trove's debt."
    : "LUSD the owner received — the debt the draw added, less the one-time borrowing fee, which stays in the Trove's debt.",
  contract: BORROWER_OPS,
  via: `${LIQUITY_V1_VIA} · TroveUpdated Δ_debt − LUSDBorrowingFeePaid._LUSDFee${v.open ? " − 200" : ""} · ÷10^18`,
  formula: v.open ? "added debt − borrowing fee − 200 LUSD reserve" : "added debt − borrowing fee",
  inputs: [
    {
      label: "added debt",
      value: opVal(v.debtAdded),
      kind: "chain-derived",
      pclass: "indexed",
      note: "TroveUpdated _debt after − before",
    },
    {
      label: "borrowing fee",
      value: opVal(v.fee),
      kind: "chain",
      pclass: "emitted",
      note: "LUSDBorrowingFeePaid _LUSDFee",
    },
    ...(v.open ? [RESERVE_ROW] : []),
    ...eventInputs(coords),
  ],
});

/** The receipt for an open's or a draw's LUSD received (`drawOf`): the Transfer once the read lands, the row's
 *  arithmetic before. Every site that states the figure takes its receipt from here. */
export function receivedProv(coords: LiquityV1Coords, ctx: LiquityV1Context, d: LiquityV1Draw): Provenance {
  const open = ctx.eventType === "openTrove";
  return d.from === "read"
    ? lusdReceivedProv(coords, d.received, {
        debtAdded: ctx.debtDelta,
        fee: d.fee,
        open,
      })
    : drawReceivedProv(coords, { debtAdded: ctx.debtDelta, fee: d.fee, open });
}

// ── The CollSurplusPool: a full redemption's leftover ETH ─────────────────────

/** ETH a full redemption (or a capped Recovery Mode liquidation) left the owner,
 *  read at the head. */
export const surplusClaimableProv = (s: {
  pool: string;
  blockNumber: number;
  claimableRaw: string;
  claimed: { block: number | null; txHash: string | null } | null;
}): Provenance => ({
  kind: "chain",
  pclass: "state",
  words: s.claimed ? V1_TROVE_NOTES.surplusClaimed : V1_TROVE_NOTES.surplus,
  summary: s.claimed
    ? "Surplus claimed — the ETH this Trove's closing left in the CollSurplusPool, which the owner has since claimed through BorrowerOperations.claimCollateral()."
    : "Claimable collateral — the ETH left over when this Trove closed, held in the CollSurplusPool until the owner claims it through BorrowerOperations.claimCollateral().",
  contract: { name: "Liquity V1 CollSurplusPool", address: s.pool },
  via: `the closing transaction's CollBalanceUpdated log for the owner, less the pool's balance for them the block before; ${
    s.claimed
      ? `a later CollBalanceUpdated(owner, 0)${s.claimed.block != null ? ` at block ${s.claimed.block.toLocaleString("en-US")}` : ""} is the claim`
      : `getCollateral(owner) at block ${s.blockNumber.toLocaleString("en-US")} still holds it`
  }`,
  source: { block: s.blockNumber },
  scaling: { raw: s.claimableRaw, from: "call", places: 18, why: "ETH has 18 decimals" },
});

export const surplusUsdProv = (claimable: number, priceUsd: number, stale = false): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: stale ? V1_TROVE_NOTES.surplusUsdStored : V1_TROVE_NOTES.surplusUsd,
  summary: stale
    ? "Claimable collateral in USD — the ETH still claimable times the PriceFeed's lastGoodPrice (the fetchPrice simulation failed), as the rows show them, to the cent."
    : "Claimable collateral in USD — the ETH still claimable times the PriceFeed price now, as the rows show them, to the cent.",
  formula: "claimable ETH × price",
  inputs: [
    { label: "claimable ETH", value: `${amountText(claimable)} ETH`, kind: "chain", pclass: "state" },
    {
      label: "price",
      value: priceText(priceUsd),
      kind: "chain",
      pclass: "oracle",
      note: stale ? "PriceFeed.lastGoodPrice, the last fetchPrice result @ head" : "PriceFeed.fetchPrice @ head",
    },
  ],
});

// ── The event sheet (ui-jobs 330) ────────────────────────────────────────────

/** Collateral an event moved, in dollars, at the PriceFeed price at its block. */
export const sheetMoveUsdProv = (coords: LiquityV1Coords, vals: { amount: string; priceUsd: number }): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: V1_EVENT_NOTES.collateralMovedUsd,
  summary: "ETH moved, in USD — the amount times the PriceFeed price at this block.",
  formula: "amount × price at block",
  inputs: [
    { label: "amount", value: vals.amount, kind: "chain" },
    { label: "price at block", kind: "chain", pclass: "oracle", ...priceOperand(vals.priceUsd, coords.priceExact) },
    ...eventInputs(coords),
  ],
});

/** Debt an event moved, in dollars, at LUSD's $1 face. */
export const sheetFaceUsdProv = (what: string, amount: string | number): Provenance => ({
  kind: "chain-derived",
  words: TROVE_NOTES.debtUsd,
  summary: `${what}, in USD — the LUSD counted at the $1 redemption face value the protocol uses.`,
  formula: "LUSD × $1",
  inputs: faceRows("LUSD", amount, { label: "LUSD" }),
});

/** The debt a full redemption cancelled, in its two parts. */
export const redemptionDebtSplitProv = (debtBefore: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: V1_EVENT_NOTES.clearedWithReserve,
  summary:
    "Debt cancelled — a full redemption's debt in two parts: the redeemer's LUSD paid for all of it except the last 200 LUSD, the liquidation reserve, which the GasPool burned (TroveManager._redeemCloseTrove).",
  formula: "debt before − 200 LUSD reserve",
  inputs: [{ label: "debt before", value: debtBefore, kind: "chain", pclass: "emitted" }, RESERVE_ROW],
});

/** The ETH price at which the Trove's ratio meets the 110% minimum. */
export const sheetLiqPriceProv = (
  coords: LiquityV1Coords,
  vals: { debt: string; coll: string; mcr: string },
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words: V1_TROVE_NOTES.liquidationPrice,
  summary: `Liquidation price — the ETH price at which this Trove's collateral ratio meets the minimum, ${vals.mcr}: the debt times the minimum ratio, divided by the collateral, after this event.`,
  formula: "debt × minimum ratio ÷ collateral",
  contract: TROVE_MANAGER,
  inputs: [
    { label: "debt", value: `${vals.debt} LUSD`, kind: "chain", note: "after" },
    { label: "collateral", value: `${vals.coll} ETH`, kind: "chain", note: "after" },
    { label: "minimum ratio", value: vals.mcr, kind: "chain", pclass: "state", note: "TroveManager.MCR constant" },
  ],
});

/** The debt above the minimum debt: what could be repaid before the Trove
 *  falls to it. */
export const sheetToMinimumProv = (debt: string, minimum: string): Provenance => ({
  kind: "chain-derived",
  words: V1_EVENT_NOTES.toMinimum,
  summary: `LUSD above the minimum — the debt above the ${minimum} LUSD minimum a Trove must keep (1,800 LUSD of net debt plus the 200 LUSD liquidation reserve), counting the debt after this event.`,
  formula: "debt − minimum debt",
  inputs: [
    { label: "debt", value: `${debt} LUSD`, kind: "chain", note: "after" },
    {
      label: "minimum debt",
      value: `${minimum} LUSD`,
      kind: "chain",
      pclass: "state",
      note: "BorrowerOperations MIN_NET_DEBT + reserve",
    },
  ],
});

/** A level on either side of the event, as the sheet states it. */
export interface Across {
  after: string;
  before: string;
}

/** A level's change across the event, measured against the Trove's state
 *  before it. */
const acrossProv = (what: string, level: string, v: Across, words = EVENT_NOTES.change): Provenance => ({
  kind: "derived",
  words,
  summary: `${what} — the figure after this event less the figure before it, with the Trove's state before this event as the previous event left it.`,
  formula: `${level} after − ${level} before`,
  inputs: [
    { label: `${level} after`, value: v.after, kind: "chain-derived" },
    { label: `${level} before`, value: v.before, kind: "chain-derived" },
  ],
});

export const sheetRatioChangeProv = (v: Across): Provenance =>
  acrossProv(
    "Collateral ratio change across this event, in percentage points, both at this block's price",
    "ratio",
    v,
    V1_EVENT_NOTES.changeAtPrice,
  );
export const sheetLiqPriceChangeProv = (v: Across): Provenance =>
  acrossProv("Liquidation price change across this event", "liquidation price", v);
export const sheetToMinimumChangeProv = (v: Across): Provenance =>
  acrossProv("Change in the LUSD above the minimum debt across this event", "debt above the minimum", v);

export const minimumRatioProv = (): Provenance =>
  ratioConstantProv("Minimum collateral ratio (MCR), 110%", "MCR", V1_TROVE_NOTES.minimumRatio);
export const recoveryRatioProv = (): Provenance =>
  ratioConstantProv(
    "Critical collateral ratio (CCR), 150%, the system ratio below which Recovery Mode starts",
    "CCR",
    V1_TROVE_NOTES.criticalRatio,
  );

/** ETH's dollars on the V1 sheet (ui-jobs 743): the amount × the PriceFeed's
 *  price as shown, named at the event's block, to the cent. */
export function liquityV1EthUsdCell(
  what: "move" | "before" | "after",
  amount: number,
  price: number | null,
  block: number | null,
) {
  const at = block != null ? ` at block ${block.toLocaleString("en-US")}` : " at this event's block";
  const cell = priceCell(
    what === "move"
      ? "ETH moved, in USD"
      : what === "before"
        ? "Collateral before this event, in USD"
        : "Collateral after this event, in USD",
    { symbol: "ETH", amount, price, block, priceNote: `Liquity V1's PriceFeed, ETH/USD${at}` },
    { amountNote: "as the event's row states it", via: "the PriceFeed at the event's block" },
  );
  const words = what === "move" ? V1_EVENT_NOTES.collateralMovedUsd : V1_EVENT_NOTES.collateralUsd;
  return cell.cents == null ? cell : { ...cell, info: { ...cell.info, words } };
}

/** The debt either side of an event in dollars, at LUSD's $1 face. */
export const debtUsdAtEventProv = (amount: string | number, which: "before" | "after"): Provenance => ({
  ...faceUsdProv("LUSD", amount, which),
  words: TROVE_NOTES.debtUsd,
});
