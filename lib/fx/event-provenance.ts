// f(x) Protocol V2 provenance vocabulary.
// ----------------------------------------------------------------------------
// f(x) V2 positions are ERC721 xPOSITIONs on two AaveFundingPools (wstETH /
// WBTC) hanging off one PoolManager; debt is fxUSD (18 dp, NOT $1-pinned —
// fxUSD amounts render as fxUSD tokens, never equated to USD). Two replay
// lanes with DIFFERENT step classes — the grading is the point:
//   • emitted — fields the event itself carries (Operate.deltaColls /
//     deltaDebts, LiquidatePosition.colls / fxUSDDebts / stableDebts, and the
//     same-tx PositionSnapshot's tick / shares / oracle price).
//   • state   — the SETTLED lane: the pool's own getPosition /
//     getPositionDebtRatio / ownerOf views, swept server-side at a named head
//     block. This is the ONLY valid source for current state: funding (the
//     collateral index fed by Aave's borrow index), socialized rebalances
//     (RebalanceTick / Rebalance; ticks also migrate silently via
//     TickMovement) and bad-debt write-offs at liquidation all mutate
//     positions with NO per-position event.
//   • indexed — the event-implied running debt: Σ of the position's own event
//     debt deltas. No on-chain slot holds it, and it is deliberately NOT the
//     position's true debt — its gap vs the settled debt IS the socialized
//     lane, rendered as an explicit reconciliation (spike-verified: wstETH
//     #285 implied 25,178 fxUSD vs settled 0).
//
// TWO COLLATERAL UNIT SYSTEMS, never mixed (chain-verified 2026-07-14, and
// for the seizure fields 2026-09-29): Operate.deltaColls / protocolFees,
// LiquidatePosition.colls and RebalanceTick/Rebalance colls are TOKEN units
// (wstETH 18 dp / WBTC 8 dp) — the manager scales a seizure down to the token
// and subtracts its share of the bonus before it emits; getPosition.rawColls
// and the snapshot oracle price are RATE-NORMALIZED 1e18 units (wstETH pool:
// stETH-equivalent via stEthPerToken; WBTC pool: the same quantity in 18 dp).
// Every summary names which system its value is in.
//
// Values replay the captured fx_* events. The `contract` is the per-pool
// AaveFundingPool (passed in as `coords.pool`) — each pool is its own
// contract and its own ERC721, like Compound's per-market Comet.

import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { priceOperand } from "@/lib/shared/price-operand";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { DIFFERENCE_NOTE, formatExact, formatExactDecimal } from "@/lib/utils/format";
import type { FxRebalanceCost } from "./rebalance-cost";
import { FX_POOLS, type FxPoolKey } from "./asset-catalog";
import { FX_EVENT_NOTES, FX_POSITION_NOTES, FX_REBALANCE_NOTES } from "./receipt-notes";

/** The position's AaveFundingPool, with its address (lib/fx/asset-catalog.ts). */
const fundingPool = (pool: FxPoolKey | undefined) =>
  pool
    ? { name: `AaveFundingPool (${FX_POOLS[pool].tokenSymbol} pool)`, address: FX_POOLS[pool].address }
    : { name: "AaveFundingPool" };

// Custody, not origin — the via line's leading segment only (the embedded
// receipt renderer drops it; provenance-receipts-grammar §3). Summaries state
// what a value means on chain, never which store delivered it.
const FX_VIA = "captured AaveFundingPool events (fx_*)";

/** An amount as a decimal string; a number where the page works it out. */
type FxAmount = string | number | null | undefined;

/** A figure's two reads. */
export interface FxReadPair {
  before: FxAmount;
  after: FxAmount;
}

const held = (amount: FxAmount, unit: string): string =>
  amount == null || amount === ""
    ? "—"
    : `${typeof amount === "number" ? formatExact(amount) : formatExactDecimal(amount)}${unit === "%" ? "%" : ` ${unit}`}`;

const pairRows = (reads: FxReadPair, unit: string): ProvInput[] => [
  { label: "after", value: held(reads.after, unit), kind: "chain", pclass: "state", note: "read at the block" },
  {
    label: "before",
    value: held(reads.before, unit),
    kind: "chain",
    pclass: "state",
    note: "read at the block before",
  },
];

export interface FxCoords {
  txHash?: string;
  blockNumber?: number;
  /** The pool's AaveFundingPool address — the contract every value cites. */
  pool?: string;
  /** Pool label, e.g. "wstETH pool". */
  poolLabel?: string;
  /** The position NFT id within its pool. */
  positionId?: string;
}

/** The pool the event's log came from; no contract where the coords name
 *  none. */
const poolContract = (coords?: FxCoords) =>
  coords?.pool
    ? { name: coords.poolLabel ? `AaveFundingPool (${coords.poolLabel})` : "AaveFundingPool", address: coords.pool }
    : undefined;

/** The pool a figure cites: the event's coords where they name it, else the
 *  catalogue's pool; never an empty address. */
export const fxPoolContract = (coords: FxCoords | undefined, pool: FxPoolKey | undefined) =>
  poolContract(coords) ?? fundingPool(pool);

const atBlock = (coords?: FxCoords): string => (coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "");

/** Log-anatomy via segment: `field: <raw>` when the transform delivered the
 *  log's raw integer, plain `field` until it does. */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Etherscan tx-logs link for an emitted event field — zero-RPC, link only. */
const txVerify = (coords?: FxCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** State-read proof: re-run the named pool view yourself (an archive node for
 *  a historical block). */
const stateVerify = (method: string, block?: number | null): ProvVerify => ({
  kind: "recompute",
  text:
    block != null
      ? `Re-run the pool.${method} eth_call at block ${block} against an archive node`
      : `Re-run the pool.${method} eth_call against any node`,
});

function eventInputs(coords: FxCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.positionId)
    inputs.push({ label: "position", value: `#${coords.positionId}`, kind: "chain", note: "the position NFT id" });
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

// ── per-event deltas (emitted) ───────────────────────────────────────────────

/** Signed collateral delta this operate moved — Operate.deltaColls, in TOKEN
 *  units (the collateral as transferred: wstETH 18 dp / WBTC 8 dp). */
export const collDeltaProv = (tokenSym: string, coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.heldMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The ${tokenSym} this operation moved — the signed collateral delta the Operate event itself carries, exactly as the pool emitted it${atBlock(coords)}, scaled by ${tokenSym}'s decimals. TOKEN units — the collateral as transferred, NOT the rate-normalized unit the settled amounts are in; the two systems never mix. Decoded from the log, never recomputed.`,
  contract: poolContract(coords),
  via: `${FX_VIA} · Operate log · ${fieldSeg("deltaColls", raw)}`,
  inputs: eventInputs(coords),
});

/** Signed fxUSD debt delta this operate moved — Operate.deltaDebts. */
export const debtDeltaProv = (coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.owedMoved,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The fxUSD debt this operation drew or repaid — the signed debt delta the Operate event itself carries, exactly as the pool emitted it${atBlock(coords)}, scaled by fxUSD's 18 decimals. An fxUSD token amount, not a USD figure (fxUSD is not $1-pinned). Event deltas are history only: socialized rebalances and write-offs mutate the position's true debt with no per-position event.`,
  contract: poolContract(coords),
  via: `${FX_VIA} · Operate log · ${fieldSeg("deltaDebts", raw)}`,
  inputs: eventInputs(coords),
});

/** Protocol fee this operate charged — Operate.protocolFees, in TOKEN units
 *  (the manager scales the pool's fee down to the token before it emits). */
export const protocolFeesProv = (tokenSym: string, coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.fee,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The protocol fee this operation charged — the Operate event's protocolFees field${atBlock(coords)}, in ${tokenSym} as transferred (the manager scales the pool's fee to the token before it emits). The manager of September 2025 onward emits zero here and charges its fee schedule instead.`,
  contract: poolContract(coords),
  via: `${FX_VIA} · Operate log · ${fieldSeg("protocolFees", raw)}`,
  inputs: eventInputs(coords),
});

/** Collateral sent to the liquidator — LiquidatePosition.colls, TOKEN units
 *  net of the protocol's share of the bonus. */
export const liqCollsProv = (tokenSym: string, coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.toKeeper,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Collateral sent to the liquidator — the LiquidatePosition event's colls field${atBlock(coords)}, in ${tokenSym} as transferred. The manager scales the seized amount down to the token and subtracts the protocol's share of the bounty before it emits and transfers it (PoolManager _afterRebalanceOrLiquidate).`,
  contract: poolContract(coords),
  via: `${FX_VIA} · LiquidatePosition log · ${fieldSeg("colls", raw)}`,
  inputs: eventInputs(coords),
});

/** Debt cleared by the liquidator — LiquidatePosition.fxUSDDebts or
 *  .stableDebts (both fxUSD-denominated legs of the same log). */
export const liqDebtRepaidProv = (which: "fxusd" | "stable", coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: which === "fxusd" ? FX_EVENT_NOTES.repaidFxusd : FX_EVENT_NOTES.repaidStable,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `${which === "fxusd" ? "fxUSD debt" : "Stable-side (USDC-leg) debt"} the liquidator cleared in this liquidation — the field the LiquidatePosition event itself carries, exactly as the pool emitted it${atBlock(coords)}, scaled by 18 decimals. A terminal bad-debt write-off beyond what the liquidator covered leaves NO event field — it shows up only in the settled reconciliation (the socialized lane).`,
  contract: poolContract(coords),
  via: `${FX_VIA} · LiquidatePosition log · ${fieldSeg(which === "fxusd" ? "fxUSDDebts" : "stableDebts", raw)}`,
  inputs: eventInputs(coords),
});

/** The liquidation's total debt delta = fxUSDDebts + stableDebts — two emitted
 *  fields of the SAME log, one addition. */
export const liqDebtTotalProv = (
  coords: FxCoords,
  legs: { fxusd: string | null | undefined; stable: string | null | undefined },
): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.repaid,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `Total debt this liquidation cleared — the LiquidatePosition log's own \`fxUSDDebts\` plus its own \`stableDebts\`: two emitted fields of the same log, one addition. Any bad-debt write-off beyond it emitted no field and lives in the settled reconciliation (the socialized lane).`,
  contract: poolContract(coords),
  via: "fxUSDDebts + stableDebts (same log)",
  formula: "fxUSD leg + stable leg",
  inputs: eventInputs(coords, [
    {
      label: "fxUSD leg",
      value: held(legs.fxusd, "fxUSD"),
      kind: "chain",
      pclass: "emitted",
      note: "the log's own fxUSDDebts",
    },
    {
      label: "stable leg",
      value: held(legs.stable ?? "0", "USDC"),
      kind: "chain",
      pclass: "emitted",
      note: "the log's own stableDebts",
    },
  ]),
});

// ── the same-tx PositionSnapshot (emitted) ───────────────────────────────────

/** The oracle USD price per NORMALIZED unit at this event's block — the
 *  same-tx PositionSnapshot's price field: a real chain read at a named
 *  block, never a pin. */
export const snapOraclePriceProv = (normalizedSym: string, coords: FxCoords, raw?: string | null): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.price,
  pclass: "oracle",
  verify: txVerify(coords),
  summary: `The oracle USD price per NORMALIZED unit (${normalizedSym}, 1e18) at this event's block — the price the pool's own oracle returned when this event executed, written into the same-transaction PositionSnapshot log${atBlock(coords)}. A real chain read at a named block, usable for USD at event time on NORMALIZED amounts only — never on an operate's token-unit deltas, and never a convenience pin.`,
  contract: poolContract(coords),
  via: `${FX_VIA} · PositionSnapshot log (same tx) · ${fieldSeg("price", raw)}`,
  inputs: eventInputs(coords),
});

// ── the settled lane (state: the pool's own views, swept server-side) ────────

/** Whose read the settled figures are: the sweep's, or a later event's. */
type SettledBasis = "event" | undefined;
const readFor = (basis: SettledBasis) =>
  basis === "event" ? "read at the position's newest event" : "read server-side in the settled sweep";

/** Settled collateral — getPosition.rawColls at the sweep's named block. */
export const settledCollateralProv = (
  pool: FxPoolKey | undefined,
  normalizedSym: string,
  atBlockNum?: number | null,
  basis?: SettledBasis,
): Provenance => ({
  kind: "chain",
  words: FX_POSITION_NOTES.collateral,
  pclass: "state",
  verify: stateVerify("getPosition", atBlockNum ?? null),
  summary: `Collateral the position holds${atBlockNum != null ? ` at block ${atBlockNum}` : ""} — the pool's own \`getPosition\` view (rawColls), ${readFor(basis)}. NORMALIZED units (${normalizedSym}, 1e18). This is the ONLY valid current figure: funding, socialized rebalances and tick migrations all mutate collateral with no per-position event, so no event replay can state it.`,
  contract: fundingPool(pool),
  via: "pool getPosition (eth_call) · rawColls",
});

/** Settled fxUSD debt — getPosition.rawDebts at the sweep's named block. */
export const settledDebtProv = (
  pool: FxPoolKey | undefined,
  atBlockNum?: number | null,
  basis?: SettledBasis,
): Provenance => ({
  kind: "chain",
  words: FX_POSITION_NOTES.debt,
  pclass: "state",
  verify: stateVerify("getPosition", atBlockNum ?? null),
  summary: `fxUSD debt the position owes${atBlockNum != null ? ` at block ${atBlockNum}` : ""} — the pool's own \`getPosition\` view (rawDebts), ${readFor(basis)}. This is the contract's own reckoning: socialized rebalances and bad-debt write-offs are all applied. The event-implied running debt beside it is history only — the gap between the two IS the socialized lane, shown explicitly. An fxUSD token amount, not a USD figure.`,
  contract: fundingPool(pool),
  via: "pool getPosition (eth_call) · rawDebts",
});

/** Settled debt ratio — the pool's own getPositionDebtRatio view. */
export const settledDebtRatioProv = (
  pool: FxPoolKey | undefined,
  atBlockNum: number | null | undefined,
  basis: SettledBasis | undefined,
  /** What the event basis divides; `anchor` in fxUSD. */
  of: { debts?: number | null; colls?: number | null; sym: string; anchor?: number | null },
): Provenance =>
  basis === "event"
    ? {
        kind: "derived",
        words: FX_POSITION_NOTES.ltv,
        summary: `The position's LTV${atBlockNum != null ? ` at block ${atBlockNum}` : ""}. The debt divided by the collateral's value at the oracle's ANCHOR price, both amounts from the pool's \`getPosition\` at the position's newest event and the price read at its block. The pool's own ratio is the same division.`,
        formula: "rawDebts ÷ (rawColls × anchor price)",
        inputs: (
          [
            ["rawDebts", of.debts, "fxUSD"],
            ["rawColls", of.colls, of.sym],
            ["anchor price", of.anchor, "fxUSD"],
          ] as const
        ).map(([label, v, unit]) => ({
          label,
          value: v != null ? `${formatExact(v)} ${unit}` : "—",
          kind: "chain",
          pclass: label === "anchor price" ? "oracle" : "state",
        })),
        contract: fundingPool(pool),
        via: "pool getPosition and the oracle's anchor price (eth_call)",
      }
    : {
        kind: "chain",
        words: FX_POSITION_NOTES.ltv,
        pclass: "state",
        verify: stateVerify("getPositionDebtRatio", atBlockNum ?? null),
        summary: `The position's LTV${atBlockNum != null ? ` at block ${atBlockNum}` : ""} — the pool's own \`getPositionDebtRatio\` view, read server-side in the settled sweep and scaled from 1e18 to 0–1. The contract's own risk figure — the same math its liquidation path runs — not a Rails recomputation. The pool oracle quotes three prices and this ratio is judged at the ANCHOR leg: chain-verified as debts × 1e36 ÷ (colls × anchor price), BigInt-exact on both pools (scripts/verify-fx-chain.mjs). The collateral's USD figure beside it uses the oracle's conservative min (liquidate) leg instead — a deliberately different price, named where it renders.`,
        contract: fundingPool(pool),
        via: "pool getPositionDebtRatio (eth_call)",
      };

// ── the ownership lane (pool ERC721 Transfer logs; fx_v2_transfer) ───────────

/** A transfer row's holder chip — the Transfer log's own from/to topic. */
export const transferPartyProv = (which: "from" | "to", coords: FxCoords): Provenance => ({
  kind: "chain",
  words: which === "from" ? FX_EVENT_NOTES.from : FX_EVENT_NOTES.to,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: `The position's ${which === "to" ? "receiving" : "sending"} holder — the \`${which}\` topic of the pool's own ERC721 Transfer log${atBlock(coords)} (the pool contract is itself the position NFT). \`from\` = 0x0 is the mint. Decoded from the log, never recomputed.`,
  contract: poolContract(coords),
  via: `pool ERC721 Transfer log · ${which}`,
  inputs: eventInputs(coords),
});

/** The two-fact external-actor verdict behind a pink marking. */
export const fxExternalActorProv = (facts: { owner: string; txFrom: string }, coords: FxCoords): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.sender,
  pclass: "indexed",
  verify: txVerify(coords),
  summary: `A third party executed this operation. The transaction sender (${facts.txFrom}) is not the owner in force at this block (${facts.owner}), AND that owner is an EOA (eth_getCode empty) — so a differing signer cannot be the owner acting through their own contract. f(x)'s Operate carries no caller param, so this owner-kind check stands in as the second marking fact; contract-owned positions (Safes, managers) are never marked on the signer alone.`,
  contract: poolContract(coords),
  via: "tx sender vs owner-at-block (transfer lane) · owner eth_getCode",
  inputs: eventInputs(coords, [
    { label: "tx sender", value: facts.txFrom, kind: "chain", note: "the signer" },
    { label: "owner at block", value: facts.owner, kind: "chain", note: "EOA (eth_getCode empty)" },
  ]),
});

// ── the socialized lane (derived: tick-lineage replay) ───────────────────────

/** The attribution itself — why this rebalance appears on THIS timeline. */
export const tickRebalanceHitProv = (tick: number | undefined, coords: FxCoords, poolWide = false): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.tookPart,
  pclass: "indexed",
  verify: txVerify(coords),
  summary: `This position's shares sat in tick ${tick ?? "?"} when the ${poolWide ? "pool-wide rebalance moved it" : "pool rebalanced it"}${atBlock(coords)} — attributed by replaying the position's PositionSnapshot tick anchors forward through every TickMovement in (block, transaction, log) order, then matching ${poolWide ? "a TickMovement of that tick earlier in the transaction of the pool-wide Rebalance log" : "the RebalanceTick log against the walked tick"}.`,
  contract: poolContract(coords),
  via: poolWide
    ? "PositionSnapshot anchors → TickMovement chain → same-tx Rebalance"
    : "PositionSnapshot anchors → TickMovement chain → RebalanceTick match",
  inputs: eventInputs(coords),
});

/** A tick-level rebalance amount — the WHOLE tick's clear, as emitted. */
export const tickRebAmountProv = (
  which: "colls" | "fxusd" | "stable",
  unit: string,
  coords: FxCoords,
  raw?: string | null,
  poolWide = false,
  liquidate = false,
  redeem = false,
): Provenance => ({
  kind: "chain",
  words: which === "colls" ? FX_EVENT_NOTES.wholeCollateral : FX_EVENT_NOTES.wholeDebt,
  pclass: "emitted",
  verify: txVerify(coords),
  summary: redeem
    ? `The ${unit} of this redemption across the pool — the Redeem event's ${which === "colls" ? "collateral field: the token paid to the redeemer, after the protocol's redeem fee" : "debts field: the fxUSD the redeemer paid in and the manager burned"}${atBlock(coords)}. Shared across every tick it took from; this position's change is the getPosition read beside it.`
    : `The ${unit} the whole ${poolWide ? "pool" : "tick"} gave up in this ${liquidate ? "liquidation run" : "rebalance"} — the ${liquidate ? "Liquidate" : poolWide ? "Rebalance" : "RebalanceTick"} event's ${which === "colls" ? "collateral field, in the token as transferred to the keeper, net of the protocol's share of the bounty" : which === "fxusd" ? "fxUSD debt field" : "stable-side debt field"}${atBlock(coords)}. Shared across every position ${poolWide ? "the sweep touched" : "in the tick"}; this position's change is the getPosition read beside it.`,
  contract: poolContract(coords),
  via: `captured ${redeem ? "Redeem" : liquidate ? "Liquidate" : poolWide ? "Rebalance" : "RebalanceTick"} log · ${fieldSeg(which === "colls" ? "colls" : which === "fxusd" ? "fxUSDDebts" : "stableDebts", raw)}`,
  inputs: eventInputs(coords),
});

// ── the indexed lane + reconciliations (replay arithmetic) ───────────────────

/** Event-implied running debt AFTER this event — Σ of the position's own event
 *  debt deltas up to and including this one. */
export const impliedDebtAfterProv = (coords: FxCoords): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.debtFromEvents,
  pclass: "indexed",
  summary: `Event-implied fxUSD debt after this event — the sum of every debt delta the position's own Operate and LiquidatePosition logs carry, in on-chain order up to this block${atBlock(coords)}. DELIBERATELY NOT the position's true debt: socialized rebalances and bad-debt write-offs mutate debt with no per-position event, so no on-chain slot holds this figure and event replay is history only. The gap vs the settled debt is the socialized lane, shown explicitly.`,
  contract: poolContract(coords),
  via: `${FX_VIA} · Σ ± debt deltas across Operate/LiquidatePosition logs`,
  inputs: eventInputs(coords),
});

/** The position on chain after this event: getPosition at the block. */
export const chainAfterProv = (side: "coll" | "debt", sym: string, coords: FxCoords): Provenance => ({
  kind: "chain",
  words: side === "coll" ? FX_EVENT_NOTES.heldAfter : FX_EVENT_NOTES.owedAfter,
  pclass: "state",
  verify: stateVerify("getPosition", coords.blockNumber),
  summary: `${side === "coll" ? `Collateral (${sym}, rate-normalized)` : "fxUSD debt"} the position held AFTER this event${atBlock(coords)} — the pool's getPosition(${coords.positionId ?? "id"}) read at the block, ${side === "coll" ? "rawColls" : "rawDebts"}. Funding, rebalances and any bad-debt share up to the block are in it.`,
  contract: poolContract(coords),
  via: `archive eth_call · getPosition · ${side === "coll" ? "rawColls" : "rawDebts"} ÷ 10^18 (stored in fx_position_boundary)`,
  inputs: eventInputs(coords),
});

/** The position just before this event: the read at block − 1 on a
 *  liquidation; on an operate the debt after less the event's own delta,
 *  `worked`. */
export const chainBeforeProv = (
  side: "coll" | "debt",
  sym: string,
  coords: FxCoords,
  worked: { after: string | null | undefined; change: string | null | undefined } | null,
): Provenance => ({
  kind: worked ? "chain-derived" : "chain",
  words: side === "coll" ? FX_EVENT_NOTES.heldJustBefore : FX_EVENT_NOTES.owedJustBefore,
  pclass: "state",
  summary: !worked
    ? `${side === "coll" ? `Collateral (${sym}, rate-normalized)` : "fxUSD debt"} the position held just BEFORE this event — getPosition read at the block before${coords.blockNumber != null ? ` (${coords.blockNumber - 1})` : ""}.`
    : "fxUSD debt the position held just BEFORE this event — the getPosition debt after it less the event's own debt delta. The pool's stored reads at both blocks match this to within share rounding.",
  contract: poolContract(coords),
  via: worked ? "getPosition rawDebts after − Operate deltaDebts" : "archive eth_call · getPosition at block − 1",
  ...(worked ? { formula: "after − change" } : {}),
  inputs: eventInputs(
    coords,
    worked
      ? [
          {
            label: "after",
            value: held(worked.after, "fxUSD"),
            kind: "chain",
            pclass: "state",
            note: "getPosition at the event block",
          },
          {
            label: "change",
            value: held(worked.change, "fxUSD"),
            kind: "chain",
            pclass: "emitted",
            note: "Operate's deltaDebts",
          },
        ]
      : [],
  ),
});

/** A liquidation's change to the position: getPosition after less before. */
export const chainChangeProv = (
  side: "coll" | "debt",
  sym: string,
  coords: FxCoords,
  reads: FxReadPair,
): Provenance => ({
  kind: "chain-derived",
  words: side === "coll" ? FX_EVENT_NOTES.heldMoved : FX_EVENT_NOTES.owedMoved,
  pclass: "state",
  summary: `${side === "coll" ? `Collateral (${sym}, rate-normalized)` : "fxUSD debt"} this liquidation moved — getPosition at the block less getPosition at the block before. It can differ from the log's own figures where the pool wrote off a share of bad debt in the same block.`,
  contract: poolContract(coords),
  via: "getPosition at the block − getPosition at block − 1",
  formula: "after − before",
  inputs: eventInputs(coords, pairRows(reads, side === "coll" ? sym : "fxUSD")),
});

/** What the pool moved on the debt between the event before and this one:
 *  `last` the debt after that event, `before` the debt just before this one. */
export const debtMovedProv = (
  cause: string,
  last: string,
  before: string,
  lastBlock: number | null,
  coords: FxCoords,
): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.debtByPool,
  pclass: "state",
  summary: `fxUSD the pool moved on the position's debt between its previous event${lastBlock != null ? ` (block ${lastBlock.toLocaleString("en-US")})` : ""} and this one. ${cause}`,
  formula: "debt just before this event − debt at the previous event",
  contract: poolContract(coords),
  inputs: [
    {
      label: "debt just before this event",
      value: `${formatExactDecimal(before)} fxUSD`,
      kind: "chain",
      pclass: "state",
    },
    { label: "debt at the previous event", value: `${formatExactDecimal(last)} fxUSD`, kind: "chain", pclass: "state" },
  ],
});

/** The same line where the event before was not read. */
export const debtMovedUnreadProv = (lastBlock: number | null): Provenance => ({
  kind: "derived",
  words: FX_EVENT_NOTES.unread,
  summary: `What moved the debt since the event before. Not stated: the position was not read at the event before this one${lastBlock != null ? ` (block ${lastBlock.toLocaleString("en-US")})` : ""}, or just before this one.`,
});

// ── funding now ──────────────────────────────────────────────────────────────

/** The yearly funding rate, as the page's terms read has it. */
export const fxFundingRateProv = (pool: FxPoolKey, block: number): Provenance => ({
  kind: "chain",
  words: FX_POSITION_NOTES.fundingRate,
  pclass: "state",
  summary:
    "The pool's funding rate now, a share of the collateral a year. The pool takes it from every position's collateral through its collateral index, with no event.",
  contract: fundingPool(pool),
  via: `configuration.getLongPoolFundingRatio(pool) ÷ 1e18 at block ${block}`,
  source: { block },
  verify: { kind: "recompute", text: "Call getLongPoolFundingRatio(pool) on the pool's configuration contract" },
});

/** A year of it on this position. */
export const fxFundingYearProv = (
  pool: FxPoolKey,
  block: number,
  now: { colls: number; rate: number; sym: string },
): Provenance => ({
  kind: "chain-derived",
  words: FX_POSITION_NOTES.fundingYear,
  pclass: "state",
  summary: "Funding over a year. What the rate now would take from the collateral the position holds now.",
  contract: fundingPool(pool),
  via: `the position's collateral × getLongPoolFundingRatio(pool) at block ${block}`,
  formula: "collateral × yearly funding rate",
  inputs: [
    { label: "collateral", value: `${formatExact(now.colls)} ${now.sym}`, kind: "chain", pclass: "state" },
    { label: "yearly funding rate", value: `${formatExact(now.rate * 100)}%`, kind: "chain", pclass: "state" },
  ],
});

// ── what rebalances cost (lib/fx/rebalance-cost.ts) ──────────────────────────

/** The figures' receipts, over every rebalance of the position. A difference
 *  is written larger side first, as the page states its size. */
export const fxRebalanceCostProv = (pool: FxPoolKey, cost: FxRebalanceCost) => {
  const { taken, cleared, bounty, times } = cost;
  const of = (
    words: ReceiptNote,
    summary: string,
    via: string,
    formula: string,
    sums: ProvInput[] = [],
  ): Provenance => ({
    kind: "chain-derived",
    words,
    pclass: "state",
    summary,
    contract: fundingPool(pool),
    via,
    formula,
    inputs: [...sums, ...sumRowsOf(times, { of: "rebalances" })],
    verify: { kind: "recompute", text: "Read the pool and its oracle at each rebalance's block and the block before" },
  });
  const position = "getPosition at the block before each rebalance and at its block";
  const price = "the oracle's min price at the block before";
  const total = (label: string, n: number): ProvInput => ({
    label,
    value: `${formatExact(n)} fxUSD`,
    kind: "chain-derived",
    pclass: "state",
    step: true,
  });
  const TAKEN = "Σ (collateral taken × min price)";
  const CLEARED = "Σ debt cleared";
  const BOUNTY = "Σ (debt cleared × bounty)";
  return {
    taken: of(
      FX_REBALANCE_NOTES.taken,
      "Collateral taken. What rebalances took from the position, each valued at the oracle's min price at the block before it.",
      `${position} × ${price}`,
      TAKEN,
    ),
    cleared: of(
      FX_REBALANCE_NOTES.cleared,
      "Debt cleared. The fxUSD of debt rebalances repaid for the position.",
      position,
      CLEARED,
    ),
    over: of(
      FX_REBALANCE_NOTES.over,
      "Collateral against debt. The value rebalances took and the debt they cleared, one less the other.",
      `${position} × ${price}`,
      taken >= cleared ? `${TAKEN} − ${CLEARED}` : `${CLEARED} − ${TAKEN}`,
      [total("value taken", taken), total("debt cleared", cleared)],
    ),
    bounty: of(
      FX_REBALANCE_NOTES.bounty,
      "The pool's bounty. The share of the repaid debt the pool pays a keeper in collateral, at the block before each rebalance.",
      `${position} × getRebalanceRatios' bonus at the block before ÷ 1e9`,
      BOUNTY,
    ),
    rest: of(
      FX_REBALANCE_NOTES.rest,
      "The rest. The value taken over the debt cleared, less the bounty.",
      `${position} × ${price}, less the bounty`,
      taken - cleared >= bounty ? `${TAKEN} − ${CLEARED} − ${BOUNTY}` : `${CLEARED} + ${BOUNTY} − ${TAKEN}`,
      [total("value taken", taken), total("debt cleared", cleared), total("bounty", bounty)],
    ),
  };
};

// ── per-row reads (getPosition at block − 1 and at the block) ────────────────

const rowReadVerify = (block?: number): ProvVerify => ({
  kind: "recompute",
  text:
    block != null
      ? `Re-run the pool.getPosition / getPositionDebtRatio eth_calls at blocks ${block - 1} and ${block} against an archive node`
      : "Re-run the pool.getPosition eth_call at the block and the block before",
});

/** A row's figures before and after it, in words. */
const ROW_NOTES = {
  before: {
    coll: FX_EVENT_NOTES.heldJustBefore,
    debt: FX_EVENT_NOTES.owedJustBefore,
    ratio: FX_EVENT_NOTES.ltvBefore,
  },
  after: { coll: FX_EVENT_NOTES.heldAfter, debt: FX_EVENT_NOTES.owedAfter, ratio: FX_EVENT_NOTES.ltvAfter },
};

/** The position before or after a row: getPosition / getPositionDebtRatio at
 *  block − 1 or at the block, read when the row is opened. */
export const rowStateProv = (
  side: "coll" | "debt" | "ratio",
  when: "before" | "after",
  sym: string,
  coords: FxCoords,
): Provenance => {
  const block = coords.blockNumber != null ? (when === "before" ? coords.blockNumber - 1 : coords.blockNumber) : null;
  const what = side === "coll" ? `Collateral (${sym})` : side === "debt" ? "fxUSD debt" : "LTV (anchor oracle price)";
  return {
    kind: "chain",
    words: ROW_NOTES[when][side],
    pclass: "state",
    verify: rowReadVerify(coords.blockNumber),
    summary: `${what} ${when === "before" ? "just before" : "after"} this row — the pool's ${side === "ratio" ? "getPositionDebtRatio" : `getPosition ${side === "coll" ? "rawColls" : "rawDebts"}`} for position #${coords.positionId ?? "?"}${block != null ? ` at block ${block}` : ""}.`,
    contract: poolContract(coords),
    via: `archive eth_call · ${side === "ratio" ? "getPositionDebtRatio" : "getPosition"} at block${when === "before" ? " − 1" : ""}`,
    inputs: eventInputs(coords),
  };
};

/** A change across a row: the read at the block less the read at block − 1. */
export const rowChangeProv = (
  side: "coll" | "debt" | "ratio",
  sym: string,
  coords: FxCoords,
  reads: FxReadPair,
): Provenance => ({
  kind: "chain-derived",
  words:
    side === "coll" ? FX_EVENT_NOTES.heldMoved : side === "debt" ? FX_EVENT_NOTES.owedMoved : FX_EVENT_NOTES.change,
  pclass: "state",
  verify: rowReadVerify(coords.blockNumber),
  summary: `${side === "coll" ? `Collateral (${sym})` : side === "debt" ? "fxUSD debt" : "LTV"} this row moved — getPosition${side === "ratio" ? "DebtRatio" : ""} at the block less the same read at the block before. Everything else in the block that touched the position is in it.`,
  contract: poolContract(coords),
  via: "read at the block − read at block − 1",
  formula: "after − before",
  inputs: eventInputs(coords, pairRows(reads, side === "coll" ? sym : side === "debt" ? "fxUSD" : "%")),
});

/** wstETH → stETH at a block: wstETH.stEthPerToken. */
export const wstethRateProv = (coords: FxCoords): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.unitRate,
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text: `Re-run wstETH.stEthPerToken()${coords.blockNumber != null ? ` at block ${coords.blockNumber}` : ""}`,
  },
  summary: `stETH per wstETH at this block — wstETH's stEthPerToken()${atBlock(coords)}, the rate the pool converts wstETH by (its registered rate provider).`,
  contract: { name: "wstETH", address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0" },
  via: "archive eth_call · wstETH.stEthPerToken",
  inputs: eventInputs(coords),
});

/** A token amount restated in the pool's stETH-equivalent unit. */
export const stethEquivalentProv = (
  what: string,
  coords: FxCoords,
  of: { wsteth: FxAmount; rate: number },
): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.inPoolUnit,
  pclass: "state",
  summary: `${what} in stETH — the wstETH amount times stEthPerToken at this block, the conversion the pool applies to every wstETH amount. ${DIFFERENCE_NOTE}`,
  contract: { name: "wstETH", address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0" },
  via: "wstETH amount × stEthPerToken",
  formula: "wstETH × rate",
  inputs: eventInputs(coords, [
    { label: "wstETH", value: held(of.wsteth, "wstETH"), kind: "chain", pclass: "emitted" },
    {
      label: "rate",
      kind: "chain",
      pclass: "oracle",
      ...priceOperand(of.rate, null, { unit: "stETH per wstETH" }),
    },
  ]),
});

/** What the protocol kept of a seizure: the position's collateral change less
 *  what reached the keeper. */
export const protocolShareProv = (
  sym: string,
  coords: FxCoords,
  exact: boolean,
  of: FxReadPair & { sent: FxAmount },
): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.protocolShare,
  pclass: "state",
  summary: `The protocol's share of the bounty — the collateral the position lost (getPosition at block − 1 less at the block) minus what reached the keeper, both in ${sym}. The manager keeps getLiquidationExpenseRatio of the bounty.${exact ? "" : ` ${DIFFERENCE_NOTE}`}`,
  contract: poolContract(coords),
  via: "collateral lost − collateral sent to the keeper",
  formula: "(before − after) − sent",
  inputs: eventInputs(coords, [
    ...pairRows(of, sym),
    { label: "sent", value: held(of.sent, sym), kind: "chain", pclass: "emitted", note: "what reached the keeper" },
  ]),
});

/** fxUSD debt a liquidation left unpaid, spread over every other position. */
export const unpaidDebtProv = (coords: FxCoords, of: { before: FxAmount; repaid: FxAmount }): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.unpaid,
  pclass: "state",
  summary: `Debt the collateral did not cover — the position's debt just before (getPosition at block − 1) less the debt the liquidator repaid. The pool removed it from the position and raised its debt index, so every remaining position owes a share of it.`,
  contract: poolContract(coords),
  via: "debt before − fxUSD repaid − stable repaid",
  formula: "before − repaid",
  inputs: eventInputs(coords, [
    { label: "before", value: held(of.before, "fxUSD"), kind: "chain", pclass: "state" },
    {
      label: "repaid",
      value: held(of.repaid, "fxUSD"),
      kind: "chain",
      pclass: "emitted",
      note: "fxUSDDebts + stableDebts",
    },
  ]),
});

/** The fee schedule the manager applied to this transaction's caller. */
export const feeScheduleProv = (caller: string, coords: FxCoords): Provenance => ({
  kind: "chain",
  words: FX_EVENT_NOTES.fees,
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Re-run PoolConfiguration.getPoolFeeRatio(pool, ${caller})${coords.blockNumber != null ? ` at block ${coords.blockNumber - 1}` : ""}`,
  },
  summary: `Fees the pool charged this caller — PoolConfiguration.getPoolFeeRatio(pool, ${caller}) at the block before, the caller being the account that called the PoolManager (the transaction's sender when it called the manager, else read from the transaction's call trace), and the fee the ratio times the amount on each leg. getPoolFeeRatio falls back to the pool's default schedule when the caller has none set; getPoolFeeRatio(pool, 0x0) at the same block is that default. ${DIFFERENCE_NOTE}`,
  contract: poolContract(coords),
  via: "archive eth_call · PoolConfiguration.getPoolFeeRatio",
  inputs: eventInputs(coords),
});

/** How the fee sits in the debt: a borrow's fee is taken from the fxUSD minted,
 *  a repayment's is burned on top. */
export const debtEquationProv = (leg: "borrow" | "repay", coords: FxCoords): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.feeInDebt,
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Read PoolManager ${leg === "borrow" ? "_handleBorrow" : "_handleRepay"} in f(x)'s contracts, and re-run the caller's getPoolFeeRatio${coords.blockNumber != null ? ` at block ${coords.blockNumber - 1}` : ""}`,
  },
  summary:
    leg === "borrow"
      ? "The debt rises by the whole amount borrowed (BasePool.operate); PoolManager._handleBorrow mints that amount and sends the fee, the borrow ratio times the amount, to the open revenue pool, and the rest to the caller."
      : "The debt falls by the amount repaid (BasePool.operate); PoolManager._handleRepay burns the amount plus the fee, the repay ratio times the amount, from the caller and mints the fee to the close revenue pool.",
  contract: poolContract(coords),
  via: leg === "borrow" ? "borrow − fee = fxUSD minted to the caller" : "repaid + fee = fxUSD burned from the caller",
  inputs: eventInputs(coords),
});

/** Funding the pool booked into the collateral index at the start of a
 *  transaction: the row's collateral before it and what the transaction moved, less the after. */
export const inTxFundingProv = (
  sym: string,
  coords: FxCoords,
  /** `moved`: the row's collateral move in `sym`, signed. */
  of: FxReadPair & { moved: number },
): Provenance => ({
  kind: "chain-derived",
  words: FX_EVENT_NOTES.fundingInside,
  pclass: "state",
  verify: rowReadVerify(coords.blockNumber),
  summary: `Collateral (${sym}) the pool took as funding at the start of this transaction — getPosition at the block before, plus what the transaction deposited or less what it withdrew, less the same read at the block (converted to ${sym} at the block's rate). getPosition at the block before uses the collateral index as it was last written; the first call into the pool in a later block (AaveFundingPool._updateCollAndDebtIndex) writes the funding accrued since, and it lands in this row. ${DIFFERENCE_NOTE}`,
  contract: poolContract(coords),
  via: "read at block − 1 + the row's collateral moved − read at block",
  formula: "before + moved − after",
  inputs: eventInputs(coords, [
    ...pairRows(of, sym),
    {
      label: "moved",
      value: `${formatExact(of.moved)} ${sym}`,
      kind: "chain-derived",
      pclass: "emitted",
      note: "what the transaction deposited (+) or withdrew (−)",
    },
  ]),
});

// ── the card's thresholds, trigger price and rebalance split ─────────────────

/** A pool line: rebalance or liquidation debt ratio, with its bonus. */
export const poolLineProv = (
  pool: FxPoolKey | undefined,
  which: "rebalance" | "liquidate",
  block?: number | null,
  readBy?: ServerRead | null,
): Provenance =>
  stampServerRead(
    {
      kind: "chain",
      words: which === "rebalance" ? FX_POSITION_NOTES.rebalanceLine : FX_POSITION_NOTES.liquidationLine,
      pclass: "state",
      verify: stateVerify(which === "rebalance" ? "getRebalanceRatios" : "getLiquidateRatios", block ?? null),
      summary: `The pool's ${which === "rebalance" ? "rebalance" : "liquidation"} line — the LTV from which a keeper may ${which === "rebalance" ? "rebalance a tick" : "liquidate"}, and its bounty: the pool's ${which === "rebalance" ? "getRebalanceRatios" : "getLiquidateRatios"}${block != null ? ` at block ${block}` : ""}.`,
      contract: fundingPool(pool),
      via: `pool ${which === "rebalance" ? "getRebalanceRatios" : "getLiquidateRatios"} (eth_call)`,
    },
    readBy,
  );

/** One oracle leg read at the settled block (pool.priceOracle().getPrice()). */
export const oracleLegAtProv = (
  pool: FxPoolKey | undefined,
  leg: "anchor" | "min",
  sym: string,
  block: number,
): Provenance => ({
  kind: "chain",
  words: leg === "anchor" ? FX_POSITION_NOTES.anchorPrice : FX_POSITION_NOTES.minPrice,
  pclass: "oracle",
  verify: { kind: "recompute", text: `Re-run pool.priceOracle().getPrice() at block ${block}` },
  summary:
    leg === "anchor"
      ? `The oracle's anchor price, USD per ${sym}, at block ${block} — the same block as the collateral and debt. getPositionDebtRatio divides by it, so the LTV and this dollar figure agree: debt ÷ (collateral × anchor) = the ratio.`
      : `The oracle's min price, USD per ${sym}, at block ${block} — the same block as the collateral and debt. The pool checks borrowing and withdrawing (the 85.5% ceiling), rebalancing (from 88%) and liquidation (from 95%) against it: BasePool.operate uses getExchangePrice, rebalance getPrice's min leg, liquidate getLiquidatePrice, all the min leg.`,
  contract: fundingPool(pool),
  via: "pool.priceOracle() · getPrice() (archive eth_call at the settled block)",
});

/** A position's balances, for a receipt's rows. */
export interface FxHeld {
  debts: number;
  colls: number;
  sym: string;
}

const heldRows = ({ debts, colls, sym }: FxHeld): ProvInput[] => [
  { label: "debts", value: `${formatExact(debts)} fxUSD`, kind: "chain", pclass: "state" },
  { label: "colls", value: `${formatExact(colls)} ${sym}`, kind: "chain", pclass: "state" },
];
const lineRow = (line: number): ProvInput => ({
  label: "line",
  value: `${formatExact(line * 100)}%`,
  kind: "chain",
  pclass: "state",
});
const legRow = (label: "min" | "anchor", price: number): ProvInput => ({
  label,
  kind: "chain",
  pclass: "oracle",
  ...priceOperand(price, null, { before: "$", note: `the oracle's ${label} price` }),
});

/** The debt ratio at the min price: debts ÷ (colls × min). */
export const minRatioProv = (pool: FxPoolKey | undefined, block: number, of: FxHeld & { min: number }): Provenance => ({
  kind: "chain-derived",
  words: FX_POSITION_NOTES.ltvAtMin,
  pclass: "oracle",
  summary: `The LTV judged at the oracle's min price — the settled debt divided by the settled collateral times the min price, all at block ${block}. The pool's lines (85.5% for borrowing, 88% rebalance, 95% liquidation) compare against this figure.`,
  contract: fundingPool(pool),
  via: "debts ÷ (colls × min price)",
  formula: "debts ÷ (colls × min)",
  inputs: [...heldRows(of), legRow("min", of.min)],
});

/** The min price at which the position reaches a line; with `from`, the min
 *  price now, the fall to it. */
export const minTriggerPriceProv = (
  pool: FxPoolKey | undefined,
  line: string,
  of: FxHeld & { line: number; from?: number },
  /** What it says of an event; the position's now where none are given. */
  words?: ReceiptNote,
): Provenance => ({
  kind: "chain-derived",
  words: words ?? (of.from != null ? FX_POSITION_NOTES.fallToLine : FX_POSITION_NOTES.lineAtMin),
  pclass: "oracle",
  summary: `The min price at which this position reaches ${line} — the debt divided by (the collateral times ${line}), in USD per ${of.sym}, and the fall from today's min price. It holds collateral and debt where they are now; funding keeps taking collateral, which raises this price slowly.`,
  contract: fundingPool(pool),
  via: "debts ÷ (colls × line)",
  formula: of.from != null ? "1 − debts ÷ (colls × line) ÷ min" : "debts ÷ (colls × line)",
  inputs: [...heldRows(of), lineRow(of.line), ...(of.from != null ? [legRow("min", of.from)] : [])],
});

/** The anchor price at which the position's debt ratio reaches a line, with
 *  collateral and debt held where they are. */
export const triggerPriceProv = (
  pool: FxPoolKey | undefined,
  line: string,
  of: { anchor: number; ratio: number; line: number; sym: string },
): Provenance => ({
  kind: "chain-derived",
  words: FX_POSITION_NOTES.lineAtAnchor,
  pclass: "oracle",
  summary: `Price at which this position reaches ${line} — the anchor price times the LTV divided by ${line}, in USD per ${of.sym}. It holds collateral and debt where they are now; funding keeps taking collateral, which raises the ratio slowly.`,
  contract: fundingPool(pool),
  via: "anchor price × LTV ÷ line",
  formula: "anchor × ratio ÷ line",
  inputs: [
    legRow("anchor", of.anchor),
    { label: "ratio", value: `${formatExact(of.ratio * 100)}%`, kind: "chain", pclass: "state", note: "the LTV" },
    lineRow(of.line),
  ],
});
