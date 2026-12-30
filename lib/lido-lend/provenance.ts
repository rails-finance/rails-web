// Receipts for every Lido Lend figure, graded into the step classes
// (rails-ops playbooks/template-tier-protocol-onboarding.md §3E):
//   emitted  a field of the event's log (Supply, Settle, FallbackExit, …)
//   state    a value equal to a slot a contract stores: the core's
//            position(id, user).collateral, and the controller's activation
//            split, supply cap, freeze and pause (a state read of the
//            controller, not the core)
//   indexed  what the index computes: debt and supply from shares at the
//            market's replayed totals, counts of changes
// Lido Lend has no USD oracle, so no figure here is priced in dollars.

import { LIDO_MATURED_LINE } from "./words";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { formatExactDecimal, shiftDecimal } from "@/lib/utils/format";
import { vaultTotalAssets } from "@/lib/lido-lend/vault";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { LidoLendHeadPosition } from "@/lib/lido-lend/head";
import {
  LIDO_LEND_EVENT_NOTES as EVENT,
  LIDO_LEND_MARKET_NOTES as MARKET,
  LIDO_LEND_POSITION_NOTES as POSITION,
  lidoLendPartAfter,
  lidoLendPartNow,
} from "@/lib/lido-lend/receipt-notes";
import { LIDO_LEND_CONTRACTS, type LidoLendMarket } from "@/lib/lido-lend/deployment";

export interface LidoLendCoords {
  txHash?: string;
  blockNumber?: number;
  marketId: string;
  account?: string;
  /** The account's previous row on the borrow side, where the page holds it. */
  previous?: { debtAfter: string; block: number };
}

const n = (v: number) => v.toLocaleString("en-US");
const VIA = "Rails index · lido-lend events";
const CORE = { name: "LidoLend (core)", address: LIDO_LEND_CONTRACTS.core };
const controllerOf = (m: LidoLendMarket) => ({ name: "LidoLendMarketController", address: m.controller });

const txVerify = (c: LidoLendCoords): ProvVerify | undefined =>
  c.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", c.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

const recompute = (text: string): ProvVerify => ({ kind: "recompute", text });

function coordsInputs(c: LidoLendCoords): ProvInput[] {
  const out: ProvInput[] = [{ label: "market", value: c.marketId, kind: "chain", note: "Lido Lend market id" }];
  if (c.account) out.push({ label: "account", value: c.account, kind: "chain", note: "the position's account" });
  if (c.blockNumber != null)
    out.push({ label: "block", value: String(c.blockNumber), kind: "chain", note: "event block" });
  if (c.txHash) out.push({ label: "tx", value: c.txHash, kind: "chain", note: "captured log" });
  return out;
}

const scaling = (raw: string | undefined, places = 18) =>
  raw ? { raw, places, why: "WETH and wstETH both carry 18 decimals" } : undefined;

// ── Event fields ─────────────────────────────────────────────────────────────

/** A field of the event's log. `log` names the event, `field` its
 *  parameter; `contract` the emitter (the core unless stated). */
export const emittedProv = (
  what: string,
  log: string,
  field: string,
  c: LidoLendCoords,
  words: ReceiptNote,
  contract: { name: string; address: string } = CORE,
): Provenance => ({
  words,
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(c),
  summary: `${what}. The ${field} field of the ${log} log ${contract.name} emitted${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}, scaled by the token's decimals.`,
  contract,
  via: `${VIA} · ${log} log · ${field}`,
  inputs: coordsInputs(c),
});

/** The core's `position(id, user).collateral` after the event: replayed from
 *  the logs, and equal to the slot, so a state read confirms it. Activating
 *  and dust collateral are in it. */
export const collateralAfterProv = (sym: string, c: LidoLendCoords, words = EVENT.heldAfter): Provenance => ({
  words,
  kind: "chain",
  pclass: "state",
  verify: recompute(
    `To check: ask an archive node for LidoLend.position(${c.marketId.slice(0, 10)}…, account) at block ${c.blockNumber != null ? n(c.blockNumber) : "the event's"}.`,
  ),
  summary: `Collateral (${sym}) after this event. The core's position(id, user).collateral, replayed from the position's SupplyCollateral, WithdrawCollateral, Liquidate and Settle logs. It counts active, activating and dust collateral together.`,
  contract: CORE,
  via: `${VIA} · Σ collateral moves in log order`,
  inputs: coordsInputs(c),
});

/** One part of the collateral after an event, from the index's replay of the
 *  controller's activation logs. */
export const splitAfterProv = (
  bucket: "Active" | "Activating" | "Dust",
  sym: string,
  m: LidoLendMarket,
  c: LidoLendCoords,
  /** The rows Active is worked from: the collateral less the other two. */
  parts: ProvInput[] = [],
): Provenance => ({
  words: lidoLendPartAfter(bucket),
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(
    `To check: ask an archive node for positionOf(${c.account ?? "account"}) on the market's controller at block ${c.blockNumber != null ? n(c.blockNumber) : "the event's"}.`,
  ),
  summary: `${bucket} collateral (${sym}) after this event. The controller's split of the collateral, replayed from its activation logs and the core's collateral moves.`,
  contract: controllerOf(m),
  via: `${VIA} · controller collateral logs`,
  ...(bucket === "Active" ? { formula: "collateral − activating − dust" } : {}),
  inputs: [...parts, ...coordsInputs(c)],
});

/** One figure of a row, as a receipt's input. */
export const rowInput = (label: string, value: string, note?: string): ProvInput => ({
  label,
  value,
  kind: "chain-derived",
  pclass: "indexed",
  ...(note ? { note } : {}),
});

/** A balance just before an event, a change across it, or the interest since
 *  the last one: each from the row's balances either side of the event. */
export const acrossEventProv = (
  what: string,
  body: string,
  formula: string,
  c: LidoLendCoords,
  inputs: ProvInput[],
  words: ReceiptNote,
): Provenance => ({
  words,
  kind: "chain-derived",
  pclass: "indexed",
  summary: `${what}. ${body}`,
  contract: CORE,
  via: `${VIA} · the position's balances either side of the event`,
  formula,
  inputs: [...inputs, ...coordsInputs(c)],
});

/** A depositor's vault shares in the loan token at the end of an event's
 *  transaction (lib/lido-lend/vault.ts). */
export const vaultAtEventProv = (
  what: string,
  m: LidoLendMarket,
  c: LidoLendCoords,
  /** Integers as the contracts store them. */
  v: { shares: string; vaultAssets: string; vaultSupply: string },
  block: string,
  words: ReceiptNote,
): Provenance => ({
  words,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: ask an archive node for convertToAssets(shares) on ${m.vault.name} at block ${block}.`),
  summary: `${what} in ${m.loan.symbol} at the end of the transaction at block ${block}. The vault's supply in the market over its share supply, times the shares, rounded down as ${m.vault.name} converts them.`,
  contract: { name: m.vault.name, address: m.vault.address },
  via: `${VIA} · vault Transfer logs, the market's totals`,
  formula: "shares × (vault supply in the market + 1) ÷ (vault share supply + 1)",
  inputs: [
    rowInput("shares", v.shares, "the contract's integer"),
    {
      label: "vault supply in the market",
      value: v.vaultAssets,
      kind: "derived",
      step: true,
      note: `${m.loan.symbol}, the contract's integer: the vault's supply shares at the market's totals`,
    },
    rowInput("vault share supply", v.vaultSupply, "the contract's integer"),
    ...coordsInputs(c),
  ],
});

/** How far the oracle's price can fall before the LTV after an event reaches
 *  the LLTV. */
export const fallAtEventProv = (
  m: LidoLendMarket,
  c: LidoLendCoords,
  v: { debt: string; collateral: string; price: string; priceBlock: number },
): Provenance => ({
  ...ltvAtEventProv(m, c, v),
  words: EVENT.canFall,
  summary: `How far the market oracle's ${m.collateral.symbol} price can fall, the debt held, before the position's LTV after this event reaches the market's ${Math.round(m.lltv * 100)}% LLTV. The price is the oracle's at the end of block ${n(v.priceBlock)}.`,
  formula: "1 − debt ÷ (collateral × price × LLTV)",
  inputs: [
    ...(ltvAtEventProv(m, c, v).inputs ?? []),
    {
      label: "LLTV",
      value: `${formatExactDecimal(shiftDecimal(m.lltvRaw, 16))}%`,
      kind: "chain",
      pclass: "state",
      note: "market params",
    },
  ],
});

/** The collateral split as Rails states it now (the positions route's
 *  `activation`): the controller's buckets after the borrower's last log,
 *  with a lot past its unlock time counted as active unless a guardian ban,
 *  a strike or a market freeze holds it. */
export const splitNowProv = (
  bucket: "Active" | "Activating" | "Dust",
  m: LidoLendMarket,
  c: LidoLendCoords,
  raw: string,
  /** The figure includes a lot past its unlock time that the controller
   *  still holds as activating. */
  matured = false,
): Provenance => ({
  words: lidoLendPartNow(bucket, matured),
  kind: "derived",
  pclass: "indexed",
  ...(matured ? { note: LIDO_MATURED_LINE } : {}),
  verify: recompute(
    `To check: call positionOf(market id, ${c.account ?? "account"}) on the market's controller, then count an activating lot whose unlock time has passed as active where isBanned, the strikes and the freeze are all clear.`,
  ),
  summary: `${bucket} collateral now. The controller's split as of the account's last recorded activity, a lot past its unlock time counted as active unless a guardian ban, a strike or a market freeze holds it.`,
  contract: controllerOf(m),
  via: `${VIA} · controller collateral logs, the unlock time against now`,
  inputs: coordsInputs(c),
  scaling: { raw, places: m.collateral.decimals, why: "wstETH carries 18 decimals" },
});

/** Debt from borrow shares at the market's totals (toAssetsUp). */
export const debtProv = (
  sym: string,
  c: LidoLendCoords,
  args: { raw?: string; shares?: string; totals?: { borrowAssets: string; borrowShares: string } },
  words = EVENT.owedAfter,
): Provenance => ({
  words,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(
    "To check: read LidoLend.position(id, user).borrowShares and LidoLend.market(id) at the block, and convert as below.",
  ),
  summary: `${sym} the position owes${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. Its borrow shares at the market's totalBorrowAssets ÷ totalBorrowShares, rounded up as the core rounds a debt. The totals are the index's replay of the market's logs.`,
  contract: CORE,
  via: `${VIA} · borrow shares × market totals (Blue's SharesMathLib)`,
  formula: "ceil(shares × (totalBorrowAssets + 1) ÷ (totalBorrowShares + 10^6))",
  inputs: [
    ...(args.shares
      ? [{ label: "borrow shares", value: args.shares, kind: "chain" as const, pclass: "state" as const }]
      : []),
    ...(args.totals
      ? [
          { label: "totalBorrowAssets", value: args.totals.borrowAssets, kind: "chain-derived" as const },
          { label: "totalBorrowShares", value: args.totals.borrowShares, kind: "chain-derived" as const },
        ]
      : []),
    ...coordsInputs(c),
  ],
  scaling: scaling(args.raw),
});

/** Supply from supply shares at the market's totals (toAssetsDown). */
export const suppliedProv = (
  sym: string,
  c: LidoLendCoords,
  args: { raw?: string; shares?: string | null; totals?: { supplyAssets: string | null; supplyShares: string | null } },
  words = EVENT.suppliedAfter,
): Provenance => ({
  words,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(
    "To check: read LidoLend.position(id, user).supplyShares and LidoLend.market(id) at the block, and convert as below.",
  ),
  summary: `${sym} the position has supplied${c.blockNumber != null ? ` at block ${n(c.blockNumber)}` : ""}. Its supply shares at the market's totalSupplyAssets ÷ totalSupplyShares, rounded down as the core rounds a lender's claim. Interest earned is in it.`,
  contract: CORE,
  via: `${VIA} · supply shares × market totals (Blue's SharesMathLib)`,
  formula: "floor(shares × (totalSupplyAssets + 1) ÷ (totalSupplyShares + 10^6))",
  inputs: [
    ...(args.shares
      ? [{ label: "supply shares", value: args.shares, kind: "chain" as const, pclass: "state" as const }]
      : []),
    ...(args.totals?.supplyAssets && args.totals.supplyShares
      ? [
          { label: "totalSupplyAssets", value: args.totals.supplyAssets, kind: "chain-derived" as const },
          { label: "totalSupplyShares", value: args.totals.supplyShares, kind: "chain-derived" as const },
        ]
      : []),
    ...coordsInputs(c),
  ],
  scaling: scaling(args.raw),
});

// ── The market ───────────────────────────────────────────────────────────────

/** A total of market(id), replayed by the index at its block. */
export const marketTotalProv = (
  what: string,
  field: "totalSupplyAssets" | "totalBorrowAssets" | "fee",
  m: LidoLendMarket,
  block: number,
  raw?: string,
): Provenance => ({
  words: { totalSupplyAssets: MARKET.supplied, totalBorrowAssets: MARKET.borrowed, fee: MARKET.fee }[field],
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: ask an archive node for LidoLend.market(${m.id.slice(0, 10)}…) at block ${n(block)}.`),
  summary: `${what} at block ${n(block)}. The index replays market(id).${field} from the market's logs.`,
  contract: CORE,
  via: `${VIA} · market state replay · ${field}`,
  scaling: scaling(raw),
});

/** A figure worked from the market's two totals: what is left to withdraw, or
 *  the share of the supply that is lent out. */
export const marketFromTotalsProv = (
  what: "Available" | "Utilization",
  m: LidoLendMarket,
  block: number,
  raw: { supply: string; borrow: string },
): Provenance => ({
  words: what === "Available" ? MARKET.liquidity : MARKET.utilization,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: ask an archive node for LidoLend.market(${m.id.slice(0, 10)}…) at block ${n(block)}.`),
  summary: `${what} at block ${n(block)}. ${what === "Available" ? "The WETH supplied less the WETH borrowed" : "The WETH borrowed over the WETH supplied"}, both from the index's replay of the market's logs.`,
  contract: CORE,
  via: `${VIA} · market state replay`,
  formula: what === "Available" ? "totalSupplyAssets − totalBorrowAssets" : "totalBorrowAssets ÷ totalSupplyAssets",
  inputs: (
    [
      ["totalSupplyAssets", raw.supply],
      ["totalBorrowAssets", raw.borrow],
    ] as const
  ).map(([label, v]) => ({
    label,
    value: `${formatExactDecimal(shiftDecimal(v, m.loan.decimals))} ${m.loan.symbol}`,
    kind: "chain-derived",
    pclass: "indexed",
    note: `market(id).${label}`,
  })),
});

const atBlock = (block: number | null) => (block != null ? ` at block ${n(block)}` : "");

/** A value the controller stores (supply cap, frozen, pause end). */
export const controllerStateProv = (
  what: string,
  m: LidoLendMarket,
  block: number | null,
  words: ReceiptNote,
  raw?: string,
): Provenance => ({
  words,
  kind: "chain",
  pclass: "state",
  verify: recompute(`To check: read the market's controller${atBlock(block)}.`),
  summary: `${what}${atBlock(block)}. The market's controller stores it, as the latest of its SupplyCapSet, FrozenSet, Paused and Resumed logs sets it.`,
  contract: controllerOf(m),
  via: `${VIA} · controller logs`,
  scaling: raw ? scaling(raw) : undefined,
});

/** The market's LLTV: one of its MarketParams, fixed at creation because the
 *  market id is their hash, as on Morpho Blue, which the core forks. */
export const marketLltvProv = (m: LidoLendMarket): Provenance => ({
  words: MARKET.lltv,
  kind: "chain",
  pclass: "state",
  verify: recompute(
    `To check: call idToMarketParams(${m.id.slice(0, 10)}…) on the core, or hash the market's params and compare the id.`,
  ),
  summary: `LLTV, ${Math.round(m.lltv * 100)}%. The LTV past which the position can be liquidated. One of the market's params, set when the market was created; the market id is their hash, so it cannot change.`,
  contract: CORE,
  via: "idToMarketParams(id).lltv",
  inputs: [
    { label: "market", value: m.id, kind: "chain", note: "Lido Lend market id" },
    { label: "lltv", value: m.lltvRaw, kind: "chain", pclass: "state", note: "as the core stores it, 1e18 scale" },
  ],
});

/** The liquidator's bonus: worked from the LLTV as on Morpho Blue; no
 *  contract stores it. */
export const marketLifProv = (m: LidoLendMarket): Provenance => ({
  words: MARKET.bonus,
  kind: "derived",
  pclass: "state",
  summary:
    "Liquidation bonus. What a liquidator receives over the debt repaid: the Liquidation Incentive Factor less 1. The core works the factor out from the market's LLTV, so it cannot change.",
  contract: CORE,
  via: "the market's LLTV",
  formula: "min(1.15, 1 ÷ (0.3 × LLTV + 0.7)) − 1",
  inputs: [
    {
      label: "LLTV",
      value: `${formatExactDecimal(shiftDecimal(m.lltvRaw, 16))}%`,
      kind: "chain",
      pclass: "state",
      note: "market params",
    },
  ],
});

/** Settlement on: fixed at the market's creation (the core's EnableSettlement). */
export const settlementProv = (m: LidoLendMarket): Provenance => ({
  words: MARKET.settlement,
  kind: "chain",
  pclass: "state",
  verify: recompute("To check: read the core's isSettlementEnabled for the market id."),
  summary:
    "Settlement on. The core's EnableSettlement log at the market's creation turned it on, and the core has no setter for it.",
  contract: CORE,
  via: `${VIA} · EnableSettlement log`,
  inputs: [{ label: "market", value: m.id, kind: "chain" }],
});

/** How many times a control changed: a count of the controller's logs. */
export const changeCountProv = (
  what: string,
  logs: string,
  m: LidoLendMarket,
  block: number | null,
  capped = false,
): Provenance => ({
  words: capped ? MARKET.changesNewest : MARKET.changes,
  kind: "chain-derived",
  pclass: "indexed",
  summary: capped
    ? `${what} among the market's newest 1,000 control changes${block != null ? ` up to block ${n(block)}` : ""}. A count of the controller's ${logs} logs in the newest 1,000 the index serves.`
    : `${what}${block != null ? ` up to block ${n(block)}` : ""}. A count of the controller's ${logs} logs the index holds since the market's deployment.`,
  contract: controllerOf(m),
  via: `${VIA} · count of ${logs} logs`,
});

/** An account's vault shares: the running sum of the vault's Transfer logs
 *  to and from it, mints and burns included. */
export const vaultSharesProv = (m: LidoLendMarket, c: LidoLendCoords): Provenance => ({
  words: POSITION.vaultShares,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: call balanceOf(${c.account ?? "the account"}) on ${m.vault.name}.`),
  summary: `Vault shares. The sum of ${m.vault.name}'s Transfer logs to and from the account, which equals its balanceOf.`,
  contract: { name: m.vault.name, address: m.vault.address },
  via: `${VIA} · vault Transfer logs`,
  inputs: coordsInputs(c),
});

/** What the vault's supply shares are worth at the market's totals, where the
 *  page holds them. */
function vaultAssetsRow(
  m: LidoLendMarket,
  v: { vaultCoreShares: string | null; totals: { supplyAssets: string | null; supplyShares: string | null } | null },
): ProvInput[] {
  const assets = vaultTotalAssets({
    tsa: v.totals?.supplyAssets,
    tss: v.totals?.supplyShares,
    coreShares: v.vaultCoreShares,
    vaultSupply: null,
    loanDecimals: m.loan.decimals,
  });
  return assets == null
    ? []
    : [
        {
          label: "vault supply in the market",
          value: assets.toString(),
          kind: "derived",
          step: true,
          note: `${m.loan.symbol}, the contract's integer: the vault's supply shares at the market's totals`,
        },
        rowInput("totalSupplyAssets", v.totals!.supplyAssets!),
        rowInput("totalSupplyShares", v.totals!.supplyShares!),
      ];
}

/** A depositor's vault shares in WETH at the index's sealed block
 *  (lib/lido-lend/vault.ts). */
export const vaultValueProv = (
  m: LidoLendMarket,
  c: LidoLendCoords,
  v: {
    /** Integers as the contracts store them. */
    shares: string;
    vaultTotalShares: string | null;
    vaultCoreShares: string | null;
    totals: { supplyAssets: string | null; supplyShares: string | null } | null;
  },
): Provenance => ({
  words: POSITION.vaultWorth,
  kind: "chain-derived",
  pclass: "indexed",
  verify: recompute(`To check: call convertToAssets(shares) on ${m.vault.name}${atBlock(c.blockNumber ?? null)}.`),
  summary: `The vault shares in ${m.loan.symbol}${atBlock(c.blockNumber ?? null)}${c.blockNumber != null ? ", the last block Rails' index sealed" : ""}. The vault's supply in the market (its supply shares at the market's totals) over the vault's share supply, times the account's shares, rounded down as ${m.vault.name} converts them.`,
  contract: { name: m.vault.name, address: m.vault.address },
  via: `${VIA} · vault Transfer logs, the market's totals`,
  formula: "shares × (vault supply in the market + 1) ÷ (vault share supply + 1)",
  inputs: [
    rowInput("shares", v.shares, "the contract's integer"),
    ...vaultAssetsRow(m, v),
    ...(v.vaultTotalShares
      ? [{ label: "vault share supply", value: v.vaultTotalShares, kind: "chain-derived" as const }]
      : []),
    ...(v.vaultCoreShares
      ? [{ label: "vault supply shares in the market", value: v.vaultCoreShares, kind: "chain-derived" as const }]
      : []),
    ...coordsInputs(c),
  ],
});

/** Accounts banned in the market: those whose last GuardianSignals
 *  Banned / Unbanned log for the market is Banned, counted by the index. */
export const bannedCountProv = (m: LidoLendMarket, block: number | null): Provenance => ({
  words: MARKET.banned,
  kind: "chain-derived",
  pclass: "indexed",
  summary: `Accounts banned by a guardian${block != null ? ` up to block ${n(block)}` : ""}. A count of the accounts whose last Banned or Unbanned log from the market's GuardianSignals is Banned.`,
  contract: { name: "GuardianSignals", address: m.guardianSignals },
  via: `${VIA} · GuardianSignals Banned and Unbanned logs`,
  verify: recompute("To check: call isBanned(market id, account) on GuardianSignals for each account."),
});

// ── At the head block (lib/sources/chain/lido-lend-head.ts) ──────────────────

const LANE = "GET /api/chain/lido-lend/position";
const oracleOf = (m: LidoLendMarket) => ({ name: m.oracle.name, address: m.oracle.address });
const headInputs = (m: LidoLendMarket, block: number, account?: string): ProvInput[] => [
  { label: "market", value: m.id, kind: "chain", note: "Lido Lend market id" },
  ...(account ? [{ label: "account", value: account, kind: "chain" as const, note: "the position's account" }] : []),
  { label: "block", value: String(block), kind: "chain", note: "head block of the read" },
];

/** The oracle's price(): WETH per wstETH, at its 1e36 scale. */
export const headOraclePriceProv = (m: LidoLendMarket, block: number, raw: string): Provenance => ({
  words: POSITION.price,
  kind: "chain",
  pclass: "oracle",
  verify: recompute(`To check: call price() on ${m.oracle.name} (${m.oracle.address}) at block ${n(block)}.`),
  summary: `1 ${m.collateral.symbol} in ${m.loan.symbol} at block ${n(block)}. The market oracle's price(), the price the core's health test and the controller's borrow check use. ${m.oracle.name} returns wstETH's stETH backing at Lido's share rate and counts one stETH as one ETH, so it moves when Lido's oracle reports and states no time.`,
  contract: oracleOf(m),
  via: `${LANE} · price()`,
  scaling: { raw, from: "call", places: 36, why: "the oracle scales by 1e36 for two 18-decimal tokens" },
  inputs: headInputs(m, block),
});

/** The figures the head read answers, as inputs of the receipts worked from
 *  them. */
export const headRows = (m: LidoLendMarket, pos: LidoLendHeadPosition, priceRaw: string) => {
  const row = (label: string, value: string, note?: string): ProvInput => ({
    label,
    value,
    kind: "chain",
    pclass: "state",
    ...(note ? { note } : {}),
  });
  const wsteth = (raw: string) =>
    `${formatExactDecimal(shiftDecimal(raw, m.collateral.decimals))} ${m.collateral.symbol}`;
  const weth = (raw: string) => `${formatExactDecimal(shiftDecimal(raw, m.loan.decimals))} ${m.loan.symbol}`;
  return {
    debt: row("debt", weth(pos.debt.raw), "interest to the block included"),
    collateral: row("collateral", wsteth(pos.collateral.raw), "active, activating and dust"),
    active: row("active", pos.split ? wsteth(pos.split.active.raw) : "", "controller positionOf"),
    activating: row("activating", pos.split ? wsteth(pos.split.activating.raw) : "", "controller positionOf"),
    price: {
      ...row("price", priceRaw, "price(), at its 1e36 scale"),
      pclass: "oracle" as const,
      contract: oracleOf(m),
    },
    oraclePrice: {
      ...row("oracle price", `${formatExactDecimal(shiftDecimal(priceRaw, 36))} ${m.loan.symbol}`, "price() ÷ 1e36"),
      pclass: "oracle" as const,
      contract: oracleOf(m),
    },
    lltv: row("LLTV", `${formatExactDecimal(shiftDecimal(m.lltvRaw, 16))}%`, "market params"),
    ...(pos.minActivation
      ? {
          minActivation: row(
            "minActivationAmount",
            wsteth(pos.minActivation.raw),
            "the controller's activation config",
          ),
        }
      : {}),
    weth,
  };
};

/** A share balance and the market's totals it is valued at, as the core
 *  stores them. */
export const shareRows = (
  side: "Borrow" | "Supply",
  v: { shares: string; assets: string | null | undefined; total: string | null | undefined },
): ProvInput[] => [
  rowInput("shares", v.shares, `${side.toLowerCase()} shares`),
  ...(v.assets != null && v.total != null
    ? [rowInput(`total${side}Assets`, v.assets), rowInput(`total${side}Shares`, v.total)]
    : []),
];

/** A figure the core, the oracle and the controller give at the head, with
 *  the arithmetic that joins them. */
export const headFigureProv = (
  what: string,
  m: LidoLendMarket,
  block: number,
  o: {
    account?: string;
    formula?: string;
    source: "core" | "controller" | "both";
    /** The receipt's body, after its head "<what> at block <n>." */
    body: string;
    words: ReceiptNote;
    inputs?: ProvInput[];
    raw?: string;
  },
): Provenance => ({
  words: o.words,
  kind: o.formula ? "chain-derived" : "chain",
  pclass: "state",
  verify: recompute(
    o.source === "controller"
      ? `To check: call positionOf(${o.account ?? "account"}) on the market's controller at block ${n(block)}.`
      : `To check: read LidoLend.position(id, user) and LidoLend.market(id) at block ${n(block)}, with the oracle's price() there.`,
  ),
  summary: `${what} at block ${n(block)}. ${o.body}`,
  contract: o.source === "controller" ? controllerOf(m) : CORE,
  via: `${LANE} · ${o.source === "controller" ? "controller positionOf" : o.source === "both" ? "core position and market, oracle price(), controller positionOf" : "core position and market, oracle price()"}`,
  ...(o.formula ? { formula: o.formula } : {}),
  inputs: [...(o.inputs ?? []), ...headInputs(m, block, o.account)],
  ...(o.raw
    ? { scaling: { raw: o.raw, from: "call" as const, places: 18, why: "WETH and wstETH both carry 18 decimals" } }
    : {}),
});

/** The market's rate at the head: the IRM's borrowRateView over its slots. */
export const headRateProv = (
  what: "Borrow APY" | "Supply APY",
  m: LidoLendMarket,
  block: number,
  ratePerSecond: string,
  utilization: number,
  fee: number,
): Provenance => ({
  words: what === "Borrow APY" ? MARKET.borrowRate : MARKET.supplyRate,
  kind: "chain-derived",
  pclass: "state",
  verify: recompute(
    `To check: call borrowRateView(marketParams, market(id)) on the IrmRouter (${LIDO_LEND_CONTRACTS.irmRouter}) at block ${n(block)}.`,
  ),
  summary:
    what === "Borrow APY"
      ? `The borrow rate at block ${n(block)}. The per-second rate the IrmRouter gives for the market's state there (it routes to the AdaptiveCurveIrm, capped at 4.47% a year), compounded over a year.`
      : `The supply rate at block ${n(block)}. The borrow rate times the share of the supply that is lent out, less the market's fee, compounded over a year.`,
  contract: { name: "IrmRouter", address: LIDO_LEND_CONTRACTS.irmRouter },
  via: `${LANE} · borrowRateView`,
  formula:
    what === "Borrow APY"
      ? "e^(borrowRateView ÷ 1e18 × 31,536,000) − 1"
      : "e^(borrowRateView ÷ 1e18 × 31,536,000 × utilization × (1 − fee)) − 1",
  inputs: [
    { label: "borrowRateView", value: ratePerSecond, kind: "chain", pclass: "state", note: "per second, WAD" },
    ...(what === "Supply APY"
      ? [
          { label: "utilization", value: utilization.toFixed(6), kind: "chain-derived" as const },
          { label: "fee", value: String(fee), kind: "chain" as const },
        ]
      : []),
    ...headInputs(m, block),
  ],
});

/** The oracle price one event met: price() at the end of the block before. */
export const atBlockPriceProv = (
  m: LidoLendMarket,
  c: LidoLendCoords,
  priceBlock: number,
  raw: string,
  words = EVENT.price,
): Provenance => ({
  words,
  kind: "chain",
  pclass: "oracle",
  verify: recompute(`To check: ask an archive node for price() on ${m.oracle.name} at block ${n(priceBlock)}.`),
  summary: `1 ${m.collateral.symbol} in ${m.loan.symbol} when this event ran. The market oracle's price() at the end of block ${n(priceBlock)}, the state the event's transaction started from.`,
  contract: oracleOf(m),
  via: `GET /api/chain/lido-lend/at-block · price() at block ${n(priceBlock)}`,
  scaling: { raw, from: "call", places: 36, why: "the oracle scales by 1e36 for two 18-decimal tokens" },
  inputs: coordsInputs(c),
});

/** The position's LTV after an event: its debt and collateral after it, the
 *  collateral at the oracle price the event met. */
export const ltvAtEventProv = (
  m: LidoLendMarket,
  c: LidoLendCoords,
  v: { debt: string; collateral: string; price: string; priceBlock: number },
): Provenance => ({
  words: EVENT.ltv,
  kind: "chain-derived",
  pclass: "oracle",
  verify: recompute(`To check: ask an archive node for price() on ${m.oracle.name} at block ${n(v.priceBlock)}.`),
  summary: `The position's LTV after this event. Its ${m.loan.symbol} debt after it over its ${m.collateral.symbol} collateral after it (active, activating and dust, as the core's health test counts it), valued at the oracle's price at the end of block ${n(v.priceBlock)}. Liquidation starts at the market's ${Math.round(m.lltv * 100)}% LLTV.`,
  contract: CORE,
  via: `index row · oracle price() at block ${n(v.priceBlock)}`,
  formula: "debt ÷ (collateral × price)",
  inputs: [
    { label: "debt", value: `${v.debt} ${m.loan.symbol}`, kind: "chain-derived", note: "after the event" },
    { label: "collateral", value: `${v.collateral} ${m.collateral.symbol}`, kind: "chain", note: "after the event" },
    { label: "price", value: `${v.price} ${m.loan.symbol}`, kind: "chain", note: `oracle, block ${v.priceBlock}` },
    ...coordsInputs(c),
  ],
});
