// ============================================================================
// EVENT FILTER HELPERS
// ============================================================================
//
// Event-filter helpers, kept name-compatible so the FilterDropdown wiring is
// symmetric across protocols. Each protocol adds its own action-key extraction
// in `getEventActionKey` and label map in `actionLabel`. New protocol → add an
// arm to both, plus optional demoted / default-hidden entries below.

import type { BaseActivityEvent, ProtocolContext } from "@/lib/shared/types/event-shape";
import { dolomiteBalanceAction, DOLOMITE_BALANCE_ACTION_LABELS } from "@/lib/dolomite/balance-action";
import { KIND_LABEL } from "@/lib/pendle/format";
import { BAL_KIND_LABEL } from "@/lib/balancer/event-label";
import { UNI_KIND_LABEL } from "@/lib/uniswap/event-kinds";
import { isNoChangeAdjust, isSmallAdjust, TROVE_DELTA_EPSILON } from "@/lib/liquity/trove-ops";
import { polarisFilterKey } from "@/lib/polaris/row-kinds";
import { PETH_ACTION_LEGS, PETH_EFFECT_LABELS, pethActionLegs } from "@/lib/polaris/peth-ledger";
import {
  isLiquityEvent,
  isAaveV4Event,
  isAaveV3Event,
  isMapleEvent,
  isMoonwellEvent,
  isFluidEvent,
  isMorphoEvent,
  isMakerDAOEvent,
  isSparkEvent,
  isCompoundEvent,
  isDolomiteEvent,
  isLiquityV1Event,
  isCompoundV2Event,
  isPwnEvent,
  isPolarisEvent,
  isEbisuEvent,
  isAsymmetryEvent,
  isBasedollarEvent,
  isFxEvent,
} from "@/lib/shared/types/event-shape";
import { FORK_DEBT_DUST_FLOAT, forkCollMove, forkDebtMove } from "@/lib/shared/liquity-fork-ops";

// ── Legs of an umbrella type (ui-jobs 735) ─────────────────────────────────
//
// A type that stands for several acts ("Adjust": add or withdraw collateral,
// borrow, repay) is offered in the Type filter as its legs, the row labels'
// verbs, nested under it, where every one of its events is loaded (members
// below the cut or in a folder are counted by type alone). An event passes
// while any of its legs is shown, so one adjust that adds collateral and
// borrows counts and shows once; one that moved nothing a leg names shows
// only while every leg is kept. A hidden set may hold the umbrella key (a link
// from before the legs): that hides every leg.

/** Each umbrella key's legs, in the order the editor lists them. */
export const ACTION_LEGS: Record<string, { key: string; label: string }[]> = {
  adjustTrove: [
    { key: "adjustTrove.addColl", label: "Added collateral" },
    { key: "adjustTrove.withdrawColl", label: "Withdrew collateral" },
    { key: "adjustTrove.borrow", label: "Borrowed" },
    { key: "adjustTrove.repay", label: "Repaid" },
  ],
  adjustPosition: [
    { key: "adjustPosition.addColl", label: "Added collateral" },
    { key: "adjustPosition.withdrawColl", label: "Withdrew collateral" },
    { key: "adjustPosition.borrow", label: "Borrowed" },
    { key: "adjustPosition.repay", label: "Repaid" },
  ],
  // A Polaris pETH account's effects, each kind beneath (ui-jobs 865).
  ...PETH_ACTION_LEGS,
};

const LEG_LABEL = new Map(Object.values(ACTION_LEGS).flatMap((legs) => legs.map((l) => [l.key, l.label] as const)));
const LEG_PARENT = new Map(
  Object.entries(ACTION_LEGS).flatMap(([parent, legs]) => legs.map((l) => [l.key, parent] as const)),
);

/** The umbrella a leg key belongs to, or null for a plain key. */
export const actionLegParent = (key: string): string | null => LEG_PARENT.get(key) ?? null;

/** An event's legs under its umbrella type, or null where its type has none
 *  (or the event moved nothing a leg names). */
export function getEventActionLegs(e: BaseActivityEvent): string[] | null {
  // A pETH account row: its kind under its effect.
  const peth = pethActionLegs(e.actionType, e.actionLabel);
  if (peth) return peth;
  if (isLiquityEvent(e)) {
    const ctx = e.context.data;
    if (ctx.operation !== "adjustTrove" || !ctx.troveOperation || ctx.noChangeRun) return null;
    if (isNoChangeAdjust(ctx) || isSmallAdjust(ctx)) return null;
    const coll = ctx.troveOperation.collChangeFromOperation;
    const debt = ctx.troveOperation.debtChangeFromOperation;
    const legs: string[] = [];
    if (coll > TROVE_DELTA_EPSILON) legs.push("adjustTrove.addColl");
    else if (coll < -TROVE_DELTA_EPSILON) legs.push("adjustTrove.withdrawColl");
    if (debt > TROVE_DELTA_EPSILON) legs.push("adjustTrove.borrow");
    else if (debt < -TROVE_DELTA_EPSILON) legs.push("adjustTrove.repay");
    return legs.length ? legs : null;
  }
  // Liquity V1: the row's verbs read the trove's net coll and debt deltas
  // (lib/liquity-v1/explorer.ts).
  if (isLiquityV1Event(e)) {
    const ctx = e.context.data;
    if (ctx.eventType !== "adjustTrove") return null;
    return troveLegs(Number(ctx.collDelta) || 0, Number(ctx.debtDelta) || 0, 0);
  }
  // The Liquity V2 forks: the act's moves, as their head words read them
  // (lib/shared/liquity-fork-head-words.ts).
  if (isEbisuEvent(e) || isAsymmetryEvent(e) || isBasedollarEvent(e)) {
    if (getEventActionKey(e) !== "adjustTrove") return null;
    const ctx = e.context.data;
    return troveLegs(forkCollMove(ctx), forkDebtMove(ctx).value, FORK_DEBT_DUST_FLOAT);
  }
  // f(x): an operate that neither opens nor closes, as its head words read
  // it (lib/fx/head-words.ts).
  if (isFxEvent(e)) {
    if (getEventActionKey(e) !== "adjustPosition") return null;
    const ctx = e.context.data;
    if (ctx.eventType !== "operate") return null;
    return troveLegs(Number(ctx.collDelta ?? "0") || 0, Number(ctx.debtDelta ?? "0") || 0, 0, "adjustPosition");
  }
  return null;
}

/** An adjust's legs from its collateral and debt moves, under `parent`; a
 *  debt move under `debtDust` is none. */
function troveLegs(coll: number, debt: number, debtDust: number, parent = "adjustTrove"): string[] | null {
  const legs: string[] = [];
  if (coll > 0) legs.push(`${parent}.addColl`);
  else if (coll < 0) legs.push(`${parent}.withdrawColl`);
  if (Math.abs(debt) > debtDust) legs.push(debt > 0 ? `${parent}.borrow` : `${parent}.repay`);
  return legs.length ? legs : null;
}

/** The stand-in leg of an umbrella event that moved nothing a leg names (an
 *  f(x) adjust with no deltas, a fork adjust under the dust): it matches no
 *  leg, so it shows only while every leg is kept. */
export const LEGLESS = ".none";

/** The hidden action keys with the umbrellas settled against the legs a page
 *  offers (`offered`, umbrella → its legs on the page): an umbrella hidden
 *  hides each leg; any leg hidden hides the leg-less events; every leg hidden
 *  hides the umbrella; an umbrella offered whole keeps none of its legs. Loose events, folder headers and a draft's count all
 *  read this one set. */
export function settleActionHidden(
  hidden: ReadonlySet<string>,
  offered: ReadonlyMap<string, readonly string[]>,
): Set<string> {
  const out = new Set(hidden);
  // An umbrella the page offers as one option (members below the cut or in a
  // folder, or none loaded yet) reads its legs whole: every leg hidden hides
  // it, and some legs alone, which no option could show, hide nothing.
  for (const [parent, all] of Object.entries(ACTION_LEGS)) {
    if (offered.has(parent)) continue;
    const keys = all.map((l) => l.key);
    if (keys.every((k) => hidden.has(k))) out.add(parent);
    for (const k of keys) out.delete(k);
  }
  for (const [parent, legs] of offered) {
    if (hidden.has(parent)) {
      for (const l of legs) out.add(l);
      out.add(parent + LEGLESS);
      continue;
    }
    const n = legs.filter((l) => hidden.has(l)).length;
    if (n > 0) out.add(parent + LEGLESS);
    if (n === legs.length) out.add(parent);
  }
  return out;
}

/** Does the action axis hide this event? Its type hidden, or, under an
 *  umbrella type, every one of its legs (a settled set, `settleActionHidden`). */
export function actionHidden(e: BaseActivityEvent, hidden: ReadonlySet<string>): boolean {
  if (hidden.size === 0) return false;
  const key = getEventActionKey(e);
  if (hidden.has(key)) return true;
  if (!ACTION_LEGS[key]) return false;
  const legs = getEventActionLegs(e) ?? [key + LEGLESS];
  return legs.every((l) => hidden.has(l));
}

/** Get the canonical action key for an event (used for type-level filtering) */
export function getEventActionKey(e: BaseActivityEvent): string {
  if (isLiquityEvent(e)) {
    // Zero-delta adjusts (bot keep-alive touches) get their own bucket so a
    // reader can hide the spam without hiding real adjustments.
    if (isNoChangeAdjust(e.context.data)) return "adjustTrove_noChange";
    if (e.context.data.noChangeRun || isSmallAdjust(e.context.data)) return "adjustTrove_small";
    return e.context.data.operation ?? e.actionType ?? "unknown";
  }
  if (isAaveV4Event(e)) {
    // Distinguish "Supply & Enable Collateral" from plain "Supply" so users
    // can filter the merged variant on its own — the merge has very different
    // semantics (the supply enabled the asset as collateral, not just deposited).
    if (e.context.data.eventType === "supply" && e.context.data.alsoToggledCollateral) {
      return "supply_with_collateral";
    }
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isMorphoEvent(e)) {
    // Morpho's eventType is already a clean per-action bucket (supply_collateral,
    // borrow, repay, …), so it doubles as the filter key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isMakerDAOEvent(e)) {
    // Maker's actionType is only frob/grab — too coarse to filter on. The
    // composed actionLabel ("Open Vault", "Deposit & Generate", …) is the
    // meaningful bucket, so key by it (labels then map to themselves).
    if (e.context.data.eventType === "grab") return "grab";
    return e.actionLabel ?? e.actionType ?? "unknown";
  }
  if (isSparkEvent(e)) {
    // Spark's eventType is already a clean per-action bucket (supply, withdraw,
    // borrow, repay, liquidation), so it doubles as the filter key — except
    // for the two spToken transfers each row names as an act: one to the Spark
    // WETH gateway is a withdrawal as ETH (the row reads "Withdraw"), one to
    // the Spark treasury is a liquidation's fee (the row reads "Liquidation
    // fee"). "Transfer out" is left to transfers between accounts. The index's
    // word on a fee is taken where it gives one, so the page and its counts
    // agree; an api that gives none counts every transfer to the treasury.
    const d = e.context.data;
    if (d.eventType === "transfer_out") {
      const to = d.counterparty?.toLowerCase();
      if (to === SPARK_WETH_GATEWAY_ADDRESS) return "withdraw";
      if (d.liquidationFee ?? to === SPARK_TREASURY_ADDRESS) return "liquidation_fee";
    }
    return d.eventType ?? e.actionType ?? "unknown";
  }
  if (isMapleEvent(e)) {
    // Maple's eventType is already a clean per-action bucket (deposit,
    // withdraw, the request lifecycle, transfer_in/out), so it doubles as the key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isMoonwellEvent(e)) {
    // Moonwell's eventType is already a clean per-action bucket (mint, redeem,
    // borrow, repay, liquidation, transfer_in/out), so it doubles as the key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isFluidEvent(e)) {
    // Fluid's eventType is already a clean per-action bucket (the operate
    // composites, liquidated/absorbed, mint/transfer), so it doubles as the key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isAaveV3Event(e)) {
    // Aave V3's eventType is already a clean per-action bucket (supply, withdraw,
    // borrow, repay, liquidation), so it doubles as the filter key — except for
    // a transfer the index files as a liquidation's fee.
    if (e.context.data.liquidationFee) return "liquidation_fee";
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isCompoundEvent(e)) {
    // Comet's eventType is already a clean per-action bucket (supply, withdraw,
    // supply_collateral, withdraw_collateral, absorb_debt, absorb_collateral),
    // so it doubles as the filter key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isDolomiteEvent(e)) {
    // Dolomite's eventType is a per-leg bucket (deposit, withdraw,
    // transfer_in/out, the trade legs, the liquidation legs); a deposit or
    // withdrawal is keyed by what it did to the balance (borrow, repay, …),
    // the same word its row shows.
    return dolomiteBalanceAction(e.context.data) ?? e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isLiquityV1Event(e)) {
    // Liquity V1's eventType is already a clean per-action bucket (openTrove,
    // adjustTrove, closeTrove, liquidation, redemption), so it doubles as the key.
    return e.context.data.eventType ?? e.actionType ?? "unknown";
  }
  if (isPolarisEvent(e)) {
    // An adjust is keyed by the legs its row names ("Deposit, Borrow, Peg
    // defence"), so the menu reads the rows' words; open, close, liquidate and
    // transfer keep their event type.
    return polarisFilterKey(e.context.data);
  }
  return e.actionType ?? "unknown";
}

/**
 * Which families' timelines have an asset menu. `true`: each event that moves a
 * token names at least one asset in `getEventAssetKeys`, and so does each served
 * group's leg. `false`: neither names any, so no menu shows. The events and the
 * groups must agree, or the menu counts one and leaves the other in the list.
 *
 * A Trove, an xPOSITION, a Frankencoin position, a Fluid vault, a MakerDAO vault
 * and a Morpho market are each one pair for the position's whole life, where
 * the menu would repeat the Type menu (Add Collateral against Borrow).
 *
 * A Polaris pETH account's rows carry no context and name their tokens by
 * `actionType`.
 */
export const ASSET_MENU: Record<ProtocolContext["protocol"], boolean> = {
  "aave-v3": true,
  "aave-v4": true,
  spark: true,
  compound: true,
  "compound-v2": true,
  dolomite: true,
  maple: true,
  moonwell: true,
  pwn: true,
  "alchemix-v2": false,
  "alchemix-v3": false,
  asymmetry: false,
  basedollar: false,
  ebisu: false,
  fluid: false,
  frankencoin: false,
  fx: false,
  "lido-lend": false,
  "liquity-coll-surplus-claim": false,
  "liquity-v1": false,
  "liquity-v2-troves": false,
  llamalend: false,
  makerdao: false,
  morpho: false,
  polaris: false,
  "sky-savings": false,
  other: false,
};

/**
 * The asset symbols an event touched — the timeline's asset axis, beside the
 * action-type and date-range axes.
 *
 * A pooled lender's wallet page mixes every reserve the wallet ever used, and
 * on a deep one that is the axis a reader actually wants: the deepest SparkLend
 * wallet indexed spread 28,065 events over six reserves on 2026-08-28, 14,525
 * of them USDT. Hiding event types cannot narrow that to one asset's story, and
 * neither can a date range.
 *
 * Returns DISPLAY SYMBOLS, deduplicated, in first-seen order — the symbol is
 * what the option row reads and what a reader filters by. An event can touch
 * two, and both reach the axis: a liquidation covers debt in one asset and
 * seizes another, a Dolomite trade spends one market and receives another, a
 * PWN loan locks collateral against credit. The axis is OR within the
 * dimension, so such an event survives while EITHER of its symbols is shown.
 *
 * An unresolved symbol arrives here as the composer's own "?" and is kept as a
 * bucket rather than dropped. Dropping it would leave those events unfilterable
 * while the option counts quietly stopped summing to the total; keeping it
 * matches what the card itself renders for the same event.
 *
 * An EMPTY list means the event is never hidden by its asset: every event of a
 * family `ASSET_MENU` holds as `false`. The toolbar hides the control below two
 * options, so a single-reserve wallet on a multi-asset roster never grows one.
 */
export function getEventAssetKeys(e: BaseActivityEvent): string[] {
  const found: (string | undefined)[] = [];
  if (isAaveV3Event(e)) {
    // A swap is a leg of both reserves it moved. A withdraw and swap moved one:
    // the token it bought left the position.
    const swap = e.context.data.swap;
    found.push(
      e.context.data.reserveSymbol,
      e.context.data.collateralSymbol,
      swap?.receivedAction === "trade" ? undefined : swap?.receivedSymbol,
    );
  } else if (isSparkEvent(e)) {
    found.push(e.context.data.reserveSymbol, e.context.data.collateralSymbol);
  } else if (isAaveV4Event(e)) {
    found.push(e.context.data.reserveSymbol, e.context.data.collateralSymbol);
  } else if (isMoonwellEvent(e)) {
    found.push(e.context.data.marketSymbol, e.context.data.collateralSymbol);
  } else if (isCompoundV2Event(e)) {
    found.push(e.context.data.marketSymbol, e.context.data.collateralSymbol);
  } else if (isCompoundEvent(e)) {
    // Comet: the moved token, plus every collateral an absorb seized — one
    // absorb can take several, and each is a real leg of this event.
    found.push(e.context.data.assetSymbol);
    for (const c of e.context.data.absorbedCollateral ?? []) found.push(c.symbol);
  } else if (isDolomiteEvent(e)) {
    // Markets are keyed numerically because Dolomite's symbols collide; the
    // reader still filters by the symbol, which is what the card shows.
    found.push(e.context.data.marketSymbol, e.context.data.otherMarketSymbol);
  } else if (isMapleEvent(e)) {
    // The funds asset (USDC / USDT), not the pool share token — a wallet in
    // both syrup pools reads as two assets, which is the distinction it wants.
    found.push(e.context.data.assetSymbol);
  } else if (isPwnEvent(e)) {
    found.push(e.context.data.collateralSymbol, e.context.data.creditSymbol);
  } else if (e.actionType.startsWith("peth.")) {
    // A pETH account row: the tokens its lines moved.
    for (const f of e.flows) found.push(f.tokenSymbol);
  }
  const keys: string[] = [];
  for (const sym of found) if (sym && !keys.includes(sym)) keys.push(sym);
  return keys;
}

/**
 * The protocol version an event belongs to — the timeline's version axis.
 *
 * A roster entry can carry more than one version of a protocol on one
 * timeline: an Alchemix V3 position whose holder closed a V2 account on the
 * same line shows that account's history beside its own (rails-ops
 * TO-DO-alchemix-scoping §7 item 4). The axis only shows and hides rows. It
 * reads the context arm, because on Alchemix the arm IS the version, and no
 * reduction on the page runs over the rows it admits across versions.
 *
 * An EMPTY list means the event has no version to offer, and it is never
 * hidden by this axis: every other protocol, today. The toolbar hides the
 * control below two options, so a timeline of one version never grows one.
 */
export function getEventVersionKeys(e: BaseActivityEvent): string[] {
  if (e.context?.protocol === "alchemix-v3") return ["V3"];
  if (e.context?.protocol === "alchemix-v2") return ["V2"];
  return [];
}

/**
 * The counterparty address(es) an event moved value with — the timeline's
 * address axis, beside the action-type, asset, and date-range axes.
 *
 * Unlike the asset axis this has one real use today: a wallet's mToken sends
 * scattered across dozens of recipients (a Moonwell exploiter spraying seized
 * funds), where the reader wants to narrow to one recipient's story. Only
 * rosters that carry a counterparty on the event itself contribute a key; a
 * position-lifecycle event (supply, borrow, repay) has no counterparty and
 * returns an empty list, so it is never hidden by this axis.
 *
 * Returns lowercased addresses, deduplicated. The toolbar hides the control
 * below two options, so a wallet with a single counterparty never grows one.
 */
export function getEventCounterpartyKeys(e: BaseActivityEvent): string[] {
  const found: (string | undefined)[] = [];
  if (isMoonwellEvent(e)) {
    found.push(e.context.data.counterparty);
  }
  const keys: string[] = [];
  for (const addr of found) if (addr && !keys.includes(addr)) keys.push(addr);
  return keys;
}

/**
 * The place an event's tokens went to or came from: the timeline's Place
 * axis, beside the type, asset and address axes. A Polaris pETH account row
 * names each CDP, reserve loan, deposit, pool or contract its lines touch (the
 * route's `places`), and a row with none files under `none`, so a link that
 * shows one place's rows hides the rest. An event with two passes while
 * either is shown. An EMPTY list means the event offers no place and is never
 * hidden by the axis.
 */
export function getEventPlaceKeys(e: BaseActivityEvent): string[] {
  return e.places?.map((p) => p.key) ?? [];
}

// ─────────────────────────── settled verb rule ───────────────────────────
// One vocabulary across every table below, so the filter menu reads as one
// system instead of per-protocol dialects:
//   OWNER actions   — imperative, matching the protocol's own contract term
//                      (Open / Adjust / Close / Supply / Withdraw / Borrow /
//                      Repay / Deposit / Mint — "Supply" for pooled lenders
//                      that use it, "Deposit" where the contract says deposit).
//   INVOLUNTARY events (a third party or the protocol acted, not the owner)
//                   — past participles, drawn from a fixed set: "Liquidated",
//                      "Redeemed", "Seized", "Absorbed", "Transferred" (for
//                      ownership/NFT transfers). This is a site-wide rule and
//                      wins over an older per-protocol spelling (e.g. Liquity
//                      V2's redemption used to read "Redemption").
//   Position moves  — stay "Transfer in" / "Transfer out" everywhere.
//                      Dolomite's balance moves between a wallet's accounts
//                      are not ownership moves: its filter uses the row words
//                      ("Received" / "Sent").
const LIQUITY_OP_LABELS: Record<string, string> = {
  openTrove: "Open",
  openTroveAndJoinBatch: "Open",
  closeTrove: "Close",
  liquidate: "Liquidated",
  adjustTrove: "Adjust",
  adjustTrove_noChange: "No change",
  adjustTrove_small: "Small adjustments",
  adjustTroveInterestRate: "Interest rate",
  applyPendingDebt: "Apply debt",
  redeemCollateral: "Redeemed",
  // The owner's claimCollateral(): a liquidation's surplus paid out of the
  // CollSurplusPool (a row the page adds from the chain read, not the index).
  claimCollateral: "Claim collateral",
  setInterestBatchManager: "Delegate",
  removeFromBatch: "Leave delegate",
  transferTrove: "Transfer",
  // Delegate-set rate. Shares the "Interest rate" label with the owner's own
  // adjustTroveInterestRate — the filter row carries a person glyph (suffix) to
  // mark it as the delegate's action. "Batch" is the contract term users read
  // as delegation; the UI never surfaces it.
  setBatchManagerAnnualInterestRate: "Interest rate",
};

const AAVE_V4_OP_LABELS: Record<string, string> = {
  supply: "Supply",
  supply_with_collateral: "Supply + collateral",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  collateral_toggle: "Collateral toggle",
  // Inbound from BaseActivityEvent.actionType when isAaveV4Event guard misses
  // (e.g. legacy events) — the EventCard composer maps collateral_toggle to
  // actionType "collateral", so it can show up as the key in some contexts.
  collateral: "Collateral toggle",
};

// Morpho's filter reads the timeline rows' own labels (the index's wire
// `al`: "Remove Collateral", "Liquidated"), so a filter entry and the row it
// selects say the same words.
const MORPHO_OP_LABELS: Record<string, string> = {
  supply_collateral: "Add Collateral",
  withdraw_collateral: "Remove Collateral",
  borrow: "Borrow",
  repay: "Repay",
  supply: "Supply",
  withdraw: "Withdraw",
  liquidation: "Liquidated",
};

// Morpho's own table, in the words of its docs (ui-jobs 628): the rows'
// labels (MORPHO_EVENT_LABEL) say "Supply Collateral" and "Withdraw
// Collateral". The table above stays as the shared fallback chain reads it, so
// a roster that passes no protocol key keeps its words.
const MORPHO_DOCS_OP_LABELS: Record<string, string> = {
  ...MORPHO_OP_LABELS,
  supply_collateral: "Supply Collateral",
  withdraw_collateral: "Withdraw Collateral",
};

// Maker keys ARE already labels (see getEventActionKey), so they map to
// themselves via the identity fallback; only the grab → "Liquidated" rename
// needs an entry.
const MAKERDAO_OP_LABELS: Record<string, string> = {
  grab: "Liquidated",
};

const SPARK_OP_LABELS: Record<string, string> = {
  supply: "Supply",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  liquidation_fee: "Liquidation protocol fee",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  emode: "E-mode",
};

/** SparkLend's WETH gateway and treasury (lib/spark/flows-timeline.ts names
 *  them; repeated here so the filter keys import nothing of the tower). */
const SPARK_WETH_GATEWAY_ADDRESS = "0xbd7d6a9ad7865463de44b05f04559f65e3b11704";
const SPARK_TREASURY_ADDRESS = "0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5";

// Moonwell (Compound v2 fork) — mint/redeem are the supply side (deposit
// underlying ↔ mTokens), borrow/repay the debt side; transfer_in/out are
// wallet↔wallet mToken moves (a position can arrive by transfer).
const MOONWELL_OP_LABELS: Record<string, string> = {
  mint: "Supply",
  redeem: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

// Compound V2 — the same fork family as Moonwell (mint/redeem/borrow/repay/
// liquidation/transfer_in/out share the same meaning), plus the three NAMED
// seize legs (a seizure is collateral being taken, never a transfer the
// borrower made). Kept as its own table (protocol-scoped lookup) rather than
// relying on the Moonwell fallback, so every key this roster emits resolves
// from ITS OWN registration.
const COMPOUND_V2_OP_LABELS: Record<string, string> = {
  mint: "Supply",
  redeem: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  seize_out: "Collateral seized",
  seize_in: "Seized collateral received",
  seize_burn: "Protocol seize share",
};

// Dolomite (Solo fork) — one row per BalanceUpdate leg. deposit/withdraw move
// the outside world; transfers move balances between account numbers; the
// trade legs are one swap's two sides; the liquidation legs are named for
// which account lost or gained what (a seizure is not something the borrower
// did).
const DOLOMITE_OP_LABELS: Record<string, string> = {
  ...DOLOMITE_BALANCE_ACTION_LABELS,
  transfer_in: "Received",
  transfer_out: "Sent",
  trade_taker: "Trade (spent)",
  trade_maker: "Trade (received)",
  liquidation: "Liquidated",
  seize_out: "Collateral seized",
  seize_in: "Seized collateral received",
  liquidation_payout: "Liquidation payout",
  vaporize: "Vaporized",
  call: "Protocol call",
};

// Maple (syrup pools, the lender side) — deposit/withdraw are the ERC-4626
// actions; the request lifecycle is the FIFO withdrawal queue (escrow →
// fill/cancel); transfer_in/out are wallet↔wallet share moves.
const MAPLE_OP_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdraw: "Withdraw",
  request: "Withdrawal requested",
  request_decrease: "Request reduced",
  request_cancel: "Request cancelled",
  request_fill: "Withdrawal filled",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

// Fluid — ONE composite operate event moves either or both legs; the
// attribution rows (liquidated/absorbed) are computed per-position impacts of
// Fluid's id-less tick liquidations; mint/transfer are position-NFT moves.
const FLUID_OP_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdraw: "Withdraw",
  borrow: "Borrow",
  payback: "Repay",
  deposit_borrow: "Deposit + Borrow",
  withdraw_payback: "Withdraw + Repay",
  deposit_payback: "Deposit + Repay",
  withdraw_borrow: "Withdraw + Borrow",
  liquidated: "Liquidated",
  absorbed: "Absorbed",
  mint: "Position minted",
  transfer: "Transferred",
};

const AAVE_V3_OP_LABELS: Record<string, string> = {
  supply: "Supply",
  withdraw: "Withdraw",
  borrow: "Borrow",
  repay: "Repay",
  liquidation: "Liquidated",
  liquidation_fee: "Liquidation protocol fee",
  swap: "Swap",
  bad_debt_written_off: "Written off",
};

const COMPOUND_OP_LABELS: Record<string, string> = {
  // Comet has no borrow or repay call: a supply into debt is the repayment
  // and a withdrawal past zero is the borrow, so each chip names both.
  supply: "Supply or repay",
  withdraw: "Withdraw or borrow",
  supply_collateral: "Add Collateral",
  withdraw_collateral: "Withdraw Collateral",
  absorb_debt: "Liquidated (debt)",
  absorb_collateral: "Liquidated (collateral)",
  // Account-to-account position moves (Comet's base/collateral transfer legs)
  // — a true transfer, not a supply/withdraw the owner made against the pool.
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  transfer_collateral_in: "Collateral in",
  transfer_collateral_out: "Collateral out",
};

// PWN is a P2P fixed-term loan — a discrete lifecycle, not pool balance changes.
// `minted`/`burned` are the LOAN-token NFT (issued to the lender at creation,
// retired on close); `claimed` is the lender collecting (repayment, or seized
// collateral on default).
const PWN_OP_LABELS: Record<string, string> = {
  created: "Created",
  minted: "Minted",
  paid_back: "Repaid",
  claimed: "Claimed",
  extended: "Extended",
  burned: "Burned",
};

// Liquity V1 (LUSD) — the Trove lifecycle. openTrove/adjustTrove/closeTrove are the
// owner's actions; liquidation and redemption are involuntary (a third party).
const LIQUITY_V1_OP_LABELS: Record<string, string> = {
  openTrove: "Open",
  adjustTrove: "Adjust",
  closeTrove: "Close",
  liquidation: "Liquidated",
  redemption: "Redeemed",
  claimCollateral: "Claim collateral",
};

// Liquity V2 forks (Ebisu, Asymmetry, basedollar) — the same Trove lifecycle
// vocabulary, in Liquity V2's labels (LIQUITY_OP_LABELS). open/adjust/close
// (and the batch variants) are the owner's actions; liquidate and
// redeemCollateral are involuntary. One shared table
// (was two duplicated EBISU_OP_LABELS / ASYMMETRY_OP_LABELS registries, both
// dead under the old global first-match chain — LIQUITY_OP_LABELS always won
// first).
const LIQUITY_FORK_OP_LABELS: Record<string, string> = {
  openTrove: "Open",
  closeTrove: "Close",
  adjustTrove: "Adjust",
  // The server's counts and folders hold both under this one key (`forkQuietAdjust`).
  adjustTrove_noChange: "Small or no change",
  adjustTroveInterestRate: "Interest rate",
  applyPendingDebt: "Apply debt",
  liquidate: "Liquidated",
  claimCollateral: "Claim collateral",
  redeemCollateral: "Redeemed",
  openTroveAndJoinBatch: "Open",
  setInterestBatchManager: "Delegate",
  removeFromBatch: "Leave delegate",
  // The delegate's cut to its annual fee: Liquity V2 never shows it, so the
  // word is the forks' alone.
  lowerBatchManagerAnnualFee: "Management fee",
};

// f(x) Protocol V2 — the xPOSITION lifecycle. Operate rows classify by their
// deltas (open / adjust / close); liquidations are involuntary.
const FX_OP_LABELS: Record<string, string> = {
  openPosition: "Open",
  // Named in full: "Adjust" alone did not say what an adjust is.
  adjustPosition: "Adjust collateral or debt",
  closePosition: "Close",
  liquidatePosition: "Liquidated",
  // The ownership lane (pool ERC721 Transfer logs): standalone mints anchor
  // the eventless positions; transfers re-home a position mid-life.
  mintPosition: "Position Minted",
  transferOwnership: "Ownership Transfer",
  // The socialized lane (derived): a tick-level rebalance the lineage replay
  // attributed to this position.
  tickRebalance: "Rebalanced",
};

// Frankencoin — the Position lifecycle (see getEventActionKey's fallback:
// `actionType` carries the classified FrankencoinEventType verbatim, so
// these keys ARE the type's own values). open/clone/mint/repay/
// add_collateral/withdraw_collateral/adjust_price/adjust/close are the
// owner's actions; auction_settlement/challenge_*/forced_sale/denied are the
// protocol or a third party (the challenge auction, governance); a MintingHub
// challenge is never something the position owner did.
const FRANKENCOIN_OP_LABELS: Record<string, string> = {
  open: "Open",
  clone: "Clone",
  mint: "Mint",
  repay: "Repay",
  add_collateral: "Add Collateral",
  withdraw_collateral: "Withdraw Collateral",
  adjust_price: "Adjust Price",
  adjust: "Adjust",
  close: "Close",
  auction_settlement: "Auction Settlement",
  denied: "Denied",
  challenge_started: "Challenge Started",
  challenge_averted: "Challenge Averted",
  challenge_succeeded: "Challenge Succeeded",
  forced_sale: "Forced Sale",
  // "Ownership": most of these are the creation handovers, not a sale or a
  // move between holders (lexicon, "Frankencoin: challenge sale").
  ownership_transferred: "Ownership",
};

// LlamaLend (Curve) — the Controller lifecycle. borrow/add_collateral/repay/
// remove_collateral are the owner's actions; liquidation is involuntary (the
// `role`/`selfLiquidation` distinction that separates a self-close from a
// third-party liquidation lives in the event's own actionLabel, not the
// filter key).
const LLAMALEND_OP_LABELS: Record<string, string> = {
  borrow: "Borrow",
  add_collateral: "Add Collateral",
  repay: "Repay",
  remove_collateral: "Remove Collateral",
  liquidation: "Liquidated",
};

// Polaris (Sepolia) — the CDP lifecycle, keyed on the classified
// PolarisEventType. open/adjust/close are the holder's touches (`_operation`
// 0/1/2); liquidate is a third party's (op 3); transfer is the CDP NFT
// changing hands — custody, never an open or a close.
const POLARIS_OP_LABELS: Record<string, string> = {
  open: "Open",
  // An adjust keys by its row's leg names (lib/polaris/row-kinds.ts), which
  // are their own labels; "adjust" is left for one that only updated the balances.
  adjust: "Balances updated",
  close: "Close",
  liquidate: "Liquidated",
  transfer: "Transfer",
};

/** Aave's vault layer — a holder's own events inside one ERC-4626 vault. The
 *  keys are `VaultHolderEvent["kind"]` (lib/shared/vault-holder-timeline.ts)
 *  and the labels are the words the ROWS use, so the filter menu and the cards
 *  it filters read as one surface. Registered here rather than left to the
 *  global fall-through chain: "deposit" resolves to another roster's table
 *  there, and "transfer-in", "transfer-self" and "cooldown" resolve to nothing
 *  at all and would have shown a reader their own raw keys. */
const AAVE_VAULT_OP_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  "transfer-in": "Received",
  "transfer-out": "Sent",
  "transfer-self": "No change",
  cooldown: "Cooldown started",
};

/** Sky Savings: the vault verbs (lexicon, "one verb per kind of transaction"),
 *  keyed on the sUSDS ledger's kinds. */
const SKY_SAVINGS_OP_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  received: "Received",
  sent: "Sent",
  self: "Transfer to self",
};

/** Pendle: a wallet's router events in one market, by kind (lib/pendle/explorer.ts). */
const PENDLE_OP_LABELS: Record<string, string> = KIND_LABEL;

/** Uniswap: a position's events, by kind (lib/uniswap/explorer.ts). */
const UNISWAP_OP_LABELS: Record<string, string> = UNI_KIND_LABEL;

/** Balancer V3: a wallet's events in one pool, by kind (lib/balancer/explorer.ts). */
const BALANCER_OP_LABELS: Record<string, string> = BAL_KIND_LABEL;

/** Lido: a wallet's stETH and wstETH transfers (lib/lido/history.ts); the
 *  rows' labels are the same table (lib/lido/words.ts, HISTORY.kind). */
const LIDO_HISTORY_OP_LABELS: Record<string, string> = {
  staked: "Staked",
  wrapped: "Wrapped",
  "staked-wrapped": "Staked and wrapped",
  unwrapped: "Unwrapped",
  queued: "Sent to the withdrawal queue",
  received: "Received",
  sent: "Sent",
  self: "Transfer to self",
};

/** Lido Lend: Blue's verbs in Lido's docs' words, then the kinds Lido adds
 *  (the core's settle, the vault's fallback exit, the controller's collateral
 *  activation, freeze, pause, supply cap and the guardian bans). The rows'
 *  labels are the same table (lib/lido-lend/words.ts). */
const LIDO_LEND_OP_LABELS: Record<string, string> = {
  ...MORPHO_DOCS_OP_LABELS,
  settle: "Settlement",
  fallback_exit: "Fallback exit",
  collateral_activating: "Activation started",
  collateral_activated: "Collateral activated",
  collateral_dusted: "Held as dust",
  collateral_drained: "Inactive collateral withdrawn",
  frozen: "Market frozen",
  unfrozen: "Market unfrozen",
  paused: "Market paused",
  resumed: "Market resumed",
  banned: "Account banned",
  unbanned: "Ban cleared",
  supply_cap_set: "Supply cap set",
  vault_deposit: "Vault deposit",
  vault_withdraw: "Vault withdrawal",
  vault_transfer_in: "Vault shares received",
  vault_transfer_out: "Vault shares sent",
  vault_transfer_self: "Vault shares sent to itself",
  vault_settle: "Vault settlement",
};

/** Alchemix V3's Alchemist timeline. Registered rather than left to the global
 *  fall-through, because four of these keys mean something else on another
 *  roster: "mint" is a Fluid position NFT and a Moonwell supply, "burn",
 *  "repay" and "deposit" all resolve to a different table's verb. Three keys
 *  name events that belong to the LINE and not to the holder — a redemption
 *  moves every open position's debt at once, and the two batch rows carry the
 *  hash of an account list nothing can decode — so each says so in its own
 *  label; the card states it in full. */
const ALCHEMIX_OP_LABELS: Record<string, string> = {
  deposit: "Deposit collateral",
  withdraw: "Withdraw collateral",
  mint: "Mint debt",
  burn: "Burn debt",
  repay: "Repay",
  force_repay: "Force repay",
  self_liquidated: "Closed with collateral",
  liquidated: "Liquidated",
  repayment_fee: "Repayment fee",
  transfer: "Position transferred",
  redemption: "Redemption (line-wide)",
  batch_liquidated: "Batch liquidation (line-wide)",
  fee_shortfall: "Fee shortfall (line-wide)",
  // The Transmuter position's own three, on the same arm.
  transmuter_position_created: "Stake",
  transmuter_position_claimed: "Claim",
  transmuter_position_poked: "Poke",
  // Alchemix V2's one verb V3 does not share. A V2 row on a V3 position's
  // timeline is labelled from this same table; the version filter, not the
  // label, is what tells the two versions apart.
  liquidate: "Liquidated",
};

/**
 * Per-protocol label registry, keyed by the `protocolKey` strings the
 * timeline hooks/pages already pass around (useTimelineEvents,
 * DEMOTED_ACTIONS, DEFAULT_HIDDEN_ACTIONS). `actionLabel` looks a key up in
 * its OWN protocol's table first, so an action key that means one thing on
 * one roster (e.g. Fluid's "mint" — a position NFT) never resolves to a
 * different roster's meaning for the same key (Moonwell's "mint" — a supply).
 */
const PROTOCOL_OP_LABELS: Record<string, Record<string, string>> = {
  "polaris-peth": PETH_EFFECT_LABELS,
  "liquity-v2-troves": LIQUITY_OP_LABELS,
  "aave-v4": AAVE_V4_OP_LABELS,
  "aave-v3": AAVE_V3_OP_LABELS,
  morpho: MORPHO_DOCS_OP_LABELS,
  "lido-lend": LIDO_LEND_OP_LABELS,
  lido: LIDO_HISTORY_OP_LABELS,
  "makerdao-vaults": MAKERDAO_OP_LABELS,
  spark: SPARK_OP_LABELS,
  maple: MAPLE_OP_LABELS,
  moonwell: MOONWELL_OP_LABELS,
  compound: COMPOUND_OP_LABELS,
  "compound-v2": COMPOUND_V2_OP_LABELS,
  dolomite: DOLOMITE_OP_LABELS,
  llamalend: LLAMALEND_OP_LABELS,
  pwn: PWN_OP_LABELS,
  "liquity-v1": LIQUITY_V1_OP_LABELS,
  ebisu: LIQUITY_FORK_OP_LABELS,
  asymmetry: LIQUITY_FORK_OP_LABELS,
  basedollar: LIQUITY_FORK_OP_LABELS,
  fx: FX_OP_LABELS,
  fluid: FLUID_OP_LABELS,
  frankencoin: FRANKENCOIN_OP_LABELS,
  polaris: POLARIS_OP_LABELS,
  "aave-vaults": AAVE_VAULT_OP_LABELS,
  "sky-savings": SKY_SAVINGS_OP_LABELS,
  pendle: PENDLE_OP_LABELS,
  "uniswap-v3": UNISWAP_OP_LABELS,
  "uniswap-v4": UNISWAP_OP_LABELS,
  "balancer-v3": BALANCER_OP_LABELS,
  "alchemix-v3": ALCHEMIX_OP_LABELS,
  "alchemix-v2": ALCHEMIX_OP_LABELS,
  // A Liquity V2 redeemer's rows by branch (lib/liquity-v2/redeemer-timeline.ts).
  "liquity-v2-redeemer": {
    "redemption-WETH": "On WETH",
    "redemption-wstETH": "On wstETH",
    "redemption-rETH": "On rETH",
  },
};

/**
 * Resolve an action key to its filter-menu label. With `protocolKey`, the
 * protocol's own table is tried first (correct even when a key collides
 * across rosters with a different meaning), falling back to the legacy
 * global first-match chain and then the raw key. Without `protocolKey`,
 * behavior is unchanged from before this registry existed.
 */
export function actionLabel(actionKey: string, protocolKey?: string): string {
  const leg = LEG_LABEL.get(actionKey);
  if (leg) return leg;
  const own = protocolKey ? PROTOCOL_OP_LABELS[protocolKey]?.[actionKey] : undefined;
  return (
    own ??
    LIQUITY_OP_LABELS[actionKey] ??
    AAVE_V4_OP_LABELS[actionKey] ??
    MORPHO_OP_LABELS[actionKey] ??
    MAKERDAO_OP_LABELS[actionKey] ??
    SPARK_OP_LABELS[actionKey] ??
    MAPLE_OP_LABELS[actionKey] ??
    MOONWELL_OP_LABELS[actionKey] ??
    COMPOUND_V2_OP_LABELS[actionKey] ??
    DOLOMITE_OP_LABELS[actionKey] ??
    FLUID_OP_LABELS[actionKey] ??
    AAVE_V3_OP_LABELS[actionKey] ??
    COMPOUND_OP_LABELS[actionKey] ??
    PWN_OP_LABELS[actionKey] ??
    LIQUITY_V1_OP_LABELS[actionKey] ??
    LIQUITY_FORK_OP_LABELS[actionKey] ??
    FX_OP_LABELS[actionKey] ??
    FRANKENCOIN_OP_LABELS[actionKey] ??
    LLAMALEND_OP_LABELS[actionKey] ??
    actionKey
  );
}

/** An event's action for the CSV and the share image. A Liquity V2 row is named
 *  by its event type in LIQUITY_OP_LABELS' words, as its filter and markdown
 *  name it: the server's label (rails-server liquity-v2-event.ts ACTION_LABELS)
 *  names the contract's batch, a word the app does not show. A SparkLend or
 *  Aave V3 transfer the page files as a liquidation's fee or a withdrawal is
 *  named so here too (ui-jobs 1317, 1326). Any other row keeps its own label. */
export function exportActionLabel(e: BaseActivityEvent): string {
  if (isLiquityEvent(e)) return actionLabel(getEventActionKey(e), "liquity-v2-troves");
  if ((isSparkEvent(e) || isAaveV3Event(e)) && e.context.data.eventType === "transfer_out") {
    const key = getEventActionKey(e);
    if (key !== "transfer_out") return actionLabel(key, e.context.protocol);
  }
  return e.actionLabel;
}

/** Actions that are demoted (shown last in the filter list, often noisy). */
export const DEMOTED_ACTIONS: Record<string, string[]> = {
  // Custody moves and the fee row are real, and secondary to the borrow
  // lifecycle. The three LINE-wide kinds are NOT demoted: on a read-grade line
  // a redemption is the reason the position's own events no longer add up, so
  // burying it would hide the one row that explains the rest.
  "alchemix-v3": ["transfer", "repayment_fee"],
  "liquity-v2-troves": [
    "setBatchManagerAnnualInterestRate",
    "applyPendingDebt",
    "adjustTrove_noChange",
    "adjustTrove_small",
  ],
  // Standalone collateral toggles (not merged into a supply) are rare and
  // mostly noise — surface but demoted. The merged "supply + collateral"
  // variant stays prominent because it represents a real state change.
  "aave-v4": ["collateral_toggle", "collateral"],
  "aave-v3": [],
  morpho: [],
  // The market's controls and an activation's steps are real, and secondary
  // to the position's moves.
  "lido-lend": [
    "collateral_activating",
    "collateral_activated",
    "frozen",
    "unfrozen",
    "paused",
    "resumed",
    "supply_cap_set",
  ],
  "makerdao-vaults": [],
  spark: [],
  // Share transfers are real position moves but secondary to the lender
  // lifecycle — surface, demoted below the primary actions.
  maple: ["transfer_in", "transfer_out"],
  // mToken transfers are real position moves but secondary to the lending
  // lifecycle — surface, demoted below the primary actions.
  moonwell: ["transfer_in", "transfer_out"],
  compound: [],
  // cToken transfers are real position moves but secondary to the lending
  // lifecycle. The seize legs are NOT demoted — they carry the balance
  // movement of a liquidation, the roster's deepest record.
  "compound-v2": ["transfer_in", "transfer_out"],
  // Account-to-account transfers are real position moves but secondary to the
  // lending lifecycle; LogCall rows move no balance at all. The liquidation
  // legs are NOT demoted — they carry the balance movement of a liquidation.
  dolomite: ["transfer_in", "transfer_out", "call"],
  // Every LlamaLend action is a primary position move; the liquidation row is
  // NOT demoted — it carries the market's hard-liquidation record.
  llamalend: [],
  pwn: [],
  "liquity-v1": [],
  ebisu: ["applyPendingDebt", "adjustTrove_noChange"],
  asymmetry: ["applyPendingDebt", "adjustTrove_noChange"],
  basedollar: ["applyPendingDebt", "adjustTrove_noChange"],
  fx: [],
  // NFT mints ride the same tx as the opening operate; ownership transfers are
  // real but secondary to the lending lifecycle.
  fluid: ["mint", "transfer"],
  // A declared-price move is frequent (owners re-peg often) and secondary to
  // the mint/repay/collateral lifecycle — surface, demoted below the primary
  // actions.
  frankencoin: ["adjust_price"],
  // Every Polaris row is a primary position event; a custody transfer is rare
  // enough (682 CDPs, a handful of transfers) to stay in the main order.
  polaris: [],
};

/**
 * Actions hidden by default when entering a protocol (user can un-hide via filter).
 *
 * Liquity is intentionally empty: a delegated trove's *current* rate is driven by
 * the batch manager's setBatchManagerAnnualInterestRate events, so hiding them left
 * the default timeline ending on the (now-stale) rate from the Delegate event while
 * every actual rate move was hidden — the headline rate then looked unexplained.
 * Showing them by default lets the timeline narrate the rate climb that produced the
 * headline. They stay DEMOTED (filter menu, below) so the filter row order still
 * reads owner-first; non-batched troves emit none, so nothing changes for them.
 */
export const DEFAULT_HIDDEN_ACTIONS: Record<string, string[]> = {
  "alchemix-v3": [],
  "liquity-v2-troves": [],
  "aave-v4": [],
  "aave-v3": [],
  morpho: [],
  "lido-lend": [],
  "makerdao-vaults": [],
  spark: [],
  maple: [],
  moonwell: [],
  compound: [],
  "compound-v2": [],
  dolomite: [],
  llamalend: [],
  pwn: [],
  "liquity-v1": [],
  ebisu: [],
  asymmetry: [],
  basedollar: [],
  fx: [],
  fluid: [],
  frankencoin: [],
  polaris: [],
};
