// Provenance vocabulary for the Fluid LIVE position read — the risk surfaces'
// sources (/api/chain/fluid/position → VaultResolver.positionByNftId at the
// head block). Three kinds of source:
//
//   • STATE — the resolver's settled read: it runs the vault's OWN
//     fetchLatestPosition settlement math (every liquidation sweep applied)
//     and converts raw units through the live exchange prices (accrued
//     interest included). Also the governance config block (collateralFactor /
//     liquidationThreshold / liquidationMaxLimit / liquidationPenalty) read
//     from the vault through the same call.
//   • ORACLE — the vault's own oracle price. A Fluid oracle prices the
//     collateral IN THE DEBT TOKEN (debt per col); the protocol has no USD
//     feed anywhere — this pair price is the entire space the liquidation
//     engine judges in, so it is the space every risk figure here renders in.
//   • DERIVED — the ratio (borrow ÷ collateral × liquidate-price), the
//     liquidation price (the same equation rearranged), and the debt-token
//     valuation of the collateral — arithmetic over those same-block reads,
//     so chain-derived.
//
// The decode, the 1e(27 + debtDec − colDec) price scale and the ratio
// identity are proven on-chain by scripts/verify-fluid-chain.mjs.

import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { priceOperand } from "@/lib/shared/price-operand";
import { formatExact, formatExactDecimal, shiftDecimal } from "@/lib/utils/format";
import { FLUID_ADDRESSES } from "./asset-catalog";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { FLUID_LIMIT_NOTES, FLUID_POSITION_NOTES } from "./receipt-notes";

const LANE_VIA = "GET /api/chain/fluid/position";

const RESOLVER_CONTRACT = { name: "Fluid VaultResolver", address: FLUID_ADDRESSES.VAULT_RESOLVER };
const vaultContract = (vault: string, pair?: string) => ({
  name: pair ? `Fluid vault (${pair})` : "Fluid vault",
  address: vault,
});

const recompute = (text: string): ProvVerify => ({ kind: "recompute", text });

const LIMITS: Readonly<Record<string, ReceiptNote>> = {
  collateralFactor: FLUID_LIMIT_NOTES.collateralFactor,
  liquidationThreshold: FLUID_LIMIT_NOTES.threshold,
  liquidationMaxLimit: FLUID_LIMIT_NOTES.maxLimit,
  liquidationPenalty: FLUID_LIMIT_NOTES.penalty,
};
/** A field of the vault's config block, in words. */
export const fluidLimitNote = (field: string): ReceiptNote | undefined => LIMITS[field];

/** Position-card / narration settled figure — the resolver's live read at the
 *  head block (the page's own eth_call, not the worker's stamped sweep). */
const liveSettledProv_ = (side: "supply" | "borrow", sym: string, blockNumber?: number | null): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute(
    "Re-run the VaultResolver.positionByNftId eth_call against any node — the resolver reproduces this figure",
  ),
  words: side === "supply" ? FLUID_POSITION_NOTES.collateral : FLUID_POSITION_NOTES.debt,
  summary: `${sym} the position's ${side === "supply" ? "collateral" : "debt"} settles to NOW — VaultResolver.positionByNftId read live${blockNumber ? ` at block ${blockNumber}` : " at the head block"}: the resolver runs the vault's OWN fetchLatestPosition settlement math (every liquidation sweep applied) and converts raw units through the live exchange prices, so interest accrued to this block is included. The protocol's own reckoning of this position, this moment.`,
  contract: RESOLVER_CONTRACT,
  via: `${LANE_VIA} · VaultResolver.positionByNftId @ head · ${side === "supply" ? "supply" : "borrow"}`,
});

/** A governance risk line (collateralFactor / liquidationThreshold /
 *  liquidationMaxLimit / liquidationPenalty) from the vault's config block. */
const vaultConfigProv_ = (what: string, field: string, vault: string, pair?: string): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute(`Re-run VaultResolver.positionByNftId (or getVaultEntireData) and read configs.${field}`),
  words: fluidLimitNote(field),
  summary: `${what} — the vault's governance-set risk line, read live from the vault's own config through the VaultResolver (configs.${field}, a 1e4-scaled percent). Each Fluid vault is one (collateral, debt) pair with its own lines.`,
  contract: vaultContract(vault, pair),
  via: `${LANE_VIA} · VaultResolver.positionByNftId @ head · configs.${field}`,
});

/** The live read's figures the risk receipts list. */
export type FluidRiskFigures = Pick<
  FluidPositionChainResponse,
  | "vault"
  | "supplyExact"
  | "borrowExact"
  | "supplyDecimals"
  | "borrowDecimals"
  | "collateralFactor"
  | "liquidationThreshold"
  | "oraclePriceOperateRaw"
  | "oraclePriceLiquidateRaw"
  | "oraclePriceDebtPerCol"
  | "oraclePriceLiquidateDebtPerCol"
>;

const legRow = (leg: "borrow" | "supply", r: FluidRiskFigures, sym: string): ProvInput => ({
  label: leg,
  value: `${formatExactDecimal(leg === "borrow" ? r.borrowExact : r.supplyExact)} ${sym}`,
  kind: "chain",
  pclass: "state",
  note: `settled ${leg === "borrow" ? "debt" : "collateral"} @ head`,
});

/** One of the vault oracle's two prices, from its raw where that is the figure
 *  the page works with. */
const oracleRow = (which: "Operate" | "Liquidate", r: FluidRiskFigures, debtSym: string): ProvInput => {
  const [price, raw] =
    which === "Operate"
      ? [r.oraclePriceDebtPerCol, r.oraclePriceOperateRaw]
      : [r.oraclePriceLiquidateDebtPerCol, r.oraclePriceLiquidateRaw];
  const places = 27 + r.borrowDecimals - r.supplyDecimals;
  const note = `configs.oraclePrice${which}`;
  return {
    label: "oracle price",
    kind: "chain",
    pclass: "oracle",
    ...(price == null
      ? { value: "—", note }
      : priceOperand(price, places >= 0 ? shiftDecimal(raw, places) : null, { unit: debtSym, note })),
  };
};

const limitRow = (
  label: string,
  field: "collateralFactor" | "liquidationThreshold",
  r: FluidRiskFigures,
): ProvInput => ({
  label,
  value: `${formatExact(r[field] * 100)}%`,
  kind: "chain",
  pclass: "state",
  note: `configs.${field}`,
});

/** The position's ratio in the engine's own space. */
const fluidRatioProv_ = (colSym: string, debtSym: string, r: FluidRiskFigures, pair?: string): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: recompute(
    "Recompute borrow ÷ (supply × oracle liquidate-price) from the same positionByNftId call — scripts/verify-fluid-chain.mjs proves the identity",
  ),
  words: FLUID_POSITION_NOTES.ratio,
  summary: `The position's ratio — settled ${debtSym} debt ÷ (settled ${colSym} collateral × the vault oracle's liquidate price), every input from ONE resolver read at the same block. This is the exact quantity Fluid's liquidation engine compares with the vault's liquidation threshold. A borrow is checked against the collateral factor at the oracle's operate price.`,
  contract: vaultContract(r.vault, pair),
  via: `${LANE_VIA} · derived ratio`,
  formula: "borrow ÷ (supply × oracle price)",
  inputs: [legRow("borrow", r, debtSym), legRow("supply", r, colSym), oracleRow("Liquidate", r, debtSym)],
});

/** Liquidation price — the debt-per-col price at which the ratio hits the
 *  vault's liquidation threshold. */
const fluidLiqPriceProv_ = (colSym: string, debtSym: string, r: FluidRiskFigures, pair?: string): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: recompute("Recompute borrow ÷ (supply × liquidationThreshold) from the same positionByNftId call"),
  words: FLUID_POSITION_NOTES.liquidatesAt,
  summary: `Liquidation price — the ${colSym} price (in ${debtSym}, the vault's own price space) at which this position's ratio hits the vault's liquidation threshold: borrow ÷ (supply × threshold), every input from one resolver read at the same block (the liquidation equation rearranged for price).`,
  contract: vaultContract(r.vault, pair),
  via: `${LANE_VIA} · derived ratio`,
  formula: "borrow ÷ (supply × liquidation threshold)",
  inputs: [
    legRow("borrow", r, debtSym),
    legRow("supply", r, colSym),
    limitRow("liquidation threshold", "liquidationThreshold", r),
  ],
});

const fluidRoomProv_ = (colSym: string, debtSym: string, r: FluidRiskFigures, pair?: string): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  verify: recompute(
    "Recompute supply × oraclePriceOperate × collateralFactor − borrow from the same positionByNftId call",
  ),
  words: FLUID_POSITION_NOTES.room,
  summary: `Room to borrow, in ${debtSym}. The ${colSym} collateral at the price the vault's oracle gives for a borrow, times the vault's collateral factor, less the debt, and 0 where the debt is past that. Every input comes from one resolver read at the same block.`,
  contract: vaultContract(r.vault, pair),
  via: `${LANE_VIA} · derived amount`,
  formula: "max(0, supply × oracle price × collateral factor − borrow)",
  inputs: [
    legRow("supply", r, colSym),
    oracleRow("Operate", r, debtSym),
    limitRow("collateral factor", "collateralFactor", r),
    legRow("borrow", r, debtSym),
  ],
});

/** The vault's current borrow rate, from the same live read as the position:
 *  the resolver's rates block (exchangePricesAndRates.borrowRateVault, a
 *  1e2-precision percent). Null on a smart debt leg, where the figure is only
 *  the vault's own component. */
const liveBorrowRateProv_ = (vault: string, pair?: string): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: recompute("Re-run VaultResolver.positionByNftId and read vaultData.exchangePricesAndRates.borrowRateVault"),
  words: FLUID_POSITION_NOTES.borrowRate,
  summary:
    "The vault's current borrow rate, annual. It is the resolver's rates block (exchangePricesAndRates.borrowRateVault), the Liquidity Layer's rate with the vault's magnifier applied, and it floats with how heavily the vault is used; this is the rate at the head block.",
  contract: vaultContract(vault, pair),
  via: `${LANE_VIA} · VaultResolver.positionByNftId @ head · exchangePricesAndRates.borrowRateVault`,
});

// Each receipt over the live read, stamped with rails-server's read of its block
// when the reader read through it (`readBy`, last).
export const liveSettledProv = (
  side: "supply" | "borrow",
  sym: string,
  blockNumber?: number | null,
  readBy?: ServerRead | null,
): Provenance => stampServerRead(liveSettledProv_(side, sym, blockNumber), readBy);
export const vaultConfigProv = (
  what: string,
  field: string,
  vault: string,
  pair?: string,
  readBy?: ServerRead | null,
): Provenance => stampServerRead(vaultConfigProv_(what, field, vault, pair), readBy);
export const fluidRatioProv = (
  colSym: string,
  debtSym: string,
  r: FluidRiskFigures,
  pair?: string,
  readBy?: ServerRead | null,
): Provenance => stampServerRead(fluidRatioProv_(colSym, debtSym, r, pair), readBy);
export const fluidLiqPriceProv = (
  colSym: string,
  debtSym: string,
  r: FluidRiskFigures,
  pair?: string,
  readBy?: ServerRead | null,
): Provenance => stampServerRead(fluidLiqPriceProv_(colSym, debtSym, r, pair), readBy);
export const fluidRoomProv = (
  colSym: string,
  debtSym: string,
  r: FluidRiskFigures,
  pair?: string,
  readBy?: ServerRead | null,
): Provenance => stampServerRead(fluidRoomProv_(colSym, debtSym, r, pair), readBy);
export const liveBorrowRateProv = (vault: string, pair?: string, readBy?: ServerRead | null): Provenance =>
  stampServerRead(liveBorrowRateProv_(vault, pair), readBy);
