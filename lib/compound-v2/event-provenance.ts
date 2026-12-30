// Compound V2 (Ethereum L1) provenance vocabulary.
// ----------------------------------------------------------------------------
// Original Compound V2: twenty governance-listed cToken markets, every action
// a typed cToken event. Three replay lanes with DIFFERENT step classes — the
// grading is the point:
//   • emitted — fields the event itself carries (amounts, mintTokens,
//     accountBorrows, seizeTokens). accountBorrows is special: the borrower's
//     TOTAL debt after the event, interest accrued to that moment INCLUDED
//     (per-BLOCK accrual, settled on every market touch), emitted verbatim.
//   • state   — the cToken balance: the full-Transfer replay equals the
//     accountTokens slot (`balanceOf`) at every block, archive-verifiable
//     (proven wei-exact against chain before the index shipped: legacy cWBTC,
//     32,837 transfers genesis→head, Σ holder balances == totalSupply with
//     diff 0). The three seize_* legs are part of this lane — a seizure moves
//     cTokens like any Transfer, it just wasn't the borrower's act.
//   • indexed — the supply PRINCIPAL: Σ(mint − redeem) over captured events;
//     no on-chain slot holds it (a full exit nets negative by earned interest).
// The interpreted figures Compound's own UI showed (borrow capacity, net APY)
// are deliberately absent — they would be layers.
//
// Values replay the captured compound_v2_* events. The `contract` is the
// per-market cToken (passed in as `coords.ctoken`) — each market is its own
// contract.

import { allDigits } from "@/lib/shared/leg-rows";
import { AAVE_EVENT_NOTES } from "@/lib/aave-family/receipt-notes";
import {
  COMPTROLLER_EVENT_NOTES,
  COMPTROLLER_POSITION_NOTES,
  marketBalanceNote,
} from "@/lib/comptroller/receipt-notes";
import { changeRows, weightedRates, type WeightedLeg } from "@/lib/shared/leg-rows";
import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import {
  COMPOUND_V2_BLOCKS_PER_YEAR,
  COMPOUND_V2_YEAR_DOCS,
  COMPOUND_V2_YEAR_SOURCE,
} from "@/lib/compound-v2/rate-year";
import { COMPOUND_V2_APY_FORMULA, COMPOUND_V2_BLOCKS_PER_DAY, COMPOUND_V2_DAYS_PER_YEAR } from "@/lib/comptroller/apy";
import {
  compoundV2OracleContract,
  compoundV2PriceRowNote,
  type CompoundV2PriceRead,
} from "@/lib/compound-v2/usd-receipt";
import { holderUsdReceipt, priceText } from "@/lib/shared/holder-usd-receipt";
import { compoundV2EthPriceNote, compoundV2PriceNote } from "@/lib/compound-v2/price-notes";

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const COMPOUND_V2_VIA = "captured cToken events (compound_v2_*)";

export interface CompoundV2Coords {
  txHash?: string;
  blockNumber?: number;
  /** The market's cToken address — the contract every value cites. */
  ctoken?: string;
  /** cToken label, e.g. "cDAI" (catalog-labeled: cSAI / cWBTC2 for the two
   *  collisions the chain's own symbol() cannot separate). */
  marketLabel?: string;
  /** Position owner. */
  account?: string;
}

const ctokenContract = (coords?: CompoundV2Coords) => ({
  name: coords?.marketLabel ? `cToken (${coords.marketLabel})` : "cToken",
  address: coords?.ctoken ?? "0x0000000000000000000000000000000000000000",
});

/** A market's cToken by its catalog address; the name alone where the
 *  caller has none. */
const cTokenOf = (cSym?: string, ctoken?: string) =>
  ctoken
    ? { name: cSym ? `cToken (${cSym})` : "cToken", address: ctoken }
    : { name: cSym ? `cToken (${cSym})` : "cToken" };

const atBlock = (coords?: CompoundV2Coords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** Log-anatomy via segment: `field: <raw>` when the transform delivered the
 *  log's raw integer, plain `field` until it does. */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Etherscan tx-logs link for an emitted event field — zero-RPC, link only. */
const txVerify = (coords?: CompoundV2Coords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** State-read proof: re-run the named cToken view yourself (an archive node
 *  for a historical block). */
const stateVerify = (method: string, block?: number | null): ProvVerify => ({
  kind: "recompute",
  text:
    block != null
      ? `Re-run the cToken.${method} eth_call at block ${block} against an archive node`
      : `Re-run the cToken.${method} eth_call against any node`,
});

function eventInputs(coords: CompoundV2Coords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.account) inputs.push({ label: "account", value: coords.account, kind: "chain", note: "position owner" });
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

/** The emitting event + param behind each action's underlying `amount`. */
const AMOUNT_ORIGIN: Record<string, { event: string; param: string }> = {
  mint: { event: "Mint", param: "mintAmount" },
  redeem: { event: "Redeem", param: "redeemAmount" },
  borrow: { event: "Borrow", param: "borrowAmount" },
  repay: { event: "RepayBorrow", param: "repayAmount" },
};

// ── per-event deltas (emitted) ───────────────────────────────────────────────

/** Signed underlying amount this event moved (the event's own amount param). */
export const assetsDeltaProv = (
  sym: string,
  eventType: "mint" | "redeem" | "borrow" | "repay",
  coords: CompoundV2Coords,
  raw?: string | null,
): Provenance => {
  const o = AMOUNT_ORIGIN[eventType];
  return {
    kind: "chain",
    words:
      eventType === "mint" || eventType === "redeem" ? AAVE_EVENT_NOTES.suppliedMoved : AAVE_EVENT_NOTES.borrowedMoved,
    pclass: "emitted",
    verify: txVerify(coords),
    summary: `The ${sym} this operation moved — the amount the event itself carries, exactly as the cToken emitted it${atBlock(coords)}, scaled by the underlying's decimals. Decoded from the log, never recomputed.`,
    contract: ctokenContract(coords),
    via: `${COMPOUND_V2_VIA} · ${o.event} log · ${fieldSeg(o.param, raw)}`,
    inputs: eventInputs(coords),
  };
};

/** cTokens this mint/redeem created or burned (mintTokens / redeemTokens). */
export const cTokensDeltaProv = (
  cSym: string,
  eventType: "mint" | "redeem",
  coords: CompoundV2Coords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_EVENT_NOTES.tokensMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${cSym} this operation ${eventType === "mint" ? "created" : "burned"} — the cToken amount the event itself carries, exactly as the cToken emitted it${atBlock(coords)}, scaled by the cToken's 8 decimals. The cToken is the position's receipt token; its balance × the exchange rate is the underlying claim.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · ${eventType === "mint" ? "Mint" : "Redeem"} log · ${fieldSeg(eventType === "mint" ? "mintTokens" : "redeemTokens", raw)}`,
  inputs: eventInputs(coords),
});

/** cTokens moved by a wallet↔wallet Transfer (the standard ERC-20 amount). */
export const transferAmountProv = (
  cSym: string,
  direction: "in" | "out",
  coords: CompoundV2Coords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  words: direction === "in" ? COMPTROLLER_EVENT_NOTES.tokensReceived : COMPTROLLER_EVENT_NOTES.tokensSent,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${cSym} this transfer moved ${direction === "in" ? "into" : "out of"} the position — the amount the ERC-20 Transfer event itself carries, exactly as the cToken emitted it${atBlock(coords)}, scaled by the cToken's 8 decimals. cTokens are freely transferable: moving them moves the underlying claim, with no mint/redeem event.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · Transfer log · ${fieldSeg("amount", raw)}`,
  inputs: eventInputs(coords),
});

/** The emitted accountBorrows — the borrower's TOTAL debt after this event.
 *  A liquidation's comes from the repay leg the liquidation itself emitted
 *  (one on-chain liquidation emits BOTH RepayBorrow and LiquidateBorrow; the
 *  index pairs them into one row). */
export const accountBorrowsProv = (
  sym: string,
  coords: CompoundV2Coords,
  raw?: string | null,
  fromLiquidation?: boolean,
): Provenance => ({
  kind: "chain",
  words: marketBalanceNote("debt", "after"),
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Total ${sym} debt the position owed AFTER this event — the \`accountBorrows\` field the cToken emitted verbatim${atBlock(coords)}. Interest accrued up to this moment is INCLUDED (Compound V2 accrues per block and settles interest before every borrow/repay), so this is the contract's own reckoning of the debt.${
    fromLiquidation
      ? " On a liquidation the figure comes from the RepayBorrow log the liquidation itself emitted in the same transaction (liquidateBorrowFresh calls repayBorrowFresh internally) — one event, one row."
      : ""
  }`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · ${fromLiquidation ? "same-tx RepayBorrow log (the liquidation's own repay leg)" : "Borrow/RepayBorrow log"} · ${fieldSeg("accountBorrows", raw)}`,
  inputs: eventInputs(coords),
});

/** Debt BEFORE this event = the emitted accountBorrows ∓ the event's own
 *  amount — two emitted fields of the SAME log, one subtraction. */
export const debtBeforeProv = (
  sym: string,
  eventType: "borrow" | "repay" | "liquidation",
  coords: CompoundV2Coords,
): Provenance => {
  const repayLike = eventType !== "borrow";
  return {
    kind: "chain-derived",
    words: marketBalanceNote("debt", "before"),
    pclass: "emitted",
    verify: txVerify(coords),
    summary: `Total ${sym} debt the position owed BEFORE this event — the log's own \`accountBorrows\` (after) ${repayLike ? "plus" : "minus"} its own \`${repayLike ? "repayAmount" : "borrowAmount"}\`: two emitted fields of the same log, one subtraction. The gap between this figure and the PREVIOUS event's after-value is interest that accrued between the two events (per-block accrual) — real, not a replay artifact.`,
    contract: ctokenContract(coords),
    via: `accountBorrows ${repayLike ? "+" : "−"} ${repayLike ? "repayAmount" : "borrowAmount"} (same log)`,
    formula: "after − change",
    inputs: eventInputs(coords, [
      { label: "after", kind: "chain", pclass: "emitted", note: "the log's own accountBorrows" },
      { label: "change", kind: "chain", pclass: "emitted", note: "the log's own amount (signed)" },
    ]),
  };
};

/** Debt repaid by the liquidator (LiquidateBorrow `repayAmount`). */
export const liqDebtRepaidProv = (sym: string, coords: CompoundV2Coords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: AAVE_EVENT_NOTES.cleared,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Debt (${sym}) the liquidator repaid in this liquidation — exactly as the borrowed market's cToken emitted it${atBlock(coords)}, scaled by the underlying's decimals. Capped by the close factor (50% of one borrowed market per liquidation), which is why liquidations here are PARTIAL and the account usually lives on. The debt movement itself is the same-transaction RepayBorrow log the liquidation emitted — merged into this one row.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · LiquidateBorrow log · ${fieldSeg("repayAmount", raw)}`,
  inputs: eventInputs(coords),
});

/** Collateral-market cTokens seized in a liquidation (`seizeTokens` — the SUM
 *  of the liquidator's leg and, where the market has a seize share, the
 *  protocol's burned cut). `share` is false for the seven markets without one
 *  (compoundV2HasSeizeShare); undefined where the collateral is not named. */
export const seizeTokensProv = (
  cSym: string,
  coords: CompoundV2Coords,
  raw?: string | null,
  share?: boolean,
): Provenance => ({
  kind: "chain",
  words: share === true ? COMPTROLLER_EVENT_NOTES.tokensSeizedShared : COMPTROLLER_EVENT_NOTES.tokensSeized,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Collateral seized in this liquidation — ${cSym} (the collateral market's receipt token) taken from the borrower, exactly as the borrowed market's cToken emitted it${atBlock(coords)}, scaled by the cToken's 8 decimals. ${share === false ? "This market's cToken takes no protocol share, so the whole figure is one Transfer to the liquidator in the same transaction, and it appears on the collateral market's balance lane as a seizure." : "This figure is the SUM of the seizure's two legs: the liquidator's share and the protocol's own cut (protocolSeizeShare), which is burned. Each leg is its own Transfer in the same transaction, so both also appear on the collateral market's balance lane — as seizures, not as transfers the borrower made."}`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · LiquidateBorrow log · ${fieldSeg("seizeTokens", raw)}`,
  inputs: eventInputs(coords),
});

const SEIZE_LEG_NOTES = {
  seize_out: COMPTROLLER_EVENT_NOTES.seizedByLiquidator,
  seize_in: COMPTROLLER_EVENT_NOTES.seizedAsLiquidator,
  seize_burn: COMPTROLLER_EVENT_NOTES.seizedByProtocol,
};

/** One NAMED seizure leg (seize_out / seize_in / seize_burn) — a Transfer log
 *  the index attributed to a same-tx LiquidateBorrow, bounded between the
 *  liquidation's own repay leg and the LiquidateBorrow itself. `share` as on
 *  `seizeTokensProv`. */
export const seizeLegProv = (
  cSym: string,
  leg: "seize_out" | "seize_in" | "seize_burn",
  coords: CompoundV2Coords,
  raw?: string | null,
  share?: boolean,
): Provenance => ({
  kind: "chain-derived",
  words: SEIZE_LEG_NOTES[leg],
  pclass: "emitted",
  verify: txVerify(coords),
  summary:
    leg === "seize_out"
      ? `${cSym} taken from this position in a liquidation seizure — the borrower→liquidator Transfer leg the seize emitted${atBlock(coords)}, scaled by the cToken's 8 decimals. The leg is attributed to the same-transaction LiquidateBorrow (its position between the liquidation's repay leg and the LiquidateBorrow log is the chain fact), so it renders as collateral being TAKEN — not as a transfer the borrower made.`
      : leg === "seize_in"
        ? `${cSym} this wallet received as the liquidator in a seizure — the borrower→liquidator Transfer leg the seize emitted${atBlock(coords)}, scaled by the cToken's 8 decimals, attributed to the same-transaction LiquidateBorrow. Worth the repaid debt plus the liquidation incentive${share === false ? ": this market takes no protocol share, so the liquidator receives every seized cToken" : ", less the protocol's own burned cut"}.`
        : `The protocol's cut of this seizure — the borrower→cToken Transfer leg (protocolSeizeShare, 2.8% of the seize), burned: totalSupply drops and no wallet receives it${atBlock(coords)}. A real loss to the borrower with no counterparty. Liquidations before the protocolSeizeShare upgrade (2021) have no such leg.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · Transfer log (seize leg, paired to same-tx LiquidateBorrow) · ${fieldSeg("amount", raw)}`,
  inputs: eventInputs(coords),
});

/** The header's per-leg receipt for the lanes that also carry a spine token
 *  flank — the shared switch extracted so the card's echo calls the identical
 *  builder with the identical args. Liquidation (two legs, its own delta
 *  shape) and the borrower-loss seize_out/seize_burn legs (no spine flank —
 *  the card renders them on the warning icon, not a token row) stay in the
 *  header's own branches; this covers mint/redeem/borrow/repay (underlying),
 *  transfer_in/transfer_out and seize_in (cToken). */
export function movedDeltaProv(
  eventType: string,
  marketSymbol: string,
  cSym: string,
  coords: CompoundV2Coords,
  raw?: string | null,
  share?: boolean,
): Provenance | undefined {
  switch (eventType) {
    case "mint":
    case "redeem":
    case "borrow":
    case "repay":
      return assetsDeltaProv(marketSymbol, eventType, coords, raw);
    case "transfer_in":
    case "transfer_out":
      return transferAmountProv(cSym, eventType === "transfer_in" ? "in" : "out", coords, raw);
    case "seize_in":
      return seizeLegProv(cSym, "seize_in", coords, raw, share);
    default:
      return undefined;
  }
}

// ── liquidation forensics (oracle-at-block, mig 151) ─────────────────────────
// The valued two-leg breakdown of a liquidation at Compound's OWN
// getUnderlyingPrice captured at the event block — ETH-denominated before the
// oracle migration at block 10,678,764, USD after (each leg summary names the
// unit). The premium is a ratio of two SAME-BLOCK legs, so it is
// numeraire-invariant and lands on the liquidation incentive read at that block.

/** The oracle-at-block price of one market's underlying — the same
 *  getUnderlyingPrice the Comptroller reads for its liquidation math, from
 *  whichever oracle comptroller.oracle() had registered at the event block. */
export const liqAtBlockPriceProv = (sym: string, numeraire: "ETH" | "USD", coords: CompoundV2Coords): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_EVENT_NOTES.price,
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run comptroller.oracle() at block ${coords.blockNumber}, then that oracle's getUnderlyingPrice for this market at the same block`
        : "Re-run comptroller.oracle() then that oracle's getUnderlyingPrice for this market",
  },
  summary: `${sym} priced in ${numeraire} at the liquidation's own block — Compound's oracle \`getUnderlyingPrice\`, read from whichever oracle \`comptroller.oracle()\` had registered at that block (governance swapped it ~6× over the protocol's life, so it is resolved per block, never pinned to head). This is the SAME price the Comptroller used for the seizure math in this very transaction. Before block 10,678,764 the oracle speaks ETH (getUnderlyingPrice(cETH) == 1.0); after it, USD — this leg is ${numeraire}.`,
  contract: compoundV2OracleContract(),
  via: `comptroller.oracle() · getUnderlyingPrice${atBlock(coords)}`,
  inputs: eventInputs(coords),
});

/** A market's USD price at an ordinary event's block, as the Lifetime flows
 *  panel reads it (/api/compound-v2/prices-at, the archive for a pair not
 *  stored): the oracle's getUnderlyingPrice there, over its USDC price in
 *  the oracle's ETH years. */
export const priceAtBlockProv = (sym: string, coords: CompoundV2Coords): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_EVENT_NOTES.price,
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run comptroller.oracle() at block ${coords.blockNumber}, then that oracle's getUnderlyingPrice for this market at the same block`
        : "Re-run comptroller.oracle() then that oracle's getUnderlyingPrice for this market",
  },
  summary: `${sym} price in USD at this event's block — Compound's oracle \`getUnderlyingPrice\` for this market, read from whichever oracle \`comptroller.oracle()\` had registered at that block. Before block 10,678,764 the oracle speaks ETH, and the dollar figure is that price over the oracle's USDC price at the same block.`,
  contract: compoundV2OracleContract(),
  via: `comptroller.oracle() · getUnderlyingPrice${atBlock(coords)}`,
  inputs: eventInputs(coords),
});

/** A liquidation leg's rows: the amount × the oracle-at-block price as
 *  shown, the product to the cent in USD (six decimals in the oracle's ETH
 *  years), from the shared helper. */
function liqLegRows(
  sym: string,
  numeraire: "ETH" | "USD",
  coords: CompoundV2Coords,
  vals: { amount: number; price: number; cSymbol: string; amountNote: string },
): Pick<Provenance, "formula" | "inputs"> {
  const { prov } = holderUsdReceipt({
    what: "",
    legs: [
      {
        token: sym,
        amount: vals.amount,
        amountNote: vals.amountNote,
        price: vals.price,
        priceNote:
          numeraire === "ETH"
            ? compoundV2EthPriceNote(vals.cSymbol, coords.blockNumber)
            : compoundV2PriceNote(vals.cSymbol, coords.blockNumber),
        priceContract: compoundV2OracleContract(),
      },
    ],
    block: coords.blockNumber ?? null,
    via: "",
    numeraire,
  });
  return { formula: prov.formula, inputs: eventInputs(coords, prov.inputs) };
}

/** Seized-collateral leg value — seizeTokens × the collateral cToken's
 *  exchangeRateStored(at block) → underlying, valued at that market's
 *  oracle-at-block price, as the rows show them. */
export const liqSeizedValueProv = (
  collSym: string,
  numeraire: "ETH" | "USD",
  coords: CompoundV2Coords,
  vals: { amount: number; price: number; cSymbol: string },
): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_EVENT_NOTES.seizedWorth,
  pclass: "oracle",
  verify: txVerify(coords),
  summary: `What the seized ${collSym} collateral was worth in ${numeraire} at the liquidation's block — the emitted seizeTokens (8-dp cTokens) converted to underlying by the collateral cToken's \`exchangeRateStored\` read at the block, then valued at that market's oracle \`getUnderlyingPrice\` at the same block, ${numeraire === "ETH" ? "to six decimals" : "to the cent"} from the rows as shown. Every leg is a chain read from the block the liquidation fired; today's price never enters.`,
  contract: compoundV2OracleContract(),
  via: "seizeTokens × exchangeRateStored → underlying × oracle price (all at block)",
  ...liqLegRows(collSym, numeraire, coords, { ...vals, amountNote: "seizeTokens × exchangeRateStored → underlying" }),
});

/** Cleared-debt leg value — the covered repayAmount valued at the debt market's
 *  oracle-at-block price, as the rows show them. */
export const liqClearedValueProv = (
  debtSym: string,
  numeraire: "ETH" | "USD",
  coords: CompoundV2Coords,
  vals: { amount: number; price: number; cSymbol: string },
): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_EVENT_NOTES.clearedWorth,
  pclass: "oracle",
  verify: txVerify(coords),
  summary: `What the cleared ${debtSym} debt was worth in ${numeraire} at the liquidation's block — the \`repayAmount\` the liquidator covered (the LiquidateBorrow log's own field), valued at the debt market's oracle \`getUnderlyingPrice\` read at the same block, ${numeraire === "ETH" ? "to six decimals" : "to the cent"} from the rows as shown. Capped by the close factor (≤50% of one borrowed market per liquidation), so this is the covered slice.`,
  contract: compoundV2OracleContract(),
  via: "repayAmount × oracle price (both at block)",
  ...liqLegRows(debtSym, numeraire, coords, { ...vals, amountNote: "LiquidateBorrow repayAmount" }),
});

/** The realized premium = seized ÷ cleared − 1 — the ratio that should
 *  reproduce the liquidation incentive read at the same block. */
export const liqPremiumProv = (
  coords: CompoundV2Coords,
  vals: { seized: string; cleared: string; numeraire: "ETH" | "USD" },
): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.premium,
  pclass: "oracle",
  summary: `The premium the seizure realized — the seized collateral value (${vals.seized}) over the cleared debt value (${vals.cleared}), minus one. Both legs are valued in ${vals.numeraire} at the SAME block, so the ratio is numeraire-invariant: it lands on the liquidation incentive the Comptroller enforced at that block (shown beneath it) whether the era priced in ETH or USD. This is the whole self-audit — a well-sized seizure reproduces the incentive exactly; one small enough for the settled legs to quantize visibly does not.`,
  contract: compoundV2OracleContract(),
  via: "seized value ÷ cleared value − 1 (both at block)",
  formula: "seized ÷ cleared − 1",
  inputs: eventInputs(coords, [
    {
      label: "seized",
      value: vals.seized,
      kind: "chain-derived",
      pclass: "oracle",
      note: "the seized leg's product as its receipt shows it",
    },
    {
      label: "cleared",
      value: vals.cleared,
      kind: "chain-derived",
      pclass: "oracle",
      note: "the cleared leg's product as its receipt shows it",
    },
  ]),
});

/** The liquidation incentive read at the event block — the Comptroller constant
 *  the premium above should reproduce (1.05 in 2019→~Mar 2020, 1.08 after; READ
 *  at-block, never assumed). */
export const liqIncentiveRefProv = (coords: CompoundV2Coords): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_EVENT_NOTES.incentive,
  pclass: "state",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run comptroller.liquidationIncentiveMantissa() at block ${coords.blockNumber} against an archive node`
        : "Re-run comptroller.liquidationIncentiveMantissa() against any node",
  },
  summary: `The liquidation incentive the Comptroller enforced at this block — \`liquidationIncentiveMantissa\` read at the event block, not assumed. Governance raised it from 1.05 (a 5% bonus) to 1.08 (8%) around March 2020, so an early liquidation carries the smaller premium; reading at-block is the point. The realized premium above should reproduce this figure exactly for a well-sized seizure.`,
  contract: { name: "Comptroller (Unitroller)", address: "0x3d9819210a31b4961b30ef54be2aed79b9c9cd3b" },
  via: `comptroller.liquidationIncentiveMantissa()${atBlock(coords)}`,
  inputs: eventInputs(coords),
});

// ── running balances (the three lanes) ───────────────────────────────────────

/** Exact cToken balance AFTER this event — the full-Transfer replay. */
export const cTokensAfterProv = (cSym: string, coords: CompoundV2Coords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_EVENT_NOTES.tokensAfter,
  pclass: "state",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Re-run the cToken balanceOf eth_call at block ${coords.blockNumber} against an archive node — the full-Transfer replay matches exactly`
        : "Re-run the cToken balanceOf eth_call — the full-Transfer replay matches exactly",
  },
  summary: `${cSym} the position held AFTER this event — replayed from EVERY cToken Transfer touching this wallet (mint/redeem legs, wallet↔wallet moves, the named seizure legs), in log order up to this block${atBlock(coords)}. This equals the cToken's own accountTokens slot — \`balanceOf\` at this block — exactly (proven wei-exact against chain: Σ holder balances == totalSupply across the full genesis→head Transfer history).`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · Σ ±amount across Transfer logs${raw ? ` = ${raw}` : ""}`,
  inputs: eventInputs(coords),
});

/** cToken balance BEFORE this event = after − this event's own cToken delta. */
export const cTokensBeforeProv = (cSym: string, coords: CompoundV2Coords): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_EVENT_NOTES.tokensBefore,
  pclass: "state",
  verify: stateVerify("balanceOf", coords.blockNumber != null ? coords.blockNumber - 1 : null),
  summary: `${cSym} the position held BEFORE this event — the after-balance minus this event's own cToken amount (after − change), reconstructed in the browser from the replayed after and the logged delta. Same slot-exact basis as the after: it equals \`balanceOf\` just before this event.`,
  contract: ctokenContract(coords),
  via: "cToken balance after − amount",
  formula: "after − change",
  inputs: eventInputs(coords, [
    { label: "after", kind: "chain", pclass: "state", note: `replayed ${cSym} balance after this event` },
    { label: "change", kind: "chain", pclass: "emitted", note: "this event's own cToken amount (signed)" },
  ]),
});

/** The two numbers a supply is the product of, as the contracts keep them:
 *  their product ÷ 10^18 is the supply in the asset's smallest unit. */
const supplyRows = (at: "before" | "after", cSym: string, tokens?: string, rate?: string): ProvInput[] => [
  {
    label: `cTokens ${at}`,
    ...(tokens ? { value: tokens } : {}),
    kind: "chain",
    pclass: "state",
    note: `replayed ${cSym} balance ${at} this event, in the token's smallest unit${tokens ? "" : ": not on this row"}`,
  },
  {
    label: "rate",
    ...(rate ? { value: rate } : {}),
    kind: "chain",
    pclass: "state",
    note: `exchangeRateStored at this block${rate ? "" : ": not on this row"}`,
  },
];

/** Supply balance AFTER this event = cTokens after × exchangeRateStored at
 *  the block. */
export const supplyAfterProv = (
  sym: string,
  cSym: string,
  coords: CompoundV2Coords,
  raw?: { supplyAfter?: string; exchangeRate?: string; cTokensAfter?: string },
): Provenance => ({
  kind: "chain-derived",
  words: marketBalanceNote("supply", "after"),
  pclass: "state",
  verify: {
    kind: "recompute",
    text:
      coords.blockNumber != null
        ? `Read balanceOf and exchangeRateStored on the cToken at block ${coords.blockNumber} against an archive node; their product ÷ 10^18 is this figure`
        : "Read balanceOf and exchangeRateStored on the cToken at the event's block; their product ÷ 10^18 is this figure",
  },
  summary: `${sym} the position held AFTER this event${atBlock(coords)}, interest included — its exact ${cSym} balance times the market's exchangeRateStored at the block, floored as the cToken floors it. The rate is read at the block, or taken from the block's own Mint or Redeem (amount ÷ cTokens) where those pin it to under half a cent on this balance.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · ${cSym} balance × exchangeRateStored${raw?.exchangeRate ? ` (${raw.exchangeRate})` : ""}${raw?.supplyAfter ? ` = ${raw.supplyAfter}` : ""}`,
  formula: "cTokens after × rate ÷ 10^18",
  inputs: eventInputs(coords, supplyRows("after", cSym, raw?.cTokensAfter, raw?.exchangeRate)),
});

/** Supply balance BEFORE this event = cTokens before × the same block's rate. */
export const supplyBeforeProv = (
  sym: string,
  cSym: string,
  coords: CompoundV2Coords,
  raw?: { exchangeRate?: string; cTokensBefore?: string },
): Provenance => ({
  kind: "chain-derived",
  words: marketBalanceNote("supply", "before"),
  pclass: "state",
  summary: `${sym} the position held just BEFORE this event — its ${cSym} balance before the event times this block's exchangeRateStored. It includes the interest earned since the previous row.`,
  contract: ctokenContract(coords),
  via: `${cSym} balance before × exchangeRateStored at this block`,
  formula: "cTokens before × rate ÷ 10^18",
  inputs: eventInputs(coords, supplyRows("before", cSym, raw?.cTokensBefore, raw?.exchangeRate)),
});

/** The change this event made to the supply balance, at one rate. */
export const supplyChangeProv = (
  sym: string,
  cSym: string,
  coords: CompoundV2Coords,
  of: { after: string; before: string },
): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.suppliedMoved,
  pclass: "state",
  verify: txVerify(coords),
  summary: `The ${sym} supply change this event made — the balance after less the balance before, both at this block's exchange rate: the ${cSym} moved, valued in ${sym}. On a Mint or Redeem it matches the emitted amount up to the cToken's rounding.`,
  contract: ctokenContract(coords),
  via: `(${cSym} after − ${cSym} before) × exchangeRateStored at the block`,
  formula: "after − before",
  inputs: eventInputs(coords, changeRows(of, sym)),
});

/** Interest the supply balance earned between the previous supply row and
 *  this one. */
export const supplyInterestSincePreviousProv = (sym: string, cSym: string, coords: CompoundV2Coords): Provenance => ({
  kind: "chain-derived",
  words: AAVE_EVENT_NOTES.earnedSinceMoved,
  pclass: "state",
  summary: `${sym} interest this supply earned since the position's previous supply event on this market, up to this one${atBlock(coords)} — the balance just before this event less the balance just after the previous one. The ${cSym} balance did not move between them, so this is that balance × (the exchange rate at this block − the rate at the previous row's block).`,
  contract: ctokenContract(coords),
  via: `${cSym} before × (exchangeRateStored here − exchangeRateStored at the previous row)`,
  formula: "cTokens × (rate − previous rate) ÷ 10^18",
  inputs: eventInputs(coords),
});

// ── identity ─────────────────────────────────────────────────────────────────

/** Third-party action: the position owner neither signed the transaction nor
 *  was the event's own party (RepayBorrow `payer` — a third party, or the
 *  Maximillion helper fronting a cETH repay). Each fact alone over-marks;
 *  a genuine external action fails both. */
export const externalActorProv = (
  args: { eventType: string; owner: string; txFrom: string; caller: string },
  coords: CompoundV2Coords,
): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_EVENT_NOTES.thirdParty,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `This ${args.eventType.replace(/_/g, " ")} was executed by a third party. The position owner neither signed the transaction nor was the event's own party (${args.eventType === "repay" ? "the RepayBorrow payer — who provided the funds; on the cETH market this is often the Maximillion helper fronting a native-ETH repay" : "the event's emitted actor"}). Both facts are chain values${atBlock(coords)}; each is compared against the owner.`,
  contract: ctokenContract(coords),
  via: `${COMPOUND_V2_VIA} · tx envelope from + ${args.eventType === "repay" ? "payer" : "minter"} param vs owner`,
  inputs: eventInputs(coords, [
    { label: "position owner", value: args.owner, kind: "chain", note: "whose position this event moved" },
    {
      label: "transaction sender",
      value: args.txFrom,
      kind: "chain",
      note: "signed the transaction (tx envelope from)",
    },
    {
      label: "event party",
      value: args.caller,
      kind: "chain",
      note: "the event's own party param",
    },
  ]),
});

// ── position card / tower ────────────────────────────────────────────────────

/** Position-card CURRENT supply value — cTokens × exchangeRateStored: the
 *  underlying claim including accrued interest, a slot-read product. */
export const positionSupplyCurrentProv = (sym: string, cSym: string, ctoken?: string, tokens?: number): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_POSITION_NOTES.supplied,
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Re-run the cToken's balanceOf and exchangeRateStored eth_calls and multiply — or call balanceOfUnderlying directly; both reproduce this figure`,
  },
  summary: `${sym} the position's supply is worth NOW — the exact ${cSym} balance (slot-verified Transfer replay) × the cToken's \`exchangeRateStored\` read at head. The exchange rate grows as the market accrues interest, so this figure INCLUDES the interest earned since deposit — it is what \`balanceOfUnderlying\` returns. Both legs are chain reads, so the product is chain-derived.`,
  contract: cTokenOf(cSym, ctoken),
  via: "cToken balance × exchangeRateStored (eth_call at head)",
  formula: "cTokens × exchange rate",
  inputs: [
    {
      label: "cTokens",
      ...(tokens != null ? { value: allDigits(tokens) } : {}),
      kind: "chain",
      pclass: "state",
      note: "exact Transfer replay (= balanceOf)",
    },
    {
      label: "exchange rate",
      kind: "chain",
      pclass: "state",
      note: "the cToken's exchangeRateStored at the latest block; its value is in the product",
    },
  ],
});

/** Position-card supply PRINCIPAL — the indexed lane (no slot holds it). */
export const positionSupplyPrincipalProv = (sym: string, ctoken?: string): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_POSITION_NOTES.suppliedPrincipal,
  pclass: "indexed",
  summary: `${sym} supply PRINCIPAL — Σ(mint − redeem) of the position's own captured events, complete from the market's deploy block. No on-chain slot holds deposited principal (the chain stores cTokens); this is the index's replay, clamped at zero. Interest earned since deposit is NOT in this figure — the current-value reading (cTokens × exchange rate) carries it. A position received by transfer or seizure can show zero principal while holding real cTokens: the cToken lane is the exact one.`,
  contract: cTokenOf(undefined, ctoken),
  via: `${COMPOUND_V2_VIA} · Σ ±amount across Mint/Redeem logs · deploy → head`,
});

/** Position-card debt — the last event's emitted accountBorrows. */
export const positionDebtProv = (sym: string, atBlockNum?: number, ctoken?: string): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_POSITION_NOTES.owedLast,
  pclass: "emitted",
  summary: `${sym} debt the position owed at its LAST borrow/repay/liquidation event${atBlockNum ? ` (as of block ${atBlockNum})` : ""} — the \`accountBorrows\` field that event emitted verbatim, interest accrued to that moment included (per-block accrual). A liquidation counts: its merged repay leg re-states the debt, so an account liquidated since its last voluntary repay is NOT stale here. Interest accrued SINCE that event is not in this figure — the live \`borrowBalanceStored\` read carries it when the detail page's chain lane lands.`,
  contract: cTokenOf(undefined, ctoken),
  via: `${COMPOUND_V2_VIA} · latest Borrow/RepayBorrow/liquidation log · accountBorrows`,
});

/** Closed-card peak supply — the highest supply balance at a row. */
export const peakSupplyProv = (sym: string, ctoken?: string): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_POSITION_NOTES.peakSupplied,
  pclass: "state",
  summary: `The highest ${sym} supply this wallet held at any of its events — the maximum over its supply rows of the cToken balance after the event × the market's exchangeRateStored at that block, interest included. Between events the balance kept earning, so the true high can sit a little above the highest row.`,
  contract: cTokenOf(undefined, ctoken),
  via: `${COMPOUND_V2_VIA} · max(cTokens after × exchangeRateStored at the row's block)`,
});

/** Closed-card peak debt — the highest emitted accountBorrows. */
export const peakDebtProv = (sym: string, ctoken?: string): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_POSITION_NOTES.peakOwed,
  pclass: "emitted",
  summary: `The highest ${sym} debt this wallet ever recorded — the maximum of the emitted \`accountBorrows\` (the contract's own debt-after, carried verbatim on every borrow, repay and liquidation event) across its whole history. Interest is included to each event's own moment; debt accrues between events unrecorded, so the true peak between two events can sit slightly above the largest emitted figure.`,
  contract: cTokenOf(undefined, ctoken),
  via: `${COMPOUND_V2_VIA} · max(accountBorrows) across Borrow/RepayBorrow/liquidation logs`,
});

/** One line's oracle price where the oracle's own config says NO feed
 *  stands behind it: a stored constant nothing updates, named with its value
 *  and the getConfig read at the market-state block. */
export const fixedPriceLineProv = (
  sym: string,
  m?: { cSymbol: string; price?: number | null; read?: CompoundV2PriceRead | null },
): Provenance => ({
  kind: "chain",
  words: COMPTROLLER_POSITION_NOTES.fixedPrice,
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text: "Re-run the oracle's getConfig eth_call for this market: priceFeed is the zero address and fixedPrice is the constant",
  },
  summary: `${sym} is priced by a constant stored in the oracle, with no price feed behind it — read from the oracle's getConfig (priceFeed == 0). The Comptroller uses this number, and nothing updates it.`,
  contract: compoundV2OracleContract(m?.read),
  via: "oracle getConfig · fixedPrice (priceFeed == 0)",
  ...(m?.price != null
    ? {
        source: m.read?.blockNumber != null ? { block: m.read.blockNumber } : undefined,
        inputs: [
          {
            label: `${sym} price`,
            value: priceText(m.price),
            kind: "chain" as const,
            pclass: "oracle" as const,
            note: compoundV2PriceRowNote(m.cSymbol, m.price, true, m.read?.blockNumber),
          },
        ],
      }
    : {}),
});

/** One market's price on the position page's price list: the Comptroller
 *  oracle's getUnderlyingPrice at the market-state read's block, as shown. A
 *  no-feed market's is the stored constant (`fixedPriceLineProv`). */
export const compoundV2PriceProv = (
  sym: string,
  fixed: boolean,
  m?: { cSymbol: string; price: number; read?: CompoundV2PriceRead | null },
): Provenance =>
  fixed
    ? fixedPriceLineProv(sym, m)
    : {
        kind: "chain",
        words: COMPTROLLER_POSITION_NOTES.price,
        pclass: "oracle",
        verify: { kind: "recompute", text: "Re-run the oracle's getUnderlyingPrice eth_call for this market" },
        summary: `${sym} price in USD — the Comptroller oracle's getUnderlyingPrice for the ${sym} market, the price the Comptroller's liquidity math reads.`,
        contract: compoundV2OracleContract(m?.read),
        via: "oracle getUnderlyingPrice(cToken), scaled by 10^(36 − underlying decimals)",
        ...(m
          ? {
              source: m.read?.blockNumber != null ? { block: m.read.blockNumber } : undefined,
              inputs: [
                {
                  label: `${sym} price`,
                  value: priceText(m.price),
                  kind: "chain" as const,
                  pclass: "oracle" as const,
                  note: compoundV2PriceRowNote(m.cSymbol, m.price, false, m.read?.blockNumber),
                  contract: compoundV2OracleContract(m.read),
                },
              ],
            }
          : {}),
      };

/** The model's `blocksPerYear()` as the constant behind its per-block curve. */
const modelYearSentence = (bpy: number | null | undefined): string =>
  bpy != null
    ? `The market's rate model answers \`blocksPerYear()\` ${bpy.toLocaleString("en-US")}: the constant it uses to set its per-block curve from its yearly terms.`
    : "The market's rate model answers `blocksPerYear()`: the constant it uses to set its per-block curve from its yearly terms.";

/** The compounding input on a Compound V2 APY receipt: the docs' 7,200 blocks a day over 365 days. */
const docsDailyInput: ProvInput = {
  label: "blocks a day, days a year",
  value: `${COMPOUND_V2_BLOCKS_PER_DAY.toLocaleString("en-US")}, ${COMPOUND_V2_DAYS_PER_YEAR}`,
  kind: "offchain",
  pclass: "offchain",
  definition: true,
  note: "Compound's docs' APY formula: 12-second blocks, compounded daily",
  verify: {
    kind: "link",
    href: COMPOUND_V2_YEAR_DOCS,
    text: "Compound's docs: Calculating the APY Using Rate Per Block",
  },
};

/** The live per-block borrow rate on one market as an APY, by Compound's docs'
 *  formula (lib/comptroller/apy.ts). */
export const borrowRateProv = (
  sym?: string,
  read?: { perBlockRaw?: string | null; modelBlocksPerYear?: number | null; ctoken?: string },
): Provenance => {
  const simple =
    read?.perBlockRaw != null
      ? ` As a simple rate on ${COMPOUND_V2_BLOCKS_PER_YEAR.toLocaleString("en-US")} blocks a year (${COMPOUND_V2_YEAR_SOURCE}) it is ${((Number(read.perBlockRaw) / 1e18) * COMPOUND_V2_BLOCKS_PER_YEAR * 100).toFixed(2)}%.`
      : "";
  return {
    kind: "chain-derived",
    words: COMPTROLLER_POSITION_NOTES.borrowRate,
    pclass: "state",
    verify: {
      kind: "recompute",
      text: `To check: ask any Ethereum node for the cToken's borrowRatePerBlock() and compute ${COMPOUND_V2_APY_FORMULA}.`,
    },
    summary: `The current variable borrow APY${sym ? ` on the ${sym} market` : ""} — the cToken's \`borrowRatePerBlock\` read at head, by Compound's docs' APY formula: ${COMPOUND_V2_APY_FORMULA}, 7,200 blocks a day compounded daily.${simple} ${modelYearSentence(read?.modelBlocksPerYear)}`,
    contract: cTokenOf(undefined, read?.ctoken),
    via: "cToken borrowRatePerBlock (eth_call at head) → APY",
    formula: COMPOUND_V2_APY_FORMULA,
    inputs: [
      {
        label: "per-block rate",
        ...(read?.perBlockRaw ? { value: BigInt(read.perBlockRaw).toLocaleString("en-US") } : {}),
        kind: "chain",
        pclass: "state",
        note: "borrowRatePerBlock at head, a 1e18 mantissa",
      },
      docsDailyInput,
    ],
  };
};

/** Debt-USD-weighted average borrow APY across several borrowed markets. */
export const avgBorrowRateProv = (legs: readonly WeightedLeg[]): Provenance => ({
  kind: "chain-derived",
  words: COMPTROLLER_POSITION_NOTES.averageRate,
  pclass: "state",
  summary: `Debt-weighted average of the markets' current borrow APYs — averaged across the markets this position borrows: each market's borrowRatePerBlock as an APY by Compound's docs' formula (${COMPOUND_V2_APY_FORMULA}), weighted by that debt's USD value at Compound's oracle price. All legs are chain reads at head.`,
  via: "Σ (APY × debt USD) ÷ Σ debt USD, per borrowed market",
  ...weightedRates(legs, "APY", {
    rate: "borrowRatePerBlock, by the docs' formula",
    usd: "debt × oracle getUnderlyingPrice",
  }),
});
