// LlamaLend (Curve, Ethereum) provenance vocabulary — the timeline lanes.
// ----------------------------------------------------------------------------
// Each Controller is an isolated market, and every action event carries the
// event's own emitted deltas PLUS a same-tx UserState after-image of the
// emitted ABSOLUTES (collateral, debt, n1, n2). Two lanes, and the grading is
// the point:
//
//   • deltas (collateral_increase / loan_increase and their decrease twins) —
//     `emitted`: fields in the log itself, decoded and never recomputed.
//   • the after-image — `state`, NOT emitted-graded despite riding in a log:
//     UserState emits the position's absolute after-state, so the replay is
//     last-write-wins over emitted absolutes (a LAG, never a running sum) —
//     re-running `user_state(user)` at the block reproduces it.
//
// ⚠️ What NO event carries: the converted/soft-liquidation amount
// (`user_state.stablecoin`). The UserState event stops at (collateral, debt,
// n1, n2, discount) — which is exactly why the prototype SYNTHESISED soft-liq
// and why this explorer reads it from state instead (live-provenance.ts).
//
// The `contract` on every lane is the position's own Controller — the
// isolated-market key.

import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { LlamalendContext } from "@/lib/shared/types/event-shape";
import { formatExact, formatExactDecimal, formatNumber } from "@/lib/utils/format";
import { convertedAgainstDebt, type LlamalendOwnBalance } from "./event-figures";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { LLAMALEND_BLOCK_NOTES, LLAMALEND_EVENT_NOTES, LLAMALEND_POSITION_NOTES } from "./receipt-notes";

// Custody, not origin — the via line's leading segment only.
const LLAMALEND_VIA = "captured Controller events (llamalend_*)";

export interface LlamalendCoords {
  txHash?: string;
  blockNumber?: number;
  /** The isolated market's key. */
  controller?: string;
  user?: string;
  /** The read at the event's block states the whole block: it holds more than
   *  one of the position's events. */
  sharedBlock?: boolean;
}

const atBlock = (coords?: LlamalendCoords): string =>
  coords?.blockNumber != null ? ` at block ${coords.blockNumber}` : "";

const controllerOf = (coords?: LlamalendCoords) => ({
  name: "LlamaLend Controller",
  address: coords?.controller ?? "",
});

/** Log-anatomy via segment: `field: <raw>` when the transform delivered the
 *  log's raw integer, plain `field` until it does. */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Etherscan tx-logs link for an emitted event field — zero-RPC, link only. */
const txVerify = (coords?: LlamalendCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

function eventInputs(coords: LlamalendCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  if (coords?.user) inputs.push({ label: "user", value: coords.user, kind: "chain", note: "position owner" });
  if (coords?.controller)
    inputs.push({
      label: "controller",
      value: coords.controller,
      kind: "chain",
      note: "the isolated market's key",
    });
  if (coords?.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords?.txHash) inputs.push({ label: "tx", value: coords.txHash, kind: "chain", note: "captured log" });
  return inputs;
}

/** The emitting log behind each event type's deltas. */
const EVENT_ORIGIN: Record<string, string> = {
  borrow: "Borrow",
  add_collateral: "Borrow (loan_increase = 0)",
  repay: "Repay",
  remove_collateral: "RemoveCollateral",
  liquidation: "Liquidate",
};

// ── the emitted-delta lanes ──────────────────────────────────────────────────

/** Collateral this event moved — the log's own collateral field. */
export const collateralDeltaProv = (
  sym: string,
  eventType: string,
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LLAMALEND_EVENT_NOTES.heldMoved,
  summary: `The ${sym} collateral this event moved — the ${EVENT_ORIGIN[eventType] ?? "action"} log's own collateral field, exactly as the Controller emitted it${atBlock(coords)}, scaled by the token's own decimals() answer (never a defaulted 18 — this roster carries 8- and 6-decimal collaterals). Decoded from the log, never recomputed.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · ${EVENT_ORIGIN[eventType] ?? "action"} log · ${fieldSeg("collateral amount", raw)}`,
  inputs: eventInputs(coords),
});

/** Debt this event moved — the log's own loan field, in the BORROWED token. */
export const debtDeltaProv = (
  sym: string,
  eventType: string,
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LLAMALEND_EVENT_NOTES.owedMoved,
  summary: `The ${sym} debt this event moved — the ${EVENT_ORIGIN[eventType] ?? "action"} log's own loan field, exactly as the Controller emitted it${atBlock(coords)}, in the market's BORROWED token. Decoded from the log, never recomputed.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · ${EVENT_ORIGIN[eventType] ?? "action"} log · ${fieldSeg("loan amount", raw)}`,
  inputs: eventInputs(coords),
});

// ── the after-image lanes ────────────────────────────────────────────────────

/** Collateral / debt AFTER this event — the same-tx UserState ABSOLUTE, which
 *  the state read reproduces. Graded `state`, not emitted. */
export const afterImageProv = (
  sym: string,
  which: "collateral" | "debt",
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "state",
  // A shared block's read is the last of its events', and may be another's.
  verify: coords.sharedBlock
    ? txVerify(coords)
    : {
        kind: "recompute",
        text:
          coords.blockNumber != null
            ? `Re-run the Controller's user_state eth_call at block ${coords.blockNumber} against an archive node — the UserState event emits the position's absolute after-state, so the read reproduces this figure exactly. The replay is a LAG over these absolutes, never a running sum: there is nothing to drift.`
            : "Re-run the Controller's user_state eth_call — the UserState event emits the position's absolute after-state, so the read reproduces this figure exactly.",
      },
  words: which === "collateral" ? LLAMALEND_EVENT_NOTES.collateralAfter : LLAMALEND_EVENT_NOTES.debtAfter,
  summary: `${sym} ${which} this position held AFTER this event — the same-tx UserState after-image, the Controller's own emitted ABSOLUTE${atBlock(coords)}. The position replay is last-write-wins over these absolutes (a lag). ⚠️ What this event does NOT carry: the converted/soft-liquidation amount — that is a state-only figure (user_state.stablecoin), read live on the position page.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · UserState after-image · ${fieldSeg(which, raw)}${coords.sharedBlock ? "" : " (= the user_state read at this block)"}`,
  inputs: eventInputs(coords),
});

/** The collateral or debt just before an event that shares its block with
 *  another of the position's: what its log states after it, less what it moved. */
export const beforeOwnProv = (
  sym: string,
  which: "collateral" | "debt",
  coords: LlamalendCoords,
  own: LlamalendOwnBalance,
  /** What the event moved, signed. */
  moved: string,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words: which === "collateral" ? LLAMALEND_EVENT_NOTES.collateralAhead : LLAMALEND_EVENT_NOTES.debtAhead,
  summary: `${sym} ${which} just before this event${atBlock(coords)}. The balance its UserState log states after it, less what it moved.`,
  formula: "after − this event's change",
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · UserState after-image − the event's amount`,
  inputs: eventInputs(coords, [
    { label: "after", value: `${formatExactDecimal(own.after)} ${sym}`, kind: "chain", pclass: "state" },
    {
      label: "this event's change",
      value: `${moved} ${sym}`,
      kind: "chain",
      pclass: "emitted",
    },
  ]),
});

/** The band tick pair (n1, n2) after this event — SIGNED, from the UserState
 *  after-image. */
export const tickPairProv = (coords: LlamalendCoords, n1?: string, n2?: string): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: coords.sharedBlock
    ? txVerify(coords)
    : {
        kind: "recompute",
        text: "Re-run the AMM's read_user_tick_numbers eth_call at this block — the emitted pair equals the stored one. n1/n2 are SIGNED int256 (negative bands are valid and occur live).",
      },
  words: LLAMALEND_EVENT_NOTES.bands,
  summary: `The band ticks (n1, n2) this position occupied after this event — the UserState after-image's own SIGNED pair${atBlock(coords)}. The ticks place the position's collateral across the AMM's price grid: p_oracle_up(n1) is the soft-liquidation onset, p_oracle_down(n2) full conversion. ⚠️ On a CLOSED position the stored ticks go STALE (user_state reads [0,0,0,N]) — they are rendered only alongside a live loan.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · UserState after-image · n1: ${n1 ?? "—"}, n2: ${n2 ?? "—"}`,
  inputs: eventInputs(coords),
});

// ── hard-liquidation lanes ───────────────────────────────────────────────────

const LIQUIDATION_NOTES = {
  borrower: { debt: LLAMALEND_EVENT_NOTES.cleared, collateral: LLAMALEND_EVENT_NOTES.seized },
  self: { debt: LLAMALEND_EVENT_NOTES.selfCleared, collateral: LLAMALEND_EVENT_NOTES.selfTaken },
  liquidator: { debt: LLAMALEND_EVENT_NOTES.liquidatorCleared, collateral: LLAMALEND_EVENT_NOTES.liquidatorTook },
};

/** A Liquidate row, by LEG: the borrower's side (debt written off / balances
 *  taken), the LIQUIDATOR's side (the subject's own act on someone else's
 *  position), or a SELF-liquidation (the user's own close). */
export const liquidationProv = (
  what: "debt" | "collateral",
  sym: string,
  role: "borrower" | "liquidator" | "self",
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LIQUIDATION_NOTES[role][what],
  summary:
    role === "self"
      ? `${sym} ${what === "debt" ? "debt cleared" : "collateral withdrawn"} in a SELF-liquidation — the Liquidate log's own field${atBlock(coords)}. The log's indexed liquidator equals the borrower: the owner cleared the debt themselves, in full or in part, and the collateral taken out went to them. ⚠️ The Controller also emits a paired Repay with identical amounts inside _liquidate — the index claims that pair by leg, so this row is the ONE record of the event.`
      : role === "liquidator"
        ? `${sym} ${what === "debt" ? "of a borrower's debt cleared, by this subject" : "this subject received"} acting as the LIQUIDATOR of someone else's position — the Liquidate log's own field${atBlock(coords)}. The log's indexed [1] is this subject; [2] names the borrower whose position moved. This row narrates the act, not this subject's own position in the market.`
        : `${sym} ${what === "debt" ? "debt written off" : "collateral taken"} in a hard liquidation — the Liquidate log's own field${atBlock(coords)}. ⚠️ The log's indexed [1] is the LIQUIDATOR, [2] this borrower — a seizure is not something the borrower did, and this row renders it as ${what === "debt" ? "debt being cleared" : "a taking"}, never an act the borrower performed. Hard liquidation arms only when health goes negative — every hard liquidation here carries its soft-liquidation history in state (the AMM had already converted part of the collateral). ⚠️ The paired Repay the Controller emits inside _liquidate is claimed by this row in the index — the debt clears ONCE.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · Liquidate log · ${role} leg · ${fieldSeg(what === "debt" ? "debt" : "collateral_received", raw)}`,
  inputs: eventInputs(coords),
});

// ── position card / tower lanes ──────────────────────────────────────────────

/** Position-card CURRENT figure from the live user_state read at head. */
export const positionStateProv = (
  sym: string,
  which: "collateral" | "debt",
  controller?: string,
  readBy?: ServerRead | null,
): Provenance =>
  stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: {
        kind: "recompute",
        text: "Re-run the Controller's user_state eth_call against any node — the leg reproduces this figure exactly.",
      },
      words: which === "collateral" ? LLAMALEND_POSITION_NOTES.collateral : LLAMALEND_POSITION_NOTES.debt,
      summary: `${sym} ${which} NOW — the ${which === "collateral" ? "collateral" : "debt"} leg of the Controller's own user_state(user) at the latest block. Debt accrues per second through the market's rate, so no stored figure is current — this is the live read.`,
      contract: { name: "LlamaLend Controller", address: controller ?? "" },
      via: "GET /api/chain/llamalend/position · user_state @ head",
    },
    readBy,
  );

/** Position-card figure from the LAST emitted UserState absolute (the index
 *  basis, before the live read lands / when RPC is down). */
export const positionIndexProv = (sym: string, which: "collateral" | "debt", controller?: string): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: {
    kind: "recompute",
    text: "Re-run the Controller's user_state eth_call at the position's last event block — the emitted absolute equals the read there. The figure at HEAD differs by accrued interest (and any soft-liq conversion since); the live lane replaces this one when its read lands.",
  },
  words: which === "collateral" ? LLAMALEND_POSITION_NOTES.collateralLast : LLAMALEND_POSITION_NOTES.debtLast,
  summary: `${sym} ${which} at the position's LAST event — the Controller's own emitted UserState absolute, the latest the captured history carries. Interest accrued since (and any soft-liquidation conversion) is NOT in this figure; the live user_state read replaces it on the page when it lands.`,
  contract: { name: "LlamaLend Controller", address: controller ?? "" },
  via: `${LLAMALEND_VIA} · latest UserState after-image at this position grain`,
});

/** A closed or liquidated position's collateral where the last UserState
 *  stated none (the Controller's 2^256−1 sentinel): zero by the Controller's
 *  rule, since a loan ends only with its collateral returned. */
export const positionClosedCollateralProv = (sym: string, controller?: string): Provenance => ({
  kind: "derived",
  pclass: "state",
  words: LLAMALEND_POSITION_NOTES.collateralEnded,
  summary: `${sym} collateral at the loan's end — the last UserState log carried the Controller's sentinel in place of a figure, and an ended loan holds none: the Controller returns the collateral when the debt reaches 0, and a liquidation removes the loan with its collateral.`,
  contract: { name: "LlamaLend Controller", address: controller ?? "" },
  via: `${LLAMALEND_VIA} · latest UserState after-image (collateral unstated) · loan ended`,
});

/** USD figure on a crvUSD-borrowed market — the AMM's own oracle (~$1 unit). */
export const llamalendUsdProv = (what: string, borrowedSymbol: string, amm?: string): Provenance => ({
  kind: "chain-derived",
  pclass: "oracle",
  words: LLAMALEND_POSITION_NOTES.worth,
  summary: `${what} in USD — valued through the market's own AMM oracle (price_oracle: collateral priced in the market's borrowed token, 1e18). The borrowed token here IS crvUSD, a $-pegged stable, so the crvUSD figure is presented as USD — unit: crvUSD (~$1), the protocol's own denomination. ⚠️ Markets that borrow anything other than crvUSD never get this treatment: they present in their own borrowed token.`,
  contract: { name: "LLAMMA AMM", address: amm ?? "" },
  via: "amount × AMM.price_oracle (eth_call at head) · unit: crvUSD (~$1)",
  formula: "amount × oracle price",
  inputs: [
    { label: "amount", kind: "chain", pclass: "state", note: "user_state leg" },
    { label: "oracle price", kind: "chain", pclass: "oracle", note: `price_oracle — ${borrowedSymbol} per collateral` },
  ],
});

// ── liquidation forensics — the valued two-leg seizure ───────────────────────
//
// A hard liquidation takes BOTH legs of the position's AMM holding: the
// collateral still unconverted, and the borrowed token soft-liquidation had
// already converted (stablecoin_received — never the debt). The forensics
// card values the pair in the market's own borrowed token at the AMM's own
// oracle price AT the event's block, against the debt the Liquidate log says
// was cleared.

/** Which stored read at the block a liquidation's price comes from: the
 *  timeline row's (rails-server mig 373) or the event-state read's. */
export type LlamaPriceSource = "timeline" | "event-state";

const PRICE_SOURCE_VIA: Record<LlamaPriceSource, string> = {
  timeline: "GET /api/llamalend/timeline · price_oracle_at",
  "event-state": "GET /api/chain/llamalend/event-state · after.priceOracleRaw",
};

/** The collateral's price at the liquidation block: AMM.price_oracle there,
 *  as rails-server stored it. */
export const llamaAtBlockPriceProv = (
  collateralSymbol: string,
  borrowedSymbol: string,
  coords: LlamalendCoords,
  amm: string | undefined,
  priceRaw: string,
  source: LlamaPriceSource,
): Provenance => ({
  kind: "chain",
  pclass: "oracle",
  verify: {
    kind: "recompute",
    text: `To check: ask any Ethereum archive node for the AMM's price_oracle() at block ${coords.blockNumber ?? "?"}.`,
  },
  words: LLAMALEND_EVENT_NOTES.price,
  summary: `${collateralSymbol} priced in ${borrowedSymbol}${atBlock(coords)} — the market's LLAMMA oracle at the end of the liquidation's block: the price the protocol judged the position with when the liquidation landed.`,
  contract: { name: "LLAMMA AMM", address: amm ?? "" },
  via: `${PRICE_SOURCE_VIA[source]} · AMM.price_oracle() stored at block ${coords.blockNumber ?? "?"} · raw: ${priceRaw} · ÷10^18`,
});

/** The seized side, valued: unconverted collateral at the at-block oracle
 *  price, plus the already-converted borrowed-token leg at face. */
export const llamaLiqSeizedValueProv = (
  collateralSymbol: string,
  borrowedSymbol: string,
  coords: LlamalendCoords,
  parts: { collateral: string; price?: string; converted: string },
): Provenance => ({
  kind: "chain-derived",
  words: LLAMALEND_EVENT_NOTES.seizedWorth,
  summary: `Everything the liquidation took from the position's AMM holding, valued in ${borrowedSymbol}. The unconverted ${collateralSymbol} leg at the AMM's own oracle price at this block, plus the ${borrowedSymbol} soft-liquidation had already converted, at face. Both legs are the Liquidate log's own fields — collateral_received and stablecoin_received; the converted leg is a taking of ${borrowedSymbol} the position already held, never part of the debt.`,
  formula: "collateral × price + converted",
  inputs: [
    {
      label: "collateral",
      value: `${parts.collateral} ${collateralSymbol}`,
      kind: "chain",
      pclass: "emitted",
      note: "Liquidate log · collateral_received",
    },
    ...(parts.price != null
      ? [
          {
            label: "price",
            value: `${parts.price} ${borrowedSymbol}`,
            kind: "chain" as const,
            pclass: "oracle" as const,
            note: "AMM.price_oracle at this block",
          },
        ]
      : []),
    {
      label: "converted",
      value: `${parts.converted} ${borrowedSymbol}`,
      kind: "chain",
      pclass: "emitted",
      note: "Liquidate log · stablecoin_received",
    },
  ],
});

/** The cleared side — the debt the Liquidate log itself says was written off. */
export const llamaLiqClearedValueProv = (
  borrowedSymbol: string,
  role: "borrower" | "liquidator" | "self",
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  verify: txVerify(coords),
  words: LIQUIDATION_NOTES[role].debt,
  summary: `The ${borrowedSymbol} debt this liquidation cleared — the Liquidate log's own debt field${atBlock(coords)}. ${role === "self" ? "The borrower cleared it themselves, in a self-liquidation." : "What the AMM had converted goes toward it first, and the liquidator pays the rest."} The paired Repay the Controller emits inside _liquidate is claimed by this row in the index — the debt clears once.`,
  contract: controllerOf(coords),
  via: `${LLAMALEND_VIA} · Liquidate log · ${fieldSeg("debt", raw)}`,
  inputs: eventInputs(coords),
});

/** seized ÷ cleared − 1 — derived from the two legs above, never read. */
export const llamaLiqPremiumProv = (
  borrowedSymbol: string,
  role: "borrower" | "liquidator" | "self",
  coords: LlamalendCoords,
  parts: { seized: string; cleared: string },
): Provenance => ({
  kind: "derived",
  words: role === "self" ? LLAMALEND_EVENT_NOTES.selfPremium : LLAMALEND_EVENT_NOTES.premium,
  summary:
    role === "self"
      ? `What the self-liquidation returned over the debt it cleared — the position's own holding (valued at the block) against the debt cleared. A self-liquidation is the owner settling and taking the remainder back, so this margin went to the owner, a recovery rather than a bonus.`
      : `The liquidator's realized edge — the seized holding (valued at the block's own oracle price) against the debt they cleared. ⚠️ LlamaLend has no fixed liquidation bonus: hard liquidation arms when health < 0 (a test that includes the market's liquidation_discount), and the realized gap depends on how deep health had fallen and how much soft-liquidation had already converted — so this figure varies per liquidation and answers to no single constant.`,
  formula: "seized ÷ cleared − 1",
  inputs: [
    { label: "seized", value: parts.seized, kind: "chain-derived" },
    { label: "cleared", value: parts.cleared, kind: "chain", pclass: "emitted" },
  ],
});

// ── the at-block reads (before and after an event) ───────────────────────────
//
// What stood before an event, what the AMM had converted, and the health on
// each side are state only: /api/chain/llamalend/event-state reads the
// position at block − 1 and at the event's block.

const EVENT_STATE_VIA = "GET /api/chain/llamalend/event-state";

/** Where a read's block is not in hand (ui-jobs 743). */
const NO_BLOCK = "a block this read does not name";

/** Each read's words, before the event and after it. */
const STATE_NOTES: Readonly<Record<string, readonly [before: ReceiptNote, after: ReceiptNote]>> = {
  "Controller.user_state(user)[0]": [LLAMALEND_EVENT_NOTES.collateralBefore, LLAMALEND_EVENT_NOTES.collateralAfter],
  "Controller.user_state(user)[1]": [LLAMALEND_EVENT_NOTES.convertedBefore, LLAMALEND_EVENT_NOTES.convertedAfter],
  "Controller.user_state(user)[2]": [LLAMALEND_EVENT_NOTES.debtBefore, LLAMALEND_EVENT_NOTES.debtAfter],
  "Controller.health(user, true)": [LLAMALEND_EVENT_NOTES.healthBefore, LLAMALEND_EVENT_NOTES.healthAfter],
  "Controller.user_prices(user)[0]": [LLAMALEND_EVENT_NOTES.firstBandBefore, LLAMALEND_EVENT_NOTES.firstBand],
  "Controller.user_prices(user)": [LLAMALEND_EVENT_NOTES.bandPricesBefore, LLAMALEND_EVENT_NOTES.bandPrices],
  "AMM.read_user_tick_numbers(user)": [LLAMALEND_EVENT_NOTES.bandsBefore, LLAMALEND_EVENT_NOTES.bands],
  "Controller.liquidation_discounts(user)": [LLAMALEND_EVENT_NOTES.discountBefore, LLAMALEND_EVENT_NOTES.discount],
};
/** The words after the event, for a block that holds more than one. */
const BLOCK_STATE_NOTES: Readonly<Record<string, ReceiptNote>> = {
  "Controller.user_state(user)[0]": LLAMALEND_BLOCK_NOTES.collateralAfter,
  "Controller.user_state(user)[1]": LLAMALEND_BLOCK_NOTES.convertedAfter,
  "Controller.user_state(user)[2]": LLAMALEND_BLOCK_NOTES.debtAfter,
  "Controller.health(user, true)": LLAMALEND_BLOCK_NOTES.healthAfter,
  "Controller.user_prices(user)[0]": LLAMALEND_BLOCK_NOTES.firstBand,
  "Controller.user_prices(user)": LLAMALEND_BLOCK_NOTES.bandPrices,
  "AMM.read_user_tick_numbers(user)": LLAMALEND_BLOCK_NOTES.bands,
};
const stateNote = (getter: string, before: boolean, shared = false): ReceiptNote | undefined =>
  (!before && shared ? BLOCK_STATE_NOTES[getter] : undefined) ?? STATE_NOTES[getter]?.[before ? 0 : 1];

/** One figure of the position read at one block. */
export const stateAtBlockProv = (
  figure: string,
  getter: string,
  /** Null where the event names no block: the receipt names none. */
  block: number | null,
  coords: LlamalendCoords,
  raw?: string | null,
): Provenance => ({
  kind: "chain",
  pclass: "state",
  verify: {
    kind: "recompute",
    text: `Re-run the ${getter} eth_call at ${block != null ? `block ${block}` : NO_BLOCK} against an archive node; it reproduces this figure exactly.`,
  },
  words: stateNote(
    getter,
    block != null && coords.blockNumber != null && block < coords.blockNumber,
    coords.sharedBlock,
  ),
  summary:
    block != null
      ? `${figure} at block ${block} — ${getter}, read at ${
          coords.blockNumber != null && block < coords.blockNumber
            ? "the block before this event"
            : "this event's block"
        }.`
      : `${figure} — ${getter}, read at ${NO_BLOCK}.`,
  contract: controllerOf(coords),
  via: `${EVENT_STATE_VIA} · ${getter} @ ${block != null ? block : NO_BLOCK}${raw != null ? ` · raw: ${raw}` : ""}`,
  inputs: eventInputs(coords),
});

/** A figure's change across the event: after − before, both at-block reads. */
export const stateChangeProv = (
  figure: string,
  coords: LlamalendCoords,
  /** The two reads as they print, unit included. */
  reads: { before: string; after: string },
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words: coords.sharedBlock ? LLAMALEND_BLOCK_NOTES.change : LLAMALEND_EVENT_NOTES.change,
  summary: `Change in ${figure} across this event${coords.sharedBlock ? "'s block, which holds more than one of the position's events" : ""} — the read at this event's block less the read at the block before.`,
  formula: "after − before",
  contract: controllerOf(coords),
  via: `${EVENT_STATE_VIA} · two reads (block − 1, block)`,
  inputs: eventInputs(coords, [
    { label: "after", value: reads.after, kind: "chain", pclass: "state", note: "read at this event's block" },
    { label: "before", value: reads.before, kind: "chain", pclass: "state", note: "read at the block before" },
  ]),
});

/** The already-converted borrowed token a hard liquidation took (the
 *  Liquidate log's stablecoin_received), beside the collateral and the debt. */
/** Where a liquidation's converted token went, by the row's two amounts. */
function convertedWent(sym: string, self: boolean, paid: ReturnType<typeof convertedAgainstDebt>): string {
  const caller = self ? "the borrower" : "the liquidator";
  if (!paid) return `It goes toward the debt cleared first, and any above that goes to ${caller}.`;
  if (paid.left > 0)
    return `${formatNumber(paid.debt)} ${sym} of it went toward the debt cleared, and the other ${formatNumber(paid.left)} ${sym} went to ${caller}.`;
  return "All of it went toward the debt cleared.";
}

export const liquidationConvertedProv = (
  sym: string,
  coords: LlamalendCoords,
  ctx: Pick<LlamalendContext, "convertedTaken" | "debtDelta" | "role" | "selfLiquidation" | "raw">,
): Provenance => {
  const self = ctx.role === "self" || !!ctx.selfLiquidation;
  return {
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: LLAMALEND_EVENT_NOTES.convertedTaken,
    summary: `${sym} the AMM had converted from this position's collateral, ${self ? "taken out in the self-liquidation" : "taken in the hard liquidation"} — the Liquidate log's stablecoin_received field${atBlock(coords)}. ${convertedWent(sym, self, convertedAgainstDebt(ctx))}`,
    contract: controllerOf(coords),
    via: `${LLAMALEND_VIA} · Liquidate log · ${fieldSeg("stablecoin_received", ctx.raw?.convertedTaken)}`,
    inputs: eventInputs(coords),
  };
};

const SOFT_SCOPE = { loan: "this loan", position: "all of this position's loans" } as const;

/** The collateral a soft-liquidation figure is worked from. */
export interface LlamalendSoftParts {
  deposited: number;
  withdrawn: number;
  held: number;
}

/** What the AMM's trades in the bands leave of the latest loan's collateral,
 *  or, on a page without the history that tells its loans apart, of the
 *  position's: deposited − withdrawn − held now. */
const softLiqProv = (
  words: ReceiptNote,
  summary: string,
  sym: string,
  over: keyof typeof SOFT_SCOPE,
  parts: LlamalendSoftParts,
  controller?: string,
): Provenance => ({
  kind: "chain-derived",
  pclass: "state",
  words,
  summary: `${summary} Everything deposited over ${SOFT_SCOPE[over]}, less everything withdrawn, less what the position holds now. Nothing was liquidated in that time.`,
  formula: "deposited − withdrawn − held now",
  contract: { name: "LlamaLend Controller", address: controller ?? "" },
  via: `${LLAMALEND_VIA} · Σ emitted collateral amounts · user_state @ head`,
  inputs: [
    {
      label: "deposited",
      value: `${formatExact(parts.deposited)} ${sym}`,
      kind: "chain",
      pclass: "emitted",
      note: `Σ collateral added in the events of ${SOFT_SCOPE[over]}`,
    },
    {
      label: "withdrawn",
      value: `${formatExact(parts.withdrawn)} ${sym}`,
      kind: "chain",
      pclass: "emitted",
      note: `Σ collateral removed in the events of ${SOFT_SCOPE[over]}`,
    },
    {
      label: "held now",
      value: `${formatExact(parts.held)} ${sym}`,
      kind: "chain",
      pclass: "state",
      note: "user_state(user)[0] @ head",
    },
  ],
});

/** Collateral the AMM sold and did not buy back, with nothing converted now. */
export const llamalendLostProv = (
  sym: string,
  over: "loan" | "position",
  parts: LlamalendSoftParts,
  controller?: string,
): Provenance =>
  softLiqProv(
    LLAMALEND_POSITION_NOTES.lost,
    `Lost to soft liquidation. ${sym} the AMM sold while the price was in the bands and did not buy back; it holds nothing converted now.`,
    sym,
    over,
    parts,
    controller,
  );

/** Collateral the AMM has sold net of buy-backs, the converted balance being
 *  what it holds for it. */
export const llamalendSoldProv = (
  sym: string,
  over: "loan" | "position",
  parts: LlamalendSoftParts,
  controller?: string,
): Provenance =>
  softLiqProv(
    LLAMALEND_POSITION_NOTES.sold,
    `Sold by the AMM, net. ${sym} the AMM has sold and not bought back; the converted balance is what it holds for it.`,
    sym,
    over,
    parts,
    controller,
  );
