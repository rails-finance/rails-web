// Polaris provenance vocabulary — the timeline and index-lane receipts.
// ----------------------------------------------------------------------------
// The per-CDP ledger is `CDPUpdated` on the market's cdpManager, and the
// grading follows the step classes exactly:
//
//   • the twelve CDPUpdated fields, the Liquidation / LiquidationGasComp legs,
//     the NFT Transfer parties and the PrimaryRateSet figure — `emitted`: a
//     field in the log itself, with the tx-logs link as its proof.
//   • the before-values (a LAG over the same CDP's rows) and the per-event
//     net change (after − before) — `indexed`: a Rails reduction over emitted
//     rows, with the replay identity written out as the compute. The identity
//     is exact on every transition the scoping doc replayed (761/761), and
//     the chain verifier re-asserts it.
//   • the index-lane card figures (the last row's `_newColl`/`_newDebt`) —
//     `state`: each equals the cdpManager's stored `getCDP(id).coll/.debt`
//     at that block, which is what the verifier asserts.
//   • lifetime sums and peaks — `indexed`.
//
// UNITS ARE NATIVE: pETH collateral, the market's stablecoin as debt, 18dp.
// USD lives only in live-provenance.ts, where the protocol's own feed is read.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { explorerUrl } from "@/lib/shared/chains";
import { POLARIS_CHAIN_ID, POLARIS_MARKET_CONFIG, type PolarisMarket } from "./asset-catalog";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import { formatExact, numberText, shiftDecimal } from "@/lib/utils/format";
import { POLARIS_CDP_NOTES, POLARIS_EVENT_NOTES, POLARIS_LIFE_NOTES, POLARIS_TOUCH_NOTES } from "./receipt-notes";

// Custody, not origin — the via line's leading segment only.
const POLARIS_VIA = "captured cdpManager + cdpNft events (polaris_*)";

export interface PolarisCoords {
  txHash?: string;
  blockNumber?: number;
  market: PolarisMarket;
  cdpId: string;
}

const managerContract = (d: PolarisDeployment, coords: PolarisCoords) => ({
  name: `Polaris ${POLARIS_MARKET_CONFIG[coords.market].stable.symbol} CDPManager`,
  address: d.contracts.markets[coords.market].cdpManager,
});

const nftContract = (d: PolarisDeployment, coords: PolarisCoords) => ({
  name: `Polaris ${POLARIS_MARKET_CONFIG[coords.market].stable.symbol} CDP NFT`,
  address: d.contracts.markets[coords.market].cdpNft,
});

const stableOf = (market: PolarisMarket): string => POLARIS_MARKET_CONFIG[market].stable.symbol;

const atBlock = (coords: PolarisCoords): string =>
  coords.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

/** Log-anatomy via segment: `field: <raw>` when the transform delivered the
 *  log's raw integer, plain `field` until it does. */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Sepolia Etherscan tx-logs link for an emitted field — zero-RPC, link only. */
const txVerify = (coords: PolarisCoords): ProvVerify | undefined =>
  coords.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(POLARIS_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs (Sepolia Etherscan)",
      }
    : undefined;

function eventInputs(coords: PolarisCoords, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  inputs.push({
    label: "cdp",
    value: `${coords.market}:${coords.cdpId}`,
    kind: "chain",
    note: "the (market, cdpId) grain — CDPUpdated._id",
  });
  if (coords.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords.txHash) inputs.push({ label: "tx", value: coords.txHash, kind: "chain", note: "captured log" });
  return inputs;
}

// ── the CDPUpdated fields (emitted) ──────────────────────────────────────────

export type PolarisLedgerField =
  | "newColl"
  | "newDebt"
  | "collChange"
  | "debtChange"
  | "mintRedeemCollGain"
  | "mintRedeemDebtGain"
  | "accruedInterest"
  | "stableGain"
  | "stablesMintedToEnsureZeroDebt"
  | "bcTokenGain";

const LOG_FIELD: Record<PolarisLedgerField, string> = {
  newColl: "_newColl",
  newDebt: "_newDebt",
  collChange: "_collChange",
  debtChange: "_debtChange",
  mintRedeemCollGain: "_mintRedeemCollGain",
  mintRedeemDebtGain: "_mintRedeemDebtGain",
  accruedInterest: "_accruedInterest",
  stableGain: "_stableGain",
  stablesMintedToEnsureZeroDebt: "_stablesMintedToEnsureZeroDebt",
  bcTokenGain: "_bcTokenGain",
};

function ledgerSummary(field: PolarisLedgerField, stable: string): string {
  switch (field) {
    case "newColl":
      return `Collateral after this event — the CDPUpdated log's own \`_newColl\` field, the resulting collateral the cdpManager wrote. It equals the manager's stored getCDP(id).coll at that block, and every leg that produced it (the holder's change, the peg stability module (PSM) share, reward pETH) is on the same log.`;
    case "newDebt":
      return `Debt after this event — the CDPUpdated log's own \`_newDebt\` field, the resulting debt the cdpManager wrote. It equals the manager's stored getCDP(id).debt at that block: recorded debt with this event's interest charged in and its gains credited.`;
    case "collChange":
      return `pETH the holder moved in this event — the CDPUpdated log's own \`_collChange\` field: positive for a deposit, negative for a withdrawal. The one collateral leg the holder chose; the others on the same log are the protocol's.`;
    case "debtChange":
      return `${stable} the holder borrowed or repaid in this event — the CDPUpdated log's own \`_debtChange\` field: positive for a borrow, negative for a repayment. The one debt leg the holder chose.`;
    case "mintRedeemCollGain":
      return `pETH credited or debited by the market's peg stability module (PSM) — the CDPUpdated log's own \`_mintRedeemCollGain\` field. When the PSM mints or redeems, every position takes a pro-rata share of the collateral that moved, settled onto the position at its next event.`;
    case "mintRedeemDebtGain":
      return `${stable} of debt added or removed by the market's peg stability module (PSM) — the CDPUpdated log's own \`_mintRedeemDebtGain\` field: the position's pro-rata share of the debt the PSM's mints and redemptions moved, settled at this event.`;
    case "accruedInterest":
      return `Interest charged into the debt at this event — the CDPUpdated log's own \`_accruedInterest\` field: simple accrual at the market's rate since the previous event, written into the debt here. Realised, not pending.`;
    case "stableGain":
      return `${stable} credited against the debt at this event — the CDPUpdated log's own \`_stableGain\` field: the position's share of the market revenue the Earn Pool distributes, applied as a debt reduction.`;
    case "stablesMintedToEnsureZeroDebt":
      return `${stable} minted to the holder — the CDPUpdated log's \`_stablesMintedToEnsureZeroDebt\` field. Where the gains and the net peg stability module (PSM) share since the previous event cleared more than the debt, the debt went below zero; this event mints the difference to the holder of the position's NFT and writes the debt at zero. The same transaction carries a ${stable} Transfer from 0x0 of this amount to the holder.`;
    case "bcTokenGain":
      return `Reward pETH added to the collateral at this event — the CDPUpdated log's own \`_bcTokenGain\` field: the position's share of bonding-curve token rewards, settled into the collateral here.`;
  }
}

const LEDGER_WORDS: Record<PolarisLedgerField, ReceiptNote> = {
  newColl: POLARIS_EVENT_NOTES.heldAfter,
  newDebt: POLARIS_EVENT_NOTES.owedAfter,
  collChange: POLARIS_TOUCH_NOTES.holderCollateral,
  debtChange: POLARIS_TOUCH_NOTES.holderDebt,
  mintRedeemCollGain: POLARIS_TOUCH_NOTES.psmCollateral,
  mintRedeemDebtGain: POLARIS_TOUCH_NOTES.psmDebt,
  accruedInterest: POLARIS_TOUCH_NOTES.interest,
  stableGain: POLARIS_TOUCH_NOTES.stabilityGain,
  stablesMintedToEnsureZeroDebt: POLARIS_TOUCH_NOTES.mintedToHolder,
  bcTokenGain: POLARIS_TOUCH_NOTES.reward,
};

/** One of the ten value fields of this row's own CDPUpdated log. */
export const ledgerFieldProv = (
  d: PolarisDeployment,
  field: PolarisLedgerField,
  coords: PolarisCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LEDGER_WORDS[field],
  summary: ledgerSummary(field, stableOf(coords.market)).replace(" — ", `${atBlock(coords)} — `),
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · CDPUpdated · ${fieldSeg(LOG_FIELD[field], raw)}`,
  inputs: eventInputs(coords),
});

/** The settled PSM share as one figure in the debt unit: the log's two legs
 *  netted at the feed this row's block closed with (the oracle-at-block
 *  lane). Both legs and the price are its inputs. */
export const psmShareNetProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { coll: number; debt: number; price: number; collRaw?: string; debtRaw?: string; priceRaw?: string },
): Provenance => {
  const stable = stableOf(coords.market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    verify: txVerify(coords),
    words: POLARIS_TOUCH_NOTES.psmNet,
    summary: `The peg stability module (PSM) share this event settled, as one figure in ${stable}${atBlock(coords)}. The pETH it ${vals.coll < 0 ? "took" : "added"} (\`_mintRedeemCollGain\`) at the feed's \`previewPrice()\` for this block, less the debt it ${vals.debt < 0 ? "cleared" : "added"} (\`_mintRedeemDebtGain\`). The share is the net of every PSM mint and redemption since the position's previous event; at the price the PSM used it is close to even, so the figure is what the price moved in between. The two legs stand on the event's sheet.`,
    contract: managerContract(d, coords),
    via: `${POLARIS_VIA} · CDPUpdated · ${fieldSeg(LOG_FIELD.mintRedeemCollGain, vals.collRaw)} × polaris_oracle_at_block · ${fieldSeg("previewPrice()", vals.priceRaw)} − ${fieldSeg(LOG_FIELD.mintRedeemDebtGain, vals.debtRaw)}`,
    formula: "pETH share × price at this block − debt share",
    inputs: eventInputs(coords, [
      {
        label: "pETH share",
        value: formatExact(vals.coll),
        kind: "chain",
        pclass: "emitted",
        note: "CDPUpdated._mintRedeemCollGain",
      },
      {
        label: "debt share",
        value: formatExact(vals.debt),
        kind: "chain",
        pclass: "emitted",
        note: `${stable}, CDPUpdated._mintRedeemDebtGain`,
      },
      {
        label: "price at this block",
        value: formatExact(vals.price),
        kind: "chain",
        pclass: "oracle",
        note: `pETH in ${stable} — previewPrice() at this block`,
      },
    ]),
  };
};

// ── the reduction (indexed) ──────────────────────────────────────────────────

/** Why an amount shows "—": its row does not carry it. */
const NOT_ON_ROW = "this event's row does not hold it";

/** A before-value — the PREVIOUS CDPUpdated's `_newColl`/`_newDebt` at the
 *  same CDP: a lag over the ledger, 0 on the open. */
export const beforeProv = (
  d: PolarisDeployment,
  what: "coll" | "debt",
  coords: PolarisCoords,
  raw?: string | null,
  /** This event opened the position. */
  opens?: boolean,
): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  words: opens
    ? POLARIS_EVENT_NOTES.opened
    : what === "coll"
      ? POLARIS_EVENT_NOTES.heldLast
      : POLARIS_EVENT_NOTES.owedLast,
  verify: { kind: "rollup", text: "Rolls up to the previous CDPUpdated's own emitted resulting figure" },
  summary: `${what === "coll" ? "Collateral" : "Debt"} before this event — the previous CDPUpdated's own \`${what === "coll" ? "_newColl" : "_newDebt"}\` at this position, carried forward by the index as a lag over the ledger (0 on the open). Anchored to a figure the cdpManager itself emitted.`,
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · lag(${what === "coll" ? "_newColl" : "_newDebt"}) at this position${raw ? ` = ${raw}` : ""}`,
  inputs: eventInputs(coords, [
    {
      label: what === "coll" ? "previous collateral" : "previous debt",
      value: raw ? shiftDecimal(raw, 18) : opens ? "0" : "—",
      kind: "chain",
      pclass: "emitted",
      note: raw ? "the prior CDPUpdated's resulting figure" : opens ? "no event before this one" : NOT_ON_ROW,
    },
  ]),
});

/** The net change this touch made on one side — after minus before, which
 *  the replay identity decomposes into the log's own legs. */
export const netChangeProv = (
  d: PolarisDeployment,
  what: "coll" | "debt",
  coords: PolarisCoords,
  vals: { after: string; before: string },
): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  words: POLARIS_EVENT_NOTES.change,
  verify: { kind: "rollup", text: "Rolls up to the two emitted resulting figures and the legs between them" },
  summary:
    what === "coll"
      ? `The pETH change this event made — this CDPUpdated's \`_newColl\` minus the previous one's. The identity the index asserts on every row: newColl = prevColl + _collChange + _mintRedeemCollGain + _bcTokenGain, exact on every transition the ledger has ever emitted.`
      : `The ${stableOf(coords.market)} debt change this event made — this CDPUpdated's \`_newDebt\` minus the previous one's. The identity the index asserts on every row: newDebt = prevDebt + _debtChange + _accruedInterest + _mintRedeemDebtGain − _stableGain + _stablesMintedToEnsureZeroDebt, exact on every transition.`,
  contract: managerContract(d, coords),
  via: `${what === "coll" ? "_newColl" : "_newDebt"} − previous (two emitted resulting figures)`,
  formula: "after − before",
  inputs: eventInputs(coords, [
    { label: "after", value: vals.after, kind: "chain", pclass: "emitted", note: "this CDPUpdated's resulting figure" },
    {
      label: "before",
      value: vals.before,
      kind: "chain",
      pclass: "emitted",
      note: "the previous CDPUpdated's resulting figure",
    },
  ]),
});

// ── the liquidation legs (emitted) ───────────────────────────────────────────

export type PolarisLiquidationField =
  | "collLiquidated"
  | "debtLiquidated"
  | "debtRedistributed"
  | "collRedistributed"
  | "collSurplus"
  | "flatComp"
  | "collateralComp";

const LIQ_FIELD: Record<PolarisLiquidationField, { log: string; field: string }> = {
  collLiquidated: { log: "Liquidation", field: "_collLiquidated" },
  debtLiquidated: { log: "Liquidation", field: "_debtLiquidated" },
  debtRedistributed: { log: "Liquidation", field: "_debtRedistributed" },
  collRedistributed: { log: "Liquidation", field: "_collRedistributed" },
  collSurplus: { log: "Liquidation", field: "_collSurplus" },
  flatComp: { log: "LiquidationGasComp", field: "_flatComp" },
  collateralComp: { log: "LiquidationGasComp", field: "_collateralComp" },
};

const LIQ_WORDS: Record<PolarisLiquidationField, ReceiptNote> = {
  collLiquidated: POLARIS_TOUCH_NOTES.seized,
  debtLiquidated: POLARIS_TOUCH_NOTES.poolDebt,
  debtRedistributed: POLARIS_TOUCH_NOTES.sharedDebt,
  collRedistributed: POLARIS_TOUCH_NOTES.sharedCollateral,
  collSurplus: POLARIS_TOUCH_NOTES.surplus,
  flatComp: POLARIS_TOUCH_NOTES.escrowPaid,
  collateralComp: POLARIS_TOUCH_NOTES.liquidatorShare,
};

function liquidationSummary(field: PolarisLiquidationField, stable: string): string {
  switch (field) {
    case "collLiquidated":
      return "The pETH seized from the position — the Liquidation log's own `_collLiquidated` field. It is the whole collateral the manager took, not the pool's share of it: the owner's surplus and the liquidator's collateral compensation are both carved out of this figure, so the pool receives `_collLiquidated` minus `_collSurplus` minus `_collateralComp`.";
    case "debtLiquidated":
      return `${stable} the Earn Pool absorbed — the Liquidation log's own \`_debtLiquidated\` field: the debt the pool's deposits repaid on the position's behalf.`;
    case "debtRedistributed":
      return `${stable} spread across the other positions — the Liquidation log's own \`_debtRedistributed\` field: debt the pool could not absorb, redistributed pro rata across the market's other positions. Zero means the pool absorbed all of it.`;
    case "collRedistributed":
      return "pETH spread across the other positions — the Liquidation log's own `_collRedistributed` field: the collateral that went with the redistributed debt.";
    case "collSurplus":
      return "pETH left for the owner to claim — the Liquidation log's own `_collSurplus` field: collateral beyond what the debt needed, set aside in the surplus pool.";
    case "flatComp":
      return "pETH gas compensation paid to the liquidator — the LiquidationGasComp log's own `_flatComp` field: the fixed amount the position escrowed at open.";
    case "collateralComp":
      return "pETH collateral compensation paid to the liquidator — the LiquidationGasComp log's own `_collateralComp` field: the share of the collateral the liquidator keeps.";
  }
}

export const liquidationFieldProv = (
  d: PolarisDeployment,
  field: PolarisLiquidationField,
  coords: PolarisCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LIQ_WORDS[field],
  summary: liquidationSummary(field, stableOf(coords.market)).replace(" — ", `${atBlock(coords)} — `),
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · ${LIQ_FIELD[field].log} · ${fieldSeg(LIQ_FIELD[field].field, raw)}`,
  inputs: eventInputs(coords),
});

/** Who liquidated — Liquidation._liquidator (indexed on the log). */
export const liquidatorProv = (d: PolarisDeployment, coords: PolarisCoords): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.liquidator,
  summary: `The liquidator — the Liquidation log's own \`_liquidator\` topic${atBlock(coords)}: the address that called the liquidation, paid in the gas compensation the position escrowed at open.`,
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · Liquidation · _liquidator`,
  inputs: eventInputs(coords),
});

// ── the liquidation forensics (chain-derived) ────────────────────────────────
//
// The valued two-leg breakdown of a liquidation. Every figure here is stated
// IN THE MARKET'S OWN UNIT (USDp, or GOLDp on the gold market) — never in
// dollars: the seized pETH is valued at the market's own price feed read at
// the event's block (the oracle-at-block lane), and the cleared debt is taken
// at the face the protocol's own ICR math uses. The shared forensics card
// calls the leg fields `usd` for Aave's sake; on Polaris the number in them
// is a value in the debt unit, and these receipts say so.

/** Which leg of the liquidation a value receipt is for. */
export type PolarisLiqLeg = "pool collateral" | "redistributed collateral" | "cleared debt";

/** The pool's own collateral leg — the seized total less what the log says
 *  went elsewhere. Derived from three emitted fields of the same log, so a
 *  reader can add them back up in the tx's own event logs. */
export const liqPoolLegProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { seized: string; surplus: string; comp: string },
): Provenance => ({
  kind: "chain-derived",
  pclass: "emitted",
  formula: "seized − surplus − collateral compensation",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.poolCollateral,
  summary: `The pETH the Earn Pool actually received${atBlock(coords)} — the Liquidation log's \`_collLiquidated\` (all the collateral seized) less the \`_collSurplus\` set aside for the owner to claim and the \`_collateralComp\` the liquidator kept. All three are fields of this transaction's own logs, so the subtraction can be checked in the tx event logs without trusting any reduction of ours. This leg, not the whole seized figure, is what the protocol's liquidation penalty applies to.`,
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · Liquidation._collLiquidated − Liquidation._collSurplus − LiquidationGasComp._collateralComp`,
  inputs: eventInputs(coords, [
    { label: "seized", value: vals.seized, kind: "chain", pclass: "emitted", note: "Liquidation._collLiquidated" },
    { label: "surplus", value: vals.surplus, kind: "chain", pclass: "emitted", note: "Liquidation._collSurplus" },
    {
      label: "collateral compensation",
      value: vals.comp,
      kind: "chain",
      pclass: "emitted",
      note: "LiquidationGasComp._collateralComp",
    },
  ]),
});

/** One leg of the liquidation, valued in the market's own unit: the collateral
 *  at the feed's price at this block, the debt at the face the protocol's own
 *  ICR math uses. */
export const liqLegValueProv = (
  d: PolarisDeployment,
  leg: PolarisLiqLeg,
  coords: PolarisCoords,
  vals: { amount: string; priceInDebt?: string },
): Provenance => {
  const stable = stableOf(coords.market);
  const collateral = leg !== "cleared debt";
  return {
    kind: "chain-derived",
    pclass: collateral ? "oracle" : "emitted",
    ...(collateral ? { formula: `${leg} × price at block` } : {}),
    verify: txVerify(coords),
    words: collateral ? POLARIS_TOUCH_NOTES.legWorth : POLARIS_TOUCH_NOTES.clearedWorth,
    summary: collateral
      ? `What the ${leg} was worth in ${stable} when the position was liquidated${atBlock(coords)} — the leg times the market's own price feed \`previewPrice()\` read at this event's block by the oracle-at-block lane. Both factors are chain values pinned to this block, and the figure is in ${stable}, not dollars: the market prices pETH in its own stablecoin and nothing here converts it further.`
      : `What the cleared debt counts as${atBlock(coords)} — the Liquidation log's own \`_debtLiquidated\` at face. The ICR math that judged this liquidation (collateral × price ÷ debt) counts each ${stable} as one unit of debt, so the leg is the emitted figure itself and no market price for ${stable} is asserted.`,
    contract: collateral ? priceFeedContract(d, coords.market) : managerContract(d, coords),
    via: collateral
      ? `${leg} × polaris_oracle_at_block · previewPrice()${atBlock(coords)}`
      : `${POLARIS_VIA} · Liquidation._debtLiquidated · face`,
    inputs: eventInputs(coords, [
      { label: leg, value: vals.amount, kind: "chain", note: collateral ? "pETH" : stable },
      ...(collateral && vals.priceInDebt != null
        ? [
            {
              label: "price at block",
              value: vals.priceInDebt,
              kind: "chain" as const,
              pclass: "oracle" as const,
              note: `pETH in ${stable} — previewPrice() at this block`,
            },
          ]
        : []),
    ]),
  };
};

/** The premium — the valued leg over the debt it cleared, minus one. Stated
 *  against the deployment constant it should reproduce. */
export const liqPremiumProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { legValue: string; clearedValue: string; constant: string; fn: string },
): Provenance => {
  const stable = stableOf(coords.market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    formula: "collateral's worth ÷ debt cleared − 1",
    verify: txVerify(coords),
    words: POLARIS_TOUCH_NOTES.premium,
    summary: `The premium realised on this liquidation — the collateral leg valued in ${stable} at this block's feed price, over the ${stable} debt it cleared, minus one. It is derived from the two legs and never from the constant beside it, so the pair reads as a check: the cdpManager's own \`${vals.fn}\` is ${vals.constant}, and a liquidation the protocol sized correctly lands on it.`,
    contract: managerContract(d, coords),
    via: `leg value ÷ _debtLiquidated − 1 · both legs at this block's own figures`,
    inputs: eventInputs(coords, [
      {
        label: "collateral's worth",
        value: vals.legValue,
        kind: "chain",
        note: `collateral × price at block, in ${stable}`,
      },
      { label: "debt cleared", value: vals.clearedValue, kind: "chain", note: `debt at face, in ${stable}` },
    ]),
  };
};

/** The open's gas-compensation escrow — the protocol's fixed amount, sent by
 *  the holder beside the collateral. Not on the CDPUpdated log. The amount is
 *  POLARIS_LIQ_CONSTANTS.gasComp (polaris-liquidation-forensics.ts). */
export const gasCompEscrowProv = (d: PolarisDeployment, coords: PolarisCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.escrowSent,
  summary:
    "Gas compensation escrow sent at the open — the fixed amount every Polaris position holds apart from its collateral, sent by the holder in the same transaction: returned on close, paid to the liquidator on a liquidation. It enters neither the collateral nor the collateral ratio. The amount is the protocol constant fixedGasComp, 0.0375 pETH. The CDPUpdated log carries only the collateral; the open transaction's one pETH transfer to the cdpManager carries both (collateral + 0.0375 pETH), and getCDP(id).gasCompDeposit reads 0.0375 on an open position.",
  contract: managerContract(d, coords),
  via: "the protocol constant fixedGasComp (0.0375 pETH) · the open transaction's pETH transfer to the cdpManager",
  inputs: eventInputs(coords, [
    { label: "gas compensation", value: "0.0375 pETH", kind: "chain", pclass: "state", note: "fixedGasComp" },
  ]),
});

/** The close's return of the escrow — the same fixed amount, sent back to the
 *  holder with the collateral. Not on the CDPUpdated log either. */
export const gasCompReturnProv = (d: PolarisDeployment, coords: PolarisCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.escrowReturned,
  summary:
    "Gas compensation escrow returned at the close — the fixed amount the position held apart from its collateral since its open, sent back to the holder. The amount is the protocol constant fixedGasComp, 0.0375 pETH. The CDPUpdated log carries only the collateral; the close transaction's pETH transfer from the cdpManager to the holder carries both (collateral + 0.0375 pETH). A liquidated position's escrow goes to the liquidator instead, as the LiquidationGasComp log's _flatComp.",
  contract: managerContract(d, coords),
  via: "the protocol constant fixedGasComp (0.0375 pETH) · the close transaction's pETH transfer to the holder",
  inputs: eventInputs(coords, [
    { label: "gas compensation", value: "0.0375 pETH", kind: "chain", pclass: "state", note: "fixedGasComp" },
  ]),
});

/** The escrow held at an event between the open and the close — the same fixed
 *  amount, held by the cdpManager since the open. Neither this event's log
 *  nor its transfers carry it; the open's coordinates are not on the row, so
 *  the receipt names this event's. */
export const gasCompHeldProv = (d: PolarisDeployment, coords: PolarisCoords): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: {
    kind: "recompute",
    text: "Read getCDP(id).gasCompDeposit on the cdpManager while the position is open — it returns 0.0375 pETH.",
  },
  words: POLARIS_TOUCH_NOTES.escrowHeld,
  summary: `Gas compensation escrow held by the cdpManager${atBlock(coords)} — the fixed amount the position sent beside its collateral at its open and has held apart from it since: returned on close, paid to the liquidator on a liquidation. No event between the open and the close moves it. The amount is the protocol constant fixedGasComp, 0.0375 pETH. It enters neither the collateral nor the collateral ratio.`,
  contract: managerContract(d, coords),
  via: "the protocol constant fixedGasComp (0.0375 pETH) · held since the open",
  inputs: eventInputs(coords, [
    { label: "gas compensation", value: "0.0375 pETH", kind: "chain", pclass: "state", note: "fixedGasComp" },
  ]),
});

/** The CDP's collateral ratio at the moment it fired — the WHOLE seized
 *  collateral valued at the same price over the whole debt cleared. A
 *  different fact from the premium, which is measured on one leg. */
export const liqIcrAtFireProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { seized: string; priceInDebt: string; cleared: string; mcrPct: string },
): Provenance => {
  const stable = stableOf(coords.market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    formula: "seized × price at block ÷ debt cleared",
    verify: txVerify(coords),
    words: POLARIS_TOUCH_NOTES.ratioLiquidated,
    summary: `The position's collateral ratio at the moment the liquidation fired — all the collateral seized, valued at the market's own feed price at this block, over all the ${stable} debt cleared. This is the quantity the market's minimum applies to; the premium above is measured on the pool's leg alone, which is smaller by the owner's surplus and the liquidator's compensation. The market's minimum is ${vals.mcrPct}, the liquidation line in every mode.`,
    contract: managerContract(d, coords),
    via: `Liquidation._collLiquidated × polaris_oracle_at_block.previewPrice() ÷ Liquidation._debtLiquidated`,
    inputs: eventInputs(coords, [
      { label: "seized", value: vals.seized, kind: "chain", pclass: "emitted", note: "Liquidation._collLiquidated" },
      {
        label: "price at block",
        value: vals.priceInDebt,
        kind: "chain",
        pclass: "oracle",
        note: `pETH in ${stable} — previewPrice() at this block`,
      },
      {
        label: "debt cleared",
        value: vals.cleared,
        kind: "chain",
        pclass: "emitted",
        note: "Liquidation._debtLiquidated",
      },
    ]),
  };
};

// ── the collateral ratio at the event (chain-derived, oracle) ────────────────

/** The CDP's collateral ratio at a touch — the row's own resulting figures at
 *  the feed's end-of-block price (lib/polaris/cr-at-event.ts). Two emitted
 *  legs and one oracle leg, the same price leaf `liqIcrAtFireProv` names. */
export const crAtEventProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: {
    newColl: string;
    priceInDebt: string;
    newDebt: string;
    mcrPct: string;
    /** Why there is no ratio: nothing owed, or no price read. */
    unread?: "debt" | "price";
  },
): Provenance => {
  const stable = stableOf(coords.market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    formula: "collateral after × price at block ÷ debt after",
    verify: txVerify(coords),
    words:
      vals.unread === "debt"
        ? POLARIS_EVENT_NOTES.noDebt
        : vals.unread === "price"
          ? POLARIS_EVENT_NOTES.noPrice
          : POLARIS_EVENT_NOTES.ratio,
    summary: `Collateral ratio at this event — the position's resulting collateral, valued at the market's own feed price as this block closed, over its resulting debt. The event has just written the pending interest and peg stability module (PSM) share in, so the two figures are the position's own at that moment; the price is the feed's end-of-block value, which can differ slightly from the one this transaction saw. The market's minimum is ${vals.mcrPct}, the liquidation line in every mode.`,
    contract: managerContract(d, coords),
    via: `CDPUpdated._newColl × polaris_oracle_at_block.previewPrice() ÷ CDPUpdated._newDebt${atBlock(coords)}`,
    inputs: eventInputs(coords, [
      { label: "collateral after", value: vals.newColl, kind: "chain", pclass: "emitted", note: "CDPUpdated._newColl" },
      {
        label: "price at block",
        value: vals.priceInDebt,
        kind: "chain",
        pclass: "oracle",
        note: `pETH in ${stable} — previewPrice() at this block`,
      },
      { label: "debt after", value: vals.newDebt, kind: "chain", pclass: "emitted", note: "CDPUpdated._newDebt" },
    ]),
  };
};

/** The same ratio on the CDP's figures BEFORE this touch, at this block's
 *  price — the lag columns valued as this event valued them. */
export const crBeforeAtEventProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { collBefore: string; priceInDebt: string; debtBefore: string },
): Provenance => {
  const stable = stableOf(coords.market);
  return {
    kind: "chain-derived",
    pclass: "oracle",
    formula: "collateral before × price at block ÷ debt before",
    verify: txVerify(coords),
    words: POLARIS_EVENT_NOTES.ratioBefore,
    summary: `Collateral ratio before this event — the same ratio on the position's figures before this event, at this block's price: the position as it stood, valued as this event valued it. Not a reading from the chain: nothing recorded the ratio between the previous event and this one.`,
    contract: managerContract(d, coords),
    via: `lag(_newColl) × polaris_oracle_at_block.previewPrice() ÷ lag(_newDebt)${atBlock(coords)}`,
    inputs: eventInputs(coords, [
      {
        label: "collateral before",
        value: vals.collBefore,
        kind: "chain",
        pclass: "emitted",
        note: "the previous CDPUpdated's _newColl",
      },
      {
        label: "price at block",
        value: vals.priceInDebt,
        kind: "chain",
        pclass: "oracle",
        note: `pETH in ${stable} — previewPrice() at this block`,
      },
      {
        label: "debt before",
        value: vals.debtBefore,
        kind: "chain",
        pclass: "emitted",
        note: "the previous CDPUpdated's _newDebt",
      },
    ]),
  };
};

/** The change in the ratio across this touch, in percentage points — the two
 *  ratios above, both at this block's price, after minus before. */
export const crChangeAtEventProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  vals: { after: string; before: string },
): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: POLARIS_EVENT_NOTES.changeAtPrice,
  formula: "ratio after − ratio before",
  verify: txVerify(coords),
  summary: `Change in the collateral ratio at this event — the ratio on the resulting figures minus the ratio on the figures before, both at this block's own price, in percentage points. The price is held fixed, so the change is what the event itself did to the ratio.`,
  contract: managerContract(d, coords),
  via: `(_newColl ÷ _newDebt − lag(_newColl) ÷ lag(_newDebt)) × previewPrice()${atBlock(coords)}`,
  inputs: eventInputs(coords, [
    {
      label: "ratio after",
      value: vals.after,
      kind: "chain",
      pclass: "oracle",
      note: "the resulting figures at this block's price",
    },
    {
      label: "ratio before",
      value: vals.before,
      kind: "chain",
      pclass: "oracle",
      note: "the lag columns at this block's price",
    },
  ]),
});

/** The deployment's own liquidation penalty — the constant the premium beside
 *  it should reproduce. A constant of the deployment, not a per-event read:
 *  the receipt names the function to re-run. */
export const liqPenaltyConstantProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  which: "sp" | "redistribution",
  vals: { fn: string; value: string; raw: string; readAtBlock: number },
): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Re-run ${vals.fn} on the cdpManager — it returns ${vals.raw} (1e18 = 100%).`,
  },
  words: POLARIS_TOUCH_NOTES.penalty,
  summary: `The market's own liquidation penalty for ${which === "sp" ? "an Earn Pool liquidation" : "a redistribution"} — the cdpManager's \`${vals.fn}\`, ${vals.value}. A constant of the deployment rather than a per-event figure: it read ${vals.raw} on BOTH markets' managers at block ${vals.readAtBlock}, and the premium beside it is derived from the event's own legs, never from this number.`,
  contract: managerContract(d, coords),
  via: `${vals.fn} ÷ 1e18 (read at block ${vals.readAtBlock}, identical on both markets)`,
  inputs: eventInputs(coords),
});

// ── custody (emitted) ────────────────────────────────────────────────────────

/** The CDP NFT changed hands — Transfer(from, to, tokenId) on the cdpNft. */
export const transferProv = (d: PolarisDeployment, coords: PolarisCoords): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.transfer,
  summary: `The position changed hands — the cdpNft's own ERC-721 Transfer log${atBlock(coords)}. The position is an NFT, so its owner is a mutable fact the index carries from these logs; nothing about the collateral or the debt moved. The mint (from the zero address) is the open and the burn is the close, so neither is a row of its own.`,
  contract: nftContract(d, coords),
  via: `${POLARIS_VIA} · Transfer(from, to, tokenId)`,
  inputs: eventInputs(coords),
});

/** A touch's sender where it is not the CDP's holder (ui-jobs 404): the
 *  transaction's `from`, against the holder the page reads off the open and
 *  the NFT's transfers. */
export const touchSenderProv = (d: PolarisDeployment, coords: PolarisCoords, holder: string): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: POLARIS_TOUCH_NOTES.sender,
  summary: `Sender of this event — the account that sent the transaction${atBlock(coords)}, which is not the position's holder then (${holder}). Anyone may send one; it writes the pending legs into its figures and moves nothing the holder chose.`,
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · the transaction's from`,
  inputs: eventInputs(coords, [{ label: "holder at this event", value: holder, kind: "chain", pclass: "indexed" }]),
});

// ── the rate in force (emitted, market-level) ────────────────────────────────

/** The market's primary rate in force at this touch — its last
 *  PrimaryRateSet at or before the row. */
export const rateInForceProv = (d: PolarisDeployment, coords: PolarisCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: {
    kind: "recompute",
    text: "Find the cdpManager's last PrimaryRateSet log at or before this block — its newPrimaryRate (1e18 = 100%/yr) is this figure.",
  },
  words: POLARIS_TOUCH_NOTES.rate,
  summary: `The market's primary rate in force at this event — the cdpManager's last PrimaryRateSet log at or before this row, newPrimaryRate ÷ 1e18 per year. Algorithmic: the market sets it (the event fires on mints and redemptions at the peg stability module (PSM), never inside a position event), so it is a fact of the market at that moment. The secondary rate, a kinked function of the market's debt-to-reserve ratio, is added on top and is not on this log.`,
  contract: managerContract(d, coords),
  via: `${POLARIS_VIA} · last PrimaryRateSet ≤ block · ${fieldSeg("newPrimaryRate", raw)} ÷ 1e18`,
  inputs: eventInputs(coords),
});

// ── the index lane's card figures ────────────────────────────────────────────

/** A listing-card figure — the last CDPUpdated's resulting `_newColl`/`_newDebt`. */
export const latestStateProv = (d: PolarisDeployment, what: "coll" | "debt", market: PolarisMarket): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Re-run the cdpManager's getCDP(id) eth_call at the last event's block — its .${what} equals the last CDPUpdated's resulting figure exactly.`,
  },
  words: what === "coll" ? POLARIS_CDP_NOTES.collateralLogged : POLARIS_CDP_NOTES.debtLogged,
  summary:
    what === "coll"
      ? "Collateral at the last event — the last CDPUpdated's own `_newColl`, which equals the cdpManager's stored getCDP(id).coll at that block. Pending legs since (reward pETH, a peg stability module (PSM) share) are not in it; the live overlay adds them."
      : `Debt at the last event — the last CDPUpdated's own \`_newDebt\`, which equals the cdpManager's stored getCDP(id).debt at that block. Interest since that event is not in it; the live overlay adds it.`,
  contract: { name: `Polaris ${stableOf(market)} CDPManager`, address: d.contracts.markets[market].cdpManager },
  via: `${POLARIS_VIA} · last CDPUpdated ${what === "coll" ? "_newColl" : "_newDebt"} (= getCDP(id).${what})`,
});

/** A terminal card's headline — the highest resulting figure the CDP ever
 *  emitted on one side. */
export const peakProv = (
  d: PolarisDeployment,
  what: "coll" | "debt",
  market: PolarisMarket,
  liquidationCounted = false,
): Provenance => {
  const field = what === "coll" ? "_newColl" : "_newDebt";
  const liqField = what === "coll" ? "_collLiquidated" : "_debtLiquidated";
  const lead =
    what === "coll"
      ? "The most pETH the position ever held at once"
      : `The most ${stableOf(market)} the position ever owed at once`;
  return {
    kind: "derived",
    pclass: "indexed",
    verify: { kind: "rollup", text: "Rolls up to the CDPUpdated rows the maximum was taken over" },
    words:
      what === "coll"
        ? liquidationCounted
          ? POLARIS_CDP_NOTES.peakCollateralLiquidated
          : POLARIS_CDP_NOTES.peakCollateral
        : liquidationCounted
          ? POLARIS_CDP_NOTES.peakDebtLiquidated
          : POLARIS_CDP_NOTES.peakDebt,
    summary: liquidationCounted
      ? `${lead} — the maximum over its own CDPUpdated \`${field}\` figures across its whole life and the Liquidation log's \`${liqField}\` (its state once the pending legs settled). A liquidated position's latest figures are zero, so the headline states the ledger's height instead.`
      : `${lead} — the maximum over its own CDPUpdated \`${field}\` figures across its whole life. A closed or liquidated position's latest figures are zero, so the headline states the ledger's height instead. A liquidation's own state is not in it here; the position's page counts it.`,
    contract: { name: `Polaris ${stableOf(market)} CDPManager`, address: d.contracts.markets[market].cdpManager },
    via: `${POLARIS_VIA} · max(${field}) over all CDPUpdated${liquidationCounted ? ` and ${liqField}` : ""}`,
  };
};

export type PolarisLifetimeLeg =
  | "deposited"
  | "withdrawn"
  | "collateral liquidated"
  | "pETH from PSM mints"
  | "pETH to PSM redemptions"
  | "reward pETH"
  | "borrowed"
  | "repaid"
  | "debt liquidated"
  | "interest charged"
  | "stability gains"
  | "debt from PSM mints"
  | "debt cleared by PSM redemptions"
  | "minted to the holder";

/** The lifetime legs the position explanation names, by the word the code
 *  uses for each (the receipts' labels are the values). */
export const LIFETIME_LEGS = {
  interest: "interest charged",
  seized: "collateral liquidated",
  cleared: "debt liquidated",
  psmCollIn: "pETH from PSM mints",
  psmDebtIn: "debt from PSM mints",
  psmCollOut: "pETH to PSM redemptions",
  psmDebtOut: "debt cleared by PSM redemptions",
} as const satisfies Record<string, PolarisLifetimeLeg>;

const LEG_VIA: Record<PolarisLifetimeLeg, string> = {
  deposited: "Σ max(_collChange, 0)",
  withdrawn: "Σ max(−_collChange, 0) on open/adjust/close rows",
  "collateral liquidated": "Σ −_collChange on liquidate rows",
  "pETH from PSM mints": "Σ max(_mintRedeemCollGain, 0)",
  "pETH to PSM redemptions": "Σ max(−_mintRedeemCollGain, 0)",
  "reward pETH": "Σ _bcTokenGain",
  borrowed: "Σ max(_debtChange, 0)",
  repaid: "Σ max(−_debtChange, 0) on open/adjust/close rows",
  "debt liquidated": "Σ −_debtChange on liquidate rows",
  "interest charged": "Σ _accruedInterest",
  "stability gains": "Σ _stableGain",
  "debt from PSM mints": "Σ max(_mintRedeemDebtGain, 0)",
  "debt cleared by PSM redemptions": "Σ max(−_mintRedeemDebtGain, 0)",
  "minted to the holder": "Σ _stablesMintedToEnsureZeroDebt",
};

const LEG_WORDS: Record<PolarisLifetimeLeg, ReceiptNote> = {
  deposited: POLARIS_LIFE_NOTES.deposited,
  withdrawn: POLARIS_LIFE_NOTES.withdrawn,
  "collateral liquidated": POLARIS_LIFE_NOTES.collateralLiquidated,
  "pETH from PSM mints": POLARIS_LIFE_NOTES.collateralFromPsm,
  "pETH to PSM redemptions": POLARIS_LIFE_NOTES.collateralToPsm,
  "reward pETH": POLARIS_LIFE_NOTES.reward,
  borrowed: POLARIS_LIFE_NOTES.borrowed,
  repaid: POLARIS_LIFE_NOTES.repaid,
  "debt liquidated": POLARIS_LIFE_NOTES.debtLiquidated,
  "interest charged": POLARIS_LIFE_NOTES.interest,
  "stability gains": POLARIS_LIFE_NOTES.stabilityGains,
  "debt from PSM mints": POLARIS_LIFE_NOTES.debtFromPsm,
  "debt cleared by PSM redemptions": POLARIS_LIFE_NOTES.debtToPsm,
  "minted to the holder": POLARIS_LIFE_NOTES.mintedToHolder,
};

// A reader who opens one PSM leg's own receipt has no reason to know it is
// one half of a figure stated elsewhere on the page — so each of the four
// PSM legs' summaries points at the outcome strip on the Lifetime flows
// panel's heading row, which
// values every one of these same rows at the feed each settled at (never
// this leg's own raw amount) and states the CDP's net equity effect.
const PSM_OUTCOME_POINTER =
  "This leg feeds the PSM-outcome figure on the Lifetime flows panel's heading row, which values every priced PSM-share row at the feed it settled at and states the position's net equity effect there.";

// Two legs need a summary that does NOT read as if this CDP was redeemed by
// an event of its own: it is the CDP's pro-rata share of the MARKET's PSM
// redemptions, settled onto it at its own touches — never a redemption this
// CDP experienced directly.
const LEG_SUMMARY_OVERRIDE: Partial<Record<PolarisLifetimeLeg, (unit: string) => string>> = {
  "pETH from PSM mints": (unit) =>
    `Lifetime pETH from mints at the market's peg stability module (PSM), in ${unit} — the sum of this position's pro-rata share of every PSM mint, settled onto it at each of its own events (\`_mintRedeemCollGain\` > 0). Each term is a field the cdpManager itself emitted; the sum is the index's, and the replay identity ties every side's sums back to the last resulting figure exactly. ${PSM_OUTCOME_POINTER}`,
  "pETH to PSM redemptions": (unit) =>
    `Lifetime pETH to redemptions at the market's peg stability module (PSM), in ${unit} — this position was never redeemed by an event of its own; the sum is its pro-rata share of the market's PSM redemptions, settled onto it at each of its own events (\`_mintRedeemCollGain\` < 0). Each term is a field the cdpManager itself emitted; the sum is the index's, and the replay identity ties every side's sums back to the last resulting figure exactly. ${PSM_OUTCOME_POINTER}`,
  "debt from PSM mints": (unit) =>
    `Lifetime debt from mints at the market's peg stability module (PSM), in ${unit} — the sum of this position's pro-rata share of the debt every PSM mint added, settled onto it at each of its own events (\`_mintRedeemDebtGain\` > 0). Each term is a field the cdpManager itself emitted; the sum is the index's, and the replay identity ties every side's sums back to the last resulting figure exactly. ${PSM_OUTCOME_POINTER}`,
  "debt cleared by PSM redemptions": (unit) =>
    `Lifetime debt cleared by redemptions at the market's peg stability module (PSM), in ${unit} — this position was never redeemed by an event of its own; the sum is its pro-rata share of the debt the market's PSM redemptions cleared, settled onto it at each of its own events (\`_mintRedeemDebtGain\` < 0). Each term is a field the cdpManager itself emitted; the sum is the index's, and the replay identity ties every side's sums back to the last resulting figure exactly. ${PSM_OUTCOME_POINTER}`,
};

/** A lifetime sum of one ledger leg over the CDP's whole history. */
export const lifetimeLegProv = (
  d: PolarisDeployment,
  leg: PolarisLifetimeLeg,
  unit: string,
  market: PolarisMarket,
): Provenance => ({
  kind: "derived",
  pclass: "indexed",
  verify: { kind: "rollup", text: "Rolls up to the CDPUpdated rows summed" },
  words: LEG_WORDS[leg],
  summary:
    LEG_SUMMARY_OVERRIDE[leg]?.(unit) ??
    `Lifetime ${leg} (${unit}) — the sum of the CDPUpdated leg that carries it, over every event from the open. Each term is a field the cdpManager itself emitted; the sum is the index's, and the replay identity ties every side's sums back to the last resulting figure exactly.`,
  contract: { name: `Polaris ${stableOf(market)} CDPManager`, address: d.contracts.markets[market].cdpManager },
  via: `${POLARIS_VIA} · ${LEG_VIA[leg]} · open → last event`,
});

// ── the oracle-at-block lane (state) ─────────────────────────────────────────

const priceFeedContract = (d: PolarisDeployment, market: PolarisMarket) => ({
  name: `Polaris ${stableOf(market)} price feed`,
  address: d.contracts.markets[market].priceFeed,
});

const dp4 = (n: number): string => numberText(n, { minimumFractionDigits: 4, maximumFractionDigits: 4 });

/** pETH priced in the market's stablecoin at this event's own block — the
 *  market's price feed `previewPrice()`, captured by the oracle-at-block lane
 *  (`polaris_oracle_at_block`) and joined onto the row by its block number.
 *  This is the feed at the END of the block, not necessarily the price the
 *  row's own transaction saw: it equals the price a PSM mint in that block
 *  used, except on a block where another user's bonding-curve write landed
 *  at a LATER transaction index than the touch (proven on blocks 11,642,416 /
 *  11,642,274 / 11,642,132) — the PSM's own mint logs reproduce this figure
 *  exactly on every other block (the lane's own verifier, check 1). */
export const atBlockPriceProv = (
  d: PolarisDeployment,
  coords: PolarisCoords,
  priceAtBlock: NonNullable<PolarisContext["priceAtBlock"]>,
  market: PolarisMarket,
): Provenance => {
  const stable = stableOf(market);
  const identity =
    priceAtBlock.curve != null && priceAtBlock.ethInDebt != null
      ? ` Identity: previewPrice = currentPrice × previewReservePriceInDebt ÷ 1e18 — the bonding curve's pETH-in-ETH rate (${dp4(priceAtBlock.curve)}) times ETH priced in ${stable} (${dp4(priceAtBlock.ethInDebt)}).`
      : "";
  return {
    kind: "chain",
    pclass: "oracle",
    verify: {
      kind: "recompute",
      text:
        coords.blockNumber != null
          ? `Re-run previewPrice() on the ${stable} price feed at block ${coords.blockNumber} against an archive node.`
          : `Re-run previewPrice() on the ${stable} price feed.`,
    },
    words: POLARIS_EVENT_NOTES.price,
    summary: `pETH priced in ${stable} at the end of this event's block — the ${stable} price feed's own \`previewPrice()\`, read at that block by the oracle-at-block lane. It is the feed value the block closed with, not necessarily the value the row's own transaction saw: a bonding-curve trade later in the same block, or inside the row's own transaction, moves the feed after the read. On the mint and redemption logs of the peg stability module (PSM), which state the price they used, the two agree exactly on about nine blocks in ten; where they differ the gap is typically around a hundredth of a percent and at most 1.7% on the blocks measured.${identity}`,
    contract: priceFeedContract(d, market),
    via: `polaris_oracle_at_block · ${fieldSeg("previewPrice()", priceAtBlock.raw)}${atBlock(coords)}`,
    inputs: eventInputs(coords, [
      {
        label: "bonding curve",
        value: d.contracts.core.bondingCurve,
        kind: "chain",
        note: "currentPrice() — pETH in ETH",
      },
    ]),
  };
};
