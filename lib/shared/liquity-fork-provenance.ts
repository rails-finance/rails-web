// Liquity-V2-fork provenance vocabulary FACTORY (chain-state tier).
// ----------------------------------------------------------------------------
// Every Liquity V2 fork shares the same on-chain anatomy: each branch's
// TroveManager emits TroveUpdated(trove_id, debt, coll, stake, rate) with the
// Trove's ABSOLUTE debt + collateral after every change — directly EMITTED
// values from the chain (kind "chain", pclass "emitted"). BEFORE-values are the previous
// TroveUpdated's emitted values (one step less direct → pclass "indexed"), and
// the signed DELTA is after − before: deterministic arithmetic over two chain
// values → kind "chain-derived" (survives the chain-state gate). For BATCHED troves the
// emitted event carries batch_debt_shares, not an absolute debt, so the debt is
// derived shares/total × batch.debt at that event — still a chain value,
// flagged in the copy. USD, collateral ratio and liquidation price are
// interpreted layers, absent at this tier.
//
// Because the anatomy is identical, the fork vocabularies differ ONLY in what
// names the deployment: the protocol's display name, the stablecoin it mints,
// the backend table prefix, and the branch → TroveManager mapping. Those are
// the factory's blanks; everything else — the kinds, classes, formulas,
// summaries — is the shared truth of the contract family. A NEW fork onboard
// fills the config and gets the full vocabulary (event header deltas, detail
// after/before absolutes, position-card + tower current state) for free.
//
// What the factory deliberately does NOT cover: the reference Liquity V2
// vocabulary (lib/liquity/*) — the gold standard carries raw-wei via lines and
// formula-operand threading beyond this template — and Liquity V1, whose
// TroveUpdated has a different signature and interest story (a cousin, not a
// clone). Editorial judgment stays per-protocol where the chains differ.

import { liquityForkEventNotes, liquityForkNotes } from "@/lib/shared/liquity-fork-notes";
import { priceOperand } from "@/lib/shared/price-operand";
import type { Provenance, ReceiptNote, ProvInput, ProvScaling, ProvVerify } from "@/components/shared/provenance";
import type { OriginEnvelope } from "@/lib/shared/types/event-shape";
import { explorerUrl, MAINNET_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import { formatExact, formatExactFromString, groupDigits } from "@/lib/utils/format";
import { liquityFamilyTerms } from "@/lib/liquity/ltv";
import { printCount } from "@/lib/shared/plural";

/** Event/position coordinates a caller threads through to the receipts. */
export interface LiquityForkCoords {
  txHash?: string;
  blockNumber?: number;
  /** The price at the event's block in every digit the row holds. */
  priceExact?: string;
  /** Branch symbol or key — selects the TroveManager for the provenance contract. */
  collateralType?: string;
  troveId?: string;
  isBatched?: boolean;
  /** A transferTrove row: the balances are the Trove's state at its previous
   *  event, which no log of this transaction states. */
  carried?: boolean;
}

/** Operand values for the delta reconstructions — pass the emitted after and
 *  the reconstructed previous-event value so the receipt traces both. */
/** A Liquidation log leg a fork row states. */
export type LiquityForkLiquidationLeg =
  | "offset"
  | "redistributed"
  | "surplus"
  | "collToPool"
  | "collRedistributed"
  | "gasComp";

export interface DeltaOps {
  after?: number | string | null;
  before?: number | string | null;
  /** The act's own debt move, TroveOperation `_debtChangeFromOperation` (human,
   *  signed). Present, the debt receipt names that field instead of the net
   *  change over two balances (see forkDebtMoveOps). */
  fromOperation?: number | string | null;
  /** The event is a redemption, whose TroveOperation the redemption emitter logs. */
  redemption?: boolean;
  /** The debt figure is forkDebtMove's fallback: no TroveOperation matched the
   *  event, so the net change stands for the act and the receipt says so. */
  noOperation?: boolean;
  /** The act's own collateral move, TroveOperation `_collChangeFromOperation`
   *  (human, signed). Present where a redistribution landed on the same touch,
   *  so the collateral receipt names the act's field and leaves the inherited
   *  collateral to its own receipt. */
  collFromOperation?: number | string | null;
}

/** A lifetime gross flow — the sum of one kind of signed delta across the
 *  Trove's recorded history (the economics tower's flow rows). */
export type LiquityForkLifetimeFlow =
  | "deposited"
  | "withdrawn"
  | "borrowed"
  | "repaid"
  | "liquidated collateral"
  | "liquidated debt"
  | "redeemed collateral"
  | "redeemed debt"
  | "redistribution gains";

export interface LiquityForkVocabularyConfig {
  /** Display name — "Ebisu", "Asymmetry". */
  protocolName: string;
  /** The stablecoin the fork mints — "ebUSD", "USDaf". */
  stablecoin: string;
  /** Backend table prefix — "ebisu" reads as "captured Ebisu events (ebisu_*)". */
  tablePrefix: string;
  /** Branch resolver: the coords' collateralType → that branch's TroveManager
   *  (name + address), with the deployment's own default branch as fallback. */
  troveManagerContract: (collateralType?: string) => { name: string; address: string };
  /** Branch resolver for the liquidation-forensics receipts: the branch's own
   *  PriceFeed (name + address) and its collateral decimals — the raw
   *  lastGoodPrice scale is 1e(36 − decimals). */
  priceFeedContract: (collateralType?: string) => { name: string; address: string; decimals: number };
  /** The chain the fork is deployed on — the "confirm in the tx event logs"
   *  link every receipt offers resolves on its explorer. Defaults to mainnet; a
   *  fork on any other chain MUST set it, or its receipts send the reader to an
   *  explorer that has never seen the transaction. */
  chainId?: ChainId;
  /** The branch PriceFeed's graded formula and redemption rule, where the
   *  fork has one (lib/basedollar/price-feeds.ts); the price rows name it. */
  priceGrade?: (collateralType?: string) => { formula: string; redemption: string | null } | undefined;
  /** The contract that emits the Redemption and RedemptionFeePaidToTrove logs.
   *  Defaults to the branch TroveManager; Ebisu moved redemptions into a
   *  per-branch EbisuBranchManager. */
  redemptionEmitter?: (collateralType?: string) => { name: string; address: string };
}

/** Operand value a caller threads in (the same figure the card renders): a
 *  plain decimal string keeps its digits, grouped; a number prints as
 *  formatExact. Absent/non-numeric values leave the row label-only. */
const opVal = (v: number | string | null | undefined): string | undefined => {
  if (v == null) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return typeof v === "string" ? formatExactFromString(v.trim(), n) : formatExact(n);
};

/** Log-anatomy via segment driven by the origin envelope — {event, param, raw,
 *  scale}, stamped in the timeline transform beside the MV-row mapping (the
 *  fork lanes' analogue of the reference lane's rails-server stamping). The
 *  envelope is AUTHORITATIVE when delivered: it is truthful per row where a
 *  hand-written string can't be (a batched row's collateral names
 *  BatchedTroveUpdated and an 8-decimal branch divides by 10^8; the vocabulary
 *  could only claim the regular 18-decimal arm). The fallback renders for
 *  pre-envelope cached responses. */
const originSeg = (o: OriginEnvelope | null | undefined, fallback: string, prior = false): string =>
  o
    ? `${prior ? "previous " : ""}${o.event} log · ${o.raw != null && o.raw !== "" ? `${o.param}: ${o.raw}` : o.param} · ÷10^${o.scale}`
    : fallback;

/** Envelope-driven Δ via segment — the delta itself is derived (after − the
 *  previous event's value), but its operands' log anatomy comes from THIS
 *  event's envelope: which log, which param, which scale. */
const originDeltaSeg = (o: OriginEnvelope | null | undefined, fallback: string): string =>
  o ? `${o.event} logs · Δ${o.param} · ÷10^${o.scale}` : fallback;

// ── forkDebtMove's fallback, as the receipts state it ───────────────────────
// A fork's debt figure is the act's TroveOperation move (debtFromOperation).
// Where no TroveOperation matched the event, forkDebtMove takes the net change
// (after − before) instead, and a receipt over that figure carries one clause
// saying so: the per-event receipt for its event, a sum for the events it
// counted that way.

/** The per-event clause, on a debt figure that is the net change. */
export const NO_OPERATION_CLAUSE =
  "No TroveOperation matched this event, so this net change stands in for the debt the act moved.";

/** The clause a debt sum carries when `count` of its events fell back to the
 *  net change; empty when none did. `scope` names the events counted. */
export function forkDebtNetClause(count: number, scope = "these events"): string {
  if (count <= 0) return "";
  return `In ${printCount(count)} of ${scope} no TroveOperation matched, so ${count === 1 ? "it counts" : "they count"} the net change (after − before).`;
}

/** The note on a redemption run's debt-cleared sum: what each member counts,
 *  and how many members had no TroveOperation. */
export function forkRunDebtNote(netCount: number): string {
  const clause = forkDebtNetClause(netCount, "them");
  return `Each redemption counts the debt its TroveOperation log says it cleared (debtFromOperation).${clause ? ` ${clause}` : ""}`;
}

/** The note on a served redemption folder's debt-cleared pair, from the
 *  index's count of members with no TroveOperation (`netCount`). A server that
 *  sends no count gives the pair no note. */
export function forkFolderLegNote(leg: { asset: string; netCount?: number }): string | undefined {
  return leg.asset === "debt" && leg.netCount != null ? forkRunDebtNote(leg.netCount) : undefined;
}

export function makeLiquityForkVocabulary(cfg: LiquityForkVocabularyConfig) {
  // The deployment's documented terms (decision 0065).
  const terms = liquityFamilyTerms(cfg.protocolName);
  const EVENT = liquityForkEventNotes(cfg.stablecoin, terms);
  const TROVE = liquityForkNotes(terms);
  const Delegate = terms.delegate.charAt(0).toUpperCase() + terms.delegate.slice(1);
  // Custody, not origin — the via line's leading segment only (the embedded
  // receipt renderer drops it; provenance-receipts-grammar §3). A via line
  // without this lead is written as one segment, or its first would drop.
  const streamVia = (): string => `captured ${cfg.protocolName} events (${cfg.tablePrefix}_*)`;

  const troveManagerContract = (coords?: LiquityForkCoords) => cfg.troveManagerContract(coords?.collateralType);
  const redemptionContract = (coords?: LiquityForkCoords) =>
    (cfg.redemptionEmitter ?? cfg.troveManagerContract)(coords?.collateralType);

  /** The branch collateral's decimals (8 on the BTC branches that keep
   *  WBTC's, 18 elsewhere) — the fallback via's scale when no envelope came. */
  const collDecimals = (coords?: LiquityForkCoords): number => cfg.priceFeedContract(coords?.collateralType).decimals;
  const collSym = (coords?: LiquityForkCoords): string => coords?.collateralType ?? "collateral";

  const txVerify = (coords?: LiquityForkCoords): ProvVerify | undefined =>
    coords?.txHash
      ? {
          kind: "etherscan",
          href: explorerUrl(cfg.chainId ?? MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
          text: "Confirm in the tx event logs",
        }
      : undefined;

  function eventInputs(coords: LiquityForkCoords | undefined): ProvInput[] {
    const inputs: ProvInput[] = [];
    if (coords?.troveId) inputs.push({ label: "trove", value: coords.troveId, kind: "chain", note: "Trove NFT id" });
    if (coords?.blockNumber != null)
      inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
    if (coords?.txHash) inputs.push({ label: "tx", value: coords.txHash, kind: "chain", note: "transaction" });
    return inputs;
  }

  /** The scaling sentence for one logged field, from its envelope's raw.
   *  No raw, no sentence (grammar §5). */
  const scalingOf = (
    o: OriginEnvelope | null | undefined,
    unit: { token: string } | "rate",
  ): ProvScaling | undefined => {
    if (o?.raw == null || o.raw === "") return undefined;
    return unit === "rate"
      ? {
          raw: o.raw,
          places: o.scale,
          why: `${cfg.protocolName} writes a rate as a fraction with 18 decimal places, where 1 means 100%`,
          unit: "%",
        }
      : { raw: o.raw, places: o.scale, why: `${unit.token} amounts have ${o.scale} decimal places` };
  };

  /** A batched Trove's debt, said once for every receipt that shows one. */
  const batchDebtSentence = (when: string): string =>
    `The log records no debt figure for a Trove in a batch, only its shares of the batch's debt, so this is the Trove's shares divided by the batch's total shares, times the batch's debt, as the batch last logged them at or before ${when}.`;

  // ── Header: the signed collateral / debt this event applied ────────────────

  const collDeltaProv = (coords: LiquityForkCoords, ops?: DeltaOps, origin?: OriginEnvelope | null): Provenance =>
    ops?.collFromOperation != null ? collMoveProv(coords, ops) : collNetDeltaProv(coords, ops, origin);

  /** The act's own collateral move, where a redistribution shares the touch. */
  const collMoveProv = (coords: LiquityForkCoords, ops: DeltaOps): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.heldMoved,
    summary: `Collateral moved by this act. The amount the contract logged for the operation. Collateral passed on from a liquidated Trove in the same event is logged as a separate figure.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · TroveOperation log · _collChangeFromOperation · ÷10^${collDecimals(coords)}`,
    inputs: [
      {
        label: "coll from operation",
        value: opVal(ops.collFromOperation),
        kind: "chain",
        pclass: "emitted",
        note: "_collChangeFromOperation",
      },
      ...eventInputs(coords),
    ],
  });

  /** A liquidated neighbour's redistribution, applied to this Trove on this
   *  touch — TroveOperation's own redistribution legs. */
  const redistProv = (coords: LiquityForkCoords, vals: { leg: "debt" | "coll"; amount: string }): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: vals.leg === "debt" ? EVENT.owedPassed : EVENT.heldPassed,
    summary:
      vals.leg === "debt"
        ? `${cfg.stablecoin} debt this Trove received from a liquidation on its branch. The part of a liquidated Trove's debt the Stability Pool could not absorb, shared among the branch's other Troves in proportion to their collateral, and added to this Trove when it was next touched.`
        : `Collateral this Trove received from a liquidation on its branch, with the debt above. The liquidated Trove's collateral that went with its redistributed debt, shared in the same proportion.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · TroveOperation log · ${vals.leg === "debt" ? "_debtIncreaseFromRedist · ÷10^18" : `_collIncreaseFromRedist · ÷10^${collDecimals(coords)}`}`,
    inputs: [
      {
        label: vals.leg === "debt" ? "_debtIncreaseFromRedist" : "_collIncreaseFromRedist",
        value: opVal(vals.amount),
        kind: "chain",
        pclass: "emitted",
        note: vals.leg === "debt" ? cfg.stablecoin : collSym(coords),
      },
      ...eventInputs(coords),
    ],
  });

  const collNetDeltaProv = (coords: LiquityForkCoords, ops?: DeltaOps, origin?: OriginEnvelope | null): Provenance => ({
    kind: "chain-derived",
    pclass: "indexed",
    verify: txVerify(coords),
    words: EVENT.netMoved,
    summary: `Collateral moved by this operation. The balance the contract logged after this event, minus the balance it logged at the Trove's previous change.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · ${originDeltaSeg(origin, `TroveUpdated logs · Δ_coll · ÷10^${collDecimals(coords)}`)}`,
    formula: "coll after − coll before",
    inputs: [
      {
        label: "coll after",
        value: opVal(ops?.after),
        kind: "chain",
        pclass: "emitted",
        note: origin ? `this ${origin.event}'s ${origin.param}` : "this TroveUpdated's coll",
      },
      {
        label: "coll before",
        value: opVal(ops?.before),
        kind: "chain",
        pclass: "emitted",
        note: "the previous event's coll",
      },
      ...eventInputs(coords),
    ],
  });

  const debtDeltaProv = (coords: LiquityForkCoords, ops?: DeltaOps, origin?: OriginEnvelope | null): Provenance =>
    ops?.fromOperation != null ? debtMoveProv(coords, ops) : debtNetDeltaProv(coords, ops, origin);

  /** The act's own debt move — a decoded TroveOperation param, so the interest
   *  accrued since the last touch, the upfront fee and any redistributed debt
   *  are not in it. */
  const debtMoveProv = (coords: LiquityForkCoords, ops: DeltaOps): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.owedMovedApart,
    summary: `${cfg.stablecoin} debt moved by this act. The amount the contract logged for the operation; what was borrowed, repaid, redeemed or cleared. Interest accrued since the Trove's last change, the upfront fee and any debt passed on from a liquidated Trove are logged as separate figures.`,
    contract: ops.redemption ? redemptionContract(coords) : troveManagerContract(coords),
    via: `${streamVia()} · TroveOperation log · _debtChangeFromOperation · ÷10^18`,
    inputs: [
      {
        label: "debt from operation",
        value: opVal(ops.fromOperation),
        kind: "chain",
        pclass: "emitted",
        note: "_debtChangeFromOperation",
      },
      ...eventInputs(coords),
    ],
  });

  const debtNetDeltaProv = (coords: LiquityForkCoords, ops?: DeltaOps, origin?: OriginEnvelope | null): Provenance => ({
    kind: "chain-derived",
    pclass: "indexed",
    verify: txVerify(coords),
    words: EVENT.owedMovedLogged,
    summary: `${
      coords.isBatched
        ? `${cfg.stablecoin} debt moved by this operation. This Trove's share of its batch's debt after this event, minus its debt at the Trove's previous change. The share is the Trove's debt shares divided by the batch's total shares, times the batch's debt.`
        : `${cfg.stablecoin} debt moved by this operation. The debt the contract logged after this event, minus the debt it logged at the Trove's previous change.`
    }${ops?.noOperation ? ` ${NO_OPERATION_CLAUSE}` : ""}`,
    contract: troveManagerContract(coords),
    // A batched row's debt is derived (no envelope, by design) — the Δ via
    // states the shares derivation instead of claiming a log param.
    via: `${streamVia()} · ${originDeltaSeg(
      origin,
      coords.isBatched
        ? "Δ of the batch-derived debt (shares/total × batch debt at each event) · ÷10^18"
        : "TroveUpdated logs · Δ_debt · ÷10^18",
    )}`,
    formula: "debt after − debt before",
    inputs: [
      {
        label: "debt after",
        value: opVal(ops?.after),
        kind: "chain",
        pclass: "emitted",
        note: origin
          ? `this ${origin.event}'s ${origin.param}`
          : coords.isBatched
            ? "this event's batch-derived debt"
            : "this TroveUpdated's debt",
      },
      {
        label: "debt before",
        value: opVal(ops?.before),
        kind: "chain",
        pclass: "emitted",
        note: "the previous event's debt",
      },
      ...eventInputs(coords),
    ],
  });

  // ── Detail: after-values ────────────────────────────────────────────────────

  /** A transfer row's balance: the previous event's figure, carried. No log of
   *  this transaction states it, so the receipt links none. */
  const carriedAfterProv = (
    coords: LiquityForkCoords,
    what: string,
    field: string,
    words: ReceiptNote,
  ): Provenance => ({
    words,
    kind: "chain",
    pclass: "indexed",
    summary: `${what} the Trove held at its previous event, carried to this row. The TroveNFT's Transfer log in this transaction moves the Trove and none of its balances.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · the Trove's previous event · TroveUpdated log · ${field}`,
    inputs: eventInputs(coords),
  });

  const collAfterProv = (coords: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance =>
    coords.carried
      ? carriedAfterProv(coords, `The ${collSym(coords)} collateral`, "coll", EVENT.heldAfter)
      : collAfterEventProv(coords, origin);

  const collAfterEventProv = (coords: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.heldAfter,
    summary: `Collateral after this event. Every time a Trove changes, the contract logs its full ${collSym(coords)} balance. This is that balance after this event.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · ${originSeg(origin, `TroveUpdated log · coll · ÷10^${collDecimals(coords)}`)}`,
    scaling: scalingOf(origin, { token: collSym(coords) }),
    inputs: eventInputs(coords),
  });

  const debtAfterProv = (coords: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance =>
    coords.carried
      ? carriedAfterProv(coords, `The ${cfg.stablecoin} debt`, "debt", EVENT.owedAfter)
      : debtAfterEventProv(coords, origin);

  const debtAfterEventProv = (coords: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance => ({
    kind: coords.isBatched ? "chain-derived" : "chain",
    pclass: coords.isBatched ? "indexed" : "emitted",
    verify: txVerify(coords),
    words: EVENT.owedAfter,
    summary: coords.isBatched
      ? `${cfg.stablecoin} debt after this event. ${batchDebtSentence("this event")}`
      : `${cfg.stablecoin} debt after this event. Every time a Trove changes, the contract logs its full debt, with interest added up to that moment. This is that debt after this event.`,
    contract: troveManagerContract(coords),
    // Batched rows carry NO debt envelope (derived) → the shares-derivation
    // via renders; regular rows' envelope states the TroveUpdated param.
    via: origin
      ? `${streamVia()} · ${originSeg(origin, "")}`
      : coords.isBatched
        ? `${streamVia()} · BatchedTroveUpdated log · _batchDebtShares ÷ BatchUpdated _totalDebtShares × _debt`
        : `${streamVia()} · TroveUpdated log · debt · ÷10^18`,
    scaling: coords.isBatched ? undefined : scalingOf(origin, { token: cfg.stablecoin }),
    inputs: eventInputs(coords),
  });

  // ── Detail: before-values (the previous event's logged figure) ─────────────
  //
  // `origin` here is the BEFORE-state envelope (originBefore in the context),
  // keyed on the previous event's batchedness (was_batched). `hasOriginBefore`
  // is whether the context delivered a before-envelope section at all — when it
  // did and the debt entry is absent, the previous state was batched and its
  // debt share-derived, so the receipt states that instead of a log param.

  const collBeforeProv = (coords: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance => ({
    kind: "chain",
    pclass: "indexed",
    words: EVENT.heldLast,
    summary: `Collateral before this event. The full balance the contract logged at this Trove's previous change, or zero if this is its first.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · ${originSeg(origin, `previous TroveUpdated log · coll · ÷10^${collDecimals(coords)}`, true)}`,
    scaling: scalingOf(origin, { token: collSym(coords) }),
    inputs: eventInputs(coords),
  });

  const debtBeforeProv = (
    coords: LiquityForkCoords,
    origin?: OriginEnvelope | null,
    hasOriginBefore = false,
  ): Provenance =>
    hasOriginBefore && !origin
      ? {
          kind: "chain-derived",
          pclass: "indexed",
          words: EVENT.owedLast,
          summary: `${cfg.stablecoin} debt before this event. At its previous change this Trove was in a batch. ${batchDebtSentence("that change")}`,
          contract: troveManagerContract(coords),
          via: `${streamVia()} · previous BatchedTroveUpdated log · _batchDebtShares ÷ BatchUpdated _totalDebtShares × _debt`,
          inputs: eventInputs(coords),
        }
      : {
          kind: "chain",
          pclass: "indexed",
          words: EVENT.owedLast,
          summary: `${cfg.stablecoin} debt before this event. The full debt the contract logged at this Trove's previous change, or zero if this is its first.`,
          contract: troveManagerContract(coords),
          via: `${streamVia()} · ${originSeg(origin, "previous TroveUpdated log · debt · ÷10^18", true)}`,
          scaling: scalingOf(origin, { token: cfg.stablecoin }),
          inputs: eventInputs(coords),
        };

  // ── Liquidation forensics (the valued legs) ────────────────────────────────
  //
  // This family liquidates the WHOLE trove. The legs are the previous logged
  // update's balances (collBefore / debtBefore); the collateral is valued at
  // the branch PriceFeed's lastGoodPrice at the end of the event's block
  // (mig 113), the stablecoin at $1. Of the collateral, the contract pays the
  // liquidator a gas compensation, caps the Stability Pool's (or the
  // redistributed Troves') take at debt × (1 + penalty) ÷ price, and leaves
  // the rest as a surplus the owner can claim — so the premium below is the
  // most the liquidation could pass on.

  const gradeNote = (coords: LiquityForkCoords, base: string, redemption = false): string => {
    const g = cfg.priceGrade?.(coords.collateralType);
    if (!g) return base;
    return `${base} · PriceFeed = ${g.formula}${redemption && g.redemption ? ` · ${g.redemption}` : ""}`;
  };

  /** The PriceFeed's odd scale, said once for both price receipts. */
  const priceScaleSentence = (coords: LiquityForkCoords): string => {
    const d = collDecimals(coords);
    return `The PriceFeed stores a price with ${36 - d} decimal places: 36 minus the ${d} decimal places of ${collSym(coords)}.`;
  };

  /** The branch's collateral price at the event's block. */
  const atBlockPriceProv = (coords: LiquityForkCoords, priceUsd: number): Provenance => {
    const pf = cfg.priceFeedContract(coords.collateralType);
    return {
      kind: "chain",
      pclass: "oracle",
      verify: {
        kind: "recompute",
        text:
          coords.blockNumber != null
            ? `To check: ask an archive node for the branch PriceFeed's lastGoodPrice at block ${coords.blockNumber}.`
            : "To check: ask any node for the branch PriceFeed's lastGoodPrice.",
      },
      words: EVENT.price,
      summary: `${collSym(coords)} price at this block. The US-dollar price the branch's PriceFeed contract held at the end of this block. A liquidation or a redemption updates that price before it acts, so this is the price the branch last used in the block. ${priceScaleSentence(coords)}`,
      contract: { name: pf.name, address: pf.address },
      via: `PriceFeed.lastGoodPrice() at the event's block, ÷10^${36 - pf.decimals}`,
      inputs: [
        {
          label: `${collSym(coords)} price`,
          kind: "chain",
          ...priceOperand(priceUsd, coords.priceExact, { note: gradeNote(coords, "lastGoodPrice, at block") }),
        },
        ...eventInputs(coords),
      ],
    };
  };

  // ── The operation decomposition (migs 165/166) ─────────────────────────────
  //
  // The V2 TroveManager logs the balance move broken into its causes, in
  // TroveOperation, alongside the TroveUpdated that carries the new totals.
  // Each of these is a decoded log param bar the accrued-interest residual.

  /** The protocol's upfront fee added to the debt by THIS act. */
  const upfrontFeeProv = (coords: LiquityForkCoords, vals: { fee: string }): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.fee,
    summary: `${terms.upfrontFee} added to the debt. A one-off fee ${cfg.protocolName} adds to a Trove's debt when it opens, borrows more or joins a batch (about a week of the branch's average interest), and when the owner changes the rate soon after the last change. Nothing is paid at the time; the fee becomes part of what the Trove owes.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · TroveOperation log · _debtIncreaseFromUpfrontFee · ÷10^18`,
    inputs: [
      {
        label: "upfront fee",
        value: opVal(vals.fee),
        kind: "chain",
        pclass: "emitted",
        note: `${cfg.stablecoin}, added to debt`,
      },
      ...eventInputs(coords),
    ],
  });

  /** Interest accrued into the debt since the Trove's last touch — the residual
   *  of the decomposition identity. */
  const accruedInterestProv = (
    coords: LiquityForkCoords,
    vals: {
      interest: string;
      debtDelta: string;
      fromOperation: string;
      fee: string;
      redist: string;
      batched?: boolean;
    },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "indexed",
    verify: txVerify(coords),
    words: vals.batched ? EVENT.interestAndFee : EVENT.interest,
    summary: `Interest accrued since the Trove's last change. The contract does not log this figure, but it logs every other reason the debt moved: the owner's borrowing or repayment, the upfront fee, and any share of a liquidated Trove's debt passed to this one. The interest is the change in debt minus those.${vals.batched ? " On a batched Trove the debt is its share of the batch's debt, so the figure also carries its share of the batch's management fee and of any fee the batch paid for an early rate change." : ""}`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · TroveUpdated Δ_debt − TroveOperation legs · ÷10^18`,
    formula: "debt change − borrower's move − upfront fee − redistribution",
    inputs: [
      {
        label: "debt change",
        value: opVal(vals.debtDelta),
        kind: "chain-derived",
        note: "after − before",
      },
      {
        label: "borrower's move",
        value: opVal(vals.fromOperation),
        kind: "chain",
        pclass: "emitted",
        note: "_debtChangeFromOperation",
      },
      {
        label: "upfront fee",
        value: opVal(vals.fee),
        kind: "chain",
        pclass: "emitted",
        note: "_debtIncreaseFromUpfrontFee",
      },
      {
        label: "redistribution",
        value: opVal(vals.redist),
        kind: "chain",
        pclass: "emitted",
        note: "_debtIncreaseFromRedist",
      },
      ...eventInputs(coords),
    ],
  });

  // ── The redemption act (migs 165/166) ──────────────────────────────────────

  /** The redemption fee the REDEEMER paid, which stays in this Trove. */
  const redemptionFeeKeptProv = (coords: LiquityForkCoords, vals: { fee: string }): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.redemptionFee,
    summary: `Redemption fee left in this Trove. The redeemer pays the fee in ${collSym(coords)}, and it stays in this Trove. The Trove gives up collateral worth the debt it sheds and keeps this fee on top.`,
    contract: redemptionContract(coords),
    via: `${streamVia()} · RedemptionFeePaidToTrove log · _ETHFee · ÷10^${collDecimals(coords)}`,
    inputs: [
      {
        label: "fee kept",
        value: opVal(vals.fee),
        kind: "chain",
        pclass: "emitted",
        note: `${collSym(coords)}, into this Trove`,
      },
      ...eventInputs(coords),
    ],
  });

  /** The branch-wide redemption this Trove was one slice of. */
  const redemptionActProv = (coords: LiquityForkCoords, vals: { actual: string; attempted: string }): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.redemptionWhole,
    summary: `The whole redemption on this branch. How much ${cfg.stablecoin} this redemption asked the branch to redeem, and how much the branch redeemed. A redemption takes from the branch's Troves in order of lowest interest rate, so this Trove's figures are one part of it.`,
    contract: redemptionContract(coords),
    via: `${streamVia()} · Redemption log · _actualBoldAmount / _attemptedBoldAmount · ÷10^18`,
    inputs: [
      {
        label: "redeemed",
        value: opVal(vals.actual),
        kind: "chain",
        pclass: "emitted",
        note: `${cfg.stablecoin}, branch-wide`,
      },
      {
        label: "attempted",
        value: opVal(vals.attempted),
        kind: "chain",
        pclass: "emitted",
        note: `${cfg.stablecoin} asked of this branch`,
      },
      ...eventInputs(coords),
    ],
  });

  /** The branch price EMITTED with the redemption (the Redemption log's _price). Distinct
   *  from atBlockPriceProv, which describes a price read back out of the
   *  PriceFeed afterwards — this one was never re-read, so its receipt must not
   *  claim an archive-node call the reader would fail to reproduce. */
  const emittedRedemptionPriceProv = (coords: LiquityForkCoords, priceUsd: number): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.redemptionPrice,
    summary: `${collSym(coords)} price for this redemption. The price the branch checked each Trove's collateral ratio against, logged with the redemption. The CollateralRegistry contract reads it from the branch's PriceFeed just before redeeming. The collateral paid out is priced at the redemption price, which a PriceFeed combining several sources can set above this one. ${priceScaleSentence(coords)}`,
    contract: redemptionContract(coords),
    via: `${streamVia()} · Redemption log · _price · ÷10^${36 - collDecimals(coords)}`,
    inputs: [
      {
        label: `${collSym(coords)} price`,
        kind: "chain",
        pclass: "emitted",
        ...priceOperand(priceUsd, coords.priceExact, { note: gradeNote(coords, "emitted with the redemption", true) }),
      },
      ...eventInputs(coords),
    ],
  });

  /** The seized-collateral leg — the whole trove's collateral × the at-block price. */
  const liqSeizedUsdProv = (coords: LiquityForkCoords, vals: { amount: string; priceUsd: number }): Provenance => ({
    kind: "chain-derived",
    pclass: "oracle",
    formula: "collateral × price at block",
    verify: txVerify(coords),
    words: EVENT.liquidatedUsd,
    summary: `Value of the liquidated collateral. The Trove's whole ${collSym(coords)} balance as the contract logged it at the Trove's previous change, times the branch's price at this block. ${cfg.protocolName} liquidates a Trove's whole balance. A share of an earlier liquidation passed to this Trove since that change is missing from the logged balance.`,
    contract: troveManagerContract(coords),
    via: "collateral × lastGoodPrice at block",
    inputs: [
      {
        label: "collateral",
        value: groupDigits(vals.amount),
        kind: "chain",
        note: `the trove's ${collSym(coords)} entering the event`,
      },
      {
        label: "price at block",
        kind: "chain",
        ...priceOperand(vals.priceUsd, coords.priceExact, { note: "PriceFeed.lastGoodPrice" }),
      },
      ...eventInputs(coords),
    ],
  });

  /** The cleared-debt leg — the stablecoin at $1. `fromOperation` says the
   *  amount is the liquidation's own TroveOperation figure (the whole debt,
   *  interest included) rather than the debt logged at the previous change. */
  const liqClearedFaceProv = (
    coords: LiquityForkCoords,
    vals: { amount: string; fromOperation?: boolean },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "emitted",
    rule: "Each unit of the cleared debt counts as $1, its redemption face value.",
    verify: txVerify(coords),
    words: vals.fromOperation ? EVENT.liquidatedDebt : EVENT.liquidatedDebtLogged,
    summary: vals.fromOperation
      ? `Value of the cleared debt. The ${cfg.stablecoin} debt the liquidation cleared, as its TroveOperation log records it (the whole debt, interest accrued since the Trove's previous change included), counted at $1 per ${cfg.stablecoin}. The contract's collateral-ratio check counts each ${cfg.stablecoin} as one dollar, and redemptions hold it to that value.`
      : `Value of the cleared debt. The Trove's whole ${cfg.stablecoin} debt as the contract logged it at the Trove's previous change, counted at $1 per ${cfg.stablecoin}. The contract's collateral-ratio check counts each ${cfg.stablecoin} as one dollar, and redemptions hold it to that value. Interest accrued since that change is missing from the logged debt.`,
    contract: troveManagerContract(coords),
    via: vals.fromOperation
      ? `${streamVia()} · TroveOperation log · _debtChangeFromOperation · at $1 per ${cfg.stablecoin}`
      : `debt at $1 per ${cfg.stablecoin}`,
    inputs: [
      {
        label: "debt cleared",
        value: groupDigits(vals.amount),
        kind: "chain",
        note: vals.fromOperation ? "_debtChangeFromOperation" : `the trove's ${cfg.stablecoin} entering the event`,
      },
      ...eventInputs(coords),
    ],
  });

  /** One leg of the branch's Liquidation log — the Stability Pool's share of
   *  the debt, the redistributed share, or the collateral surplus left for the
   *  owner. The log reports the transaction's totals; the read path attaches it
   *  only where the transaction liquidated this Trove alone. */
  const liquidationLegProv = (
    coords: LiquityForkCoords,
    vals: { leg: LiquityForkLiquidationLeg; amount: string },
  ): Provenance => {
    const legs = {
      collToPool: {
        words: EVENT.collToPool,
        param: "_collSentToSP",
        unit: collSym(coords),
        summary: `Collateral sent to the Stability Pool. What the pool's depositors received for the debt they absorbed; that debt plus the branch's pool liquidation penalty, at the branch's price.`,
      },
      collRedistributed: {
        words: EVENT.collRedistributed,
        param: "_collRedistributed",
        unit: collSym(coords),
        summary: `Collateral redistributed. What went with the redistributed debt to the branch's other Troves; that debt plus the branch's redistribution penalty, at the branch's price.`,
      },
      gasComp: {
        words: EVENT.gasComp,
        param: "_collGasCompensation",
        unit: collSym(coords),
        summary: `Gas compensation. The small part of the collateral paid to the liquidator.`,
      },
      offset: {
        words: EVENT.offset,
        param: "_debtOffsetBySP",
        unit: cfg.stablecoin,
        summary: `Debt the Stability Pool absorbed. The part of the liquidated debt the branch's Stability Pool deposits paid off, taking the matching collateral in exchange.`,
      },
      redistributed: {
        words: EVENT.redistributed,
        param: "_debtRedistributed",
        unit: cfg.stablecoin,
        summary: `Debt redistributed. The part of the liquidated debt the Stability Pool could not absorb, passed with its collateral to the branch's other Troves in proportion to their collateral.`,
      },
      surplus: {
        words: EVENT.surplus,
        param: "_collSurplus",
        unit: collSym(coords),
        summary: `Collateral surplus. The collateral left after the debt and the liquidation penalty were covered. The contract credits it to the Trove's owner in the branch's CollSurplusPool, where the owner can claim it.`,
      },
    }[vals.leg];
    return {
      kind: "chain",
      pclass: "emitted",
      verify: txVerify(coords),
      words: legs.words,
      summary: legs.summary,
      contract: troveManagerContract(coords),
      via: `${streamVia()} · Liquidation log · ${legs.param} · ÷10^${vals.leg === "offset" || vals.leg === "redistributed" ? 18 : collDecimals(coords)}`,
      inputs: [
        { label: legs.param, value: vals.amount, kind: "chain", pclass: "emitted", note: legs.unit },
        ...eventInputs(coords),
      ],
    };
  };

  /** The premium — seized ÷ cleared − 1 (the collateral ratio on the logged
   *  balances, less 100%). */
  const liqPremiumProv = (
    coords: LiquityForkCoords,
    vals: { seizedUsd: string; clearedUsd: string; mcrPct?: number },
  ): Provenance =>
    terms.ltv
      ? {
          // The docs state a Trove's risk as LTV (decision 0065): the debt
          // cleared over the collateral's value.
          kind: "chain-derived",
          pclass: "oracle",
          formula: "cleared debt ÷ collateral value",
          verify: txVerify(coords),
          words: EVENT.liquidatedRatio,
          summary: `LTV at liquidation. The debt the liquidation cleared, divided by the Trove's whole collateral at the branch's price, on the balances logged at its previous change. The contract gives the Stability Pool depositors (or, in a redistribution, the branch's other Troves) the debt plus the branch's liquidation penalty, pays the liquidator a small part of the collateral, and leaves anything above that for the owner to claim.${
            vals.mcrPct != null
              ? ` A Trove can be liquidated only above the branch's Max LTV of ${(10000 / vals.mcrPct).toFixed(2)}%, 1 ÷ its minimum collateral ratio of ${vals.mcrPct}%.`
              : ""
          }`,
          contract: troveManagerContract(coords),
          via: "cleared debt ÷ (collateral × price)",
          inputs: [
            { label: "cleared", value: vals.clearedUsd, kind: "chain", note: "debt at $1 face" },
            { label: "collateral value", value: vals.seizedUsd, kind: "chain", note: "collateral × price at block" },
            ...eventInputs(coords),
          ],
        }
      : {
          kind: "chain-derived",
          pclass: "oracle",
          formula: "collateral value ÷ cleared debt",
          verify: txVerify(coords),
          words: EVENT.liquidatedRatio,
          summary: `${terms.ratio} at liquidation. The Trove's whole collateral at the branch's price, divided by the debt the liquidation cleared, on the balances logged at its previous change. The contract gives the Stability Pool depositors (or, in a redistribution, the branch's other Troves) the debt plus the branch's liquidation penalty, pays the liquidator a small part of the collateral, and leaves anything above that for the owner to claim.${
            vals.mcrPct != null
              ? ` A Trove can be liquidated only below the branch's ${terms.limitText} of ${vals.mcrPct}%.`
              : ""
          }`,
          contract: troveManagerContract(coords),
          via: "collateral × price ÷ cleared debt",
          inputs: [
            { label: "collateral value", value: vals.seizedUsd, kind: "chain", note: "collateral × price at block" },
            { label: "cleared", value: vals.clearedUsd, kind: "chain", note: "debt at $1 face" },
            ...eventInputs(coords),
          ],
        };

  // ── Position card + economics tower: the Trove's latest logged state ───────

  const latestSource = (coords?: LiquityForkCoords) =>
    coords?.blockNumber != null ? { source: { block: coords.blockNumber } } : {};

  const positionCollateralProv = (coords?: LiquityForkCoords): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    words: TROVE.collateralLogged,
    summary: `Collateral the Trove holds. The full balance the contract logged at the Trove's latest change. The balance moves only when the Trove changes, apart from any share of a liquidated Trove's collateral, which is added at its next change.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · ${
      coords?.isBatched ? "latest BatchedTroveUpdated log" : "latest TroveUpdated log"
    } · coll · ÷10^${collDecimals(coords)}`,
    ...latestSource(coords),
  });

  // The batched arm claims the rate AS OF the trove's latest event, never
  // "currently": the manager can move the batch between this trove's events
  // (observed — two members of one batch list 3.60% and 0.50%), so only the
  // live lane may speak the current batch rate. An unbatched trove's rate
  // changes only via its own events, so its latest logged rate IS current.
  const positionRateProv = (coords?: LiquityForkCoords): Provenance =>
    coords?.isBatched
      ? {
          kind: "chain",
          pclass: "indexed",
          words: TROVE.rateLogged,
          summary: `Annual interest rate at the Trove's latest change. The rate of its batch, as the batch last logged it at or before that change. The ${terms.delegate} can change the batch's rate between this Trove's changes; the Trove's page reads the current rate. The contract stores a rate as a fraction with 18 decimal places, shown here as a percentage.`,
          contract: troveManagerContract(coords),
          via: `${streamVia()} · BatchUpdated log (this Trove's batch, latest at or before its last change) · _annualInterestRate · ÷10^16`,
          ...latestSource(coords),
        }
      : {
          kind: "chain",
          pclass: "emitted",
          words: TROVE.rate,
          summary: `Annual interest rate the Trove pays. The rate the contract logged at the Trove's latest change. Only a change to the Trove moves it. The contract stores a rate as a fraction with 18 decimal places, shown here as a percentage.`,
          contract: troveManagerContract(coords),
          via: `${streamVia()} · latest TroveUpdated log · annual_interest_rate · ÷10^16`,
          ...latestSource(coords),
        };

  // The indexed debt's class: an unbatched Trove's is TroveUpdated's `_debt`,
  // the latest log's field as decoded (rails-server mv_ebisu_positions, mig
  // 292; mv_asymmetry_positions, mig 073; mv_basedollar_positions, mig 163:
  // `debt` from the branch's trove_updated rows), so Emitted. A batched
  // Trove's is computed by the index, its batch debt shares ÷ the batch's
  // total shares × BatchUpdated's `_debt`, so Indexed.
  const positionDebtProv = (coords?: LiquityForkCoords): Provenance => ({
    kind: coords?.isBatched ? "chain-derived" : "chain",
    pclass: coords?.isBatched ? "indexed" : "emitted",
    words: TROVE.debtLogged,
    summary: coords?.isBatched
      ? `${cfg.stablecoin} debt at the Trove's latest change. ${batchDebtSentence("that change")} The batch's debt moves with interest and whenever any Trove in the batch changes, so this figure can be well behind the live debt; the Trove's page reads the live figure.`
      : `${cfg.stablecoin} debt at the Trove's latest change. The full debt the contract logged then. Interest accrues on it from that moment, so while the Trove is open it owes more than this.`,
    contract: troveManagerContract(coords),
    via: coords?.isBatched
      ? `${streamVia()} · latest BatchedTroveUpdated log · _batchDebtShares ÷ BatchUpdated _totalDebtShares × _debt`
      : `${streamVia()} · latest TroveUpdated log · debt · ÷10^18`,
    ...latestSource(coords),
  });

  // ── Closed / liquidated card: the life's highest recorded balances ─────────
  // A terminal Trove reads 0/0 on chain, so its card headlines what it held at
  // its height: max(coll_after) and max(debt_after) over the Trove's event
  // rows, each its own maximum.

  const peakCollateralProv = (coords?: LiquityForkCoords): Provenance => ({
    kind: "chain",
    pclass: "indexed",
    words: TROVE.peakCollateral,
    summary: `Highest collateral over the Trove's life. The largest balance the contract logged for it after any of its changes. The highest debt beside it can come from a different change.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · max(coll) over this Trove's TroveUpdated and BatchedTroveUpdated logs · ÷10^${collDecimals(coords)}`,
  });

  const peakDebtProv = (coords?: LiquityForkCoords): Provenance => ({
    kind: "chain",
    pclass: "indexed",
    words: TROVE.peakDebt,
    summary: `Highest ${cfg.stablecoin} debt over the Trove's life. The largest debt the contract logged for it after any of its changes; while it was in a batch, its shares of the batch's debt. The highest collateral beside it can come from a different change.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · max(debt) over this Trove's TroveUpdated and BatchedTroveUpdated logs · ÷10^18`,
  });

  // ── Economics tower: lifetime flow sums ────────────────────────────────────
  // Replayed from the Trove's signed deltas (lib/<fork>/economics.ts
  // replayLifetime): liquidation and redemption rows go to their own flows,
  // every other positive delta to deposited / borrowed and every negative one
  // to withdrawn / repaid. On the collateral side each figure is the act's
  // move, and a redistribution share is its own flow; on the debt side a
  // redistribution share, an upfront fee and applied interest ride the
  // positive deltas, and the stories say so.

  const flowStory = (flow: LiquityForkLifetimeFlow, c: string): string => {
    switch (flow) {
      case "deposited":
        return `${c} the owner added to the Trove: the opening deposit and every top-up`;
      case "withdrawn":
        return `${c} the owner took out, closing the Trove included`;
      case "borrowed":
        return `${cfg.stablecoin} added to the Trove's debt at its changes: new borrowing, upfront fees, interest added when a change touched the Trove, and any share of a liquidated Trove's debt passed to it`;
      case "repaid":
        return `${cfg.stablecoin} the owner repaid, closing the Trove included`;
      case "liquidated collateral":
        return `${c} taken when the Trove was liquidated`;
      case "liquidated debt":
        return `${cfg.stablecoin} debt cleared when the Trove was liquidated`;
      case "redeemed collateral":
        return `${c} paid out to ${cfg.stablecoin} holders who redeemed against the Trove`;
      case "redeemed debt":
        return `${cfg.stablecoin} debt paid off by redemptions`;
      case "redistribution gains":
        return `${c} passed to the Trove from liquidated Troves whose debt the Stability Pool could not cover`;
    }
  };

  const DEBT_FLOWS: ReadonlySet<LiquityForkLifetimeFlow> = new Set([
    "borrowed",
    "repaid",
    "liquidated debt",
    "redeemed debt",
  ]);

  /** `debtNet`, on a debt flow: how many of the events it counted had no
   *  TroveOperation (forkDebtMove's fallback), and whether they are only the
   *  events on a windowed page. */
  const lifetimeFlowProv = (
    flow: LiquityForkLifetimeFlow,
    coords?: LiquityForkCoords,
    debtNet?: { count: number; windowed?: boolean },
  ): Provenance => {
    const debt = DEBT_FLOWS.has(flow);
    const netCount = debt ? (debtNet?.count ?? 0) : 0;
    const netClause = forkDebtNetClause(netCount, debtNet?.windowed ? "this page's events" : "these events");
    if (flow === "redistribution gains") {
      return {
        kind: "chain-derived",
        pclass: "indexed",
        summary: `Lifetime ${flow}. ${flowStory(flow, collSym(coords))}, added up over the Trove's changes. Each change counts the collateral its TroveOperation log says a redistribution added in that event. The figure shows only when all the flows add up to the Trove's latest balances.`,
        contract: troveManagerContract(coords),
        via: `${streamVia()} · Σ TroveOperation _collIncreaseFromRedist · ÷10^${collDecimals(coords)}`,
        rule: "collIncreaseFromRedist of each of the Trove's changes, added up",
      };
    }
    return {
      kind: "chain-derived",
      pclass: "indexed",
      summary: `Lifetime ${flow}. ${flowStory(flow, collSym(coords))}, added up over the Trove's changes. ${
        !debt
          ? "Each change counts the balance after it minus the balance before, less any collateral a redistribution added in the same event"
          : flow === "borrowed"
            ? "Each change counts the debt its TroveOperation log says the act drew (debtFromOperation), plus the rest of the change in debt: the balance after minus the balance before, less the act's move. While the Trove was in a batch, its debt is its shares of the batch's debt"
            : "Each change counts the debt its TroveOperation log says the act moved (debtFromOperation)"
      }.${netClause ? ` ${netClause}` : ""} The figure shows only when all the flows add up to the Trove's latest balances.`,
      contract: troveManagerContract(coords),
      via: `${streamVia()} · ${
        !debt
          ? "Σ TroveUpdated deltas"
          : flow === "borrowed"
            ? "Σ TroveOperation _debtChangeFromOperation + TroveUpdated deltas"
            : netCount > 0
              ? "Σ TroveOperation _debtChangeFromOperation, else TroveUpdated deltas"
              : "Σ TroveOperation _debtChangeFromOperation"
      } (${flow}) · ÷10^${debt ? 18 : collDecimals(coords)}`,
      rule: !debt
        ? "after − before − collIncreaseFromRedist of each of this flow's events, added up"
        : `${
            netCount > 0 ? "debtFromOperation, or after − before where no TroveOperation matched," : "debtFromOperation"
          } of each of this flow's events, added up${
            flow === "borrowed" ? ", and after − before − debtFromOperation of each of the Trove's changes" : ""
          }`,
    };
  };

  // ── Event header + detail: the rate AT THIS event (historic, not "current") ──
  // Distinct from positionRateProv, which says the Trove "pays" — a POSITION
  // claim that would be false on a historic row. `origin` is this event's
  // annualInterestRate envelope; the detail stat passes it for the scaling
  // sentence, the header pill (an echo) need not.
  const rateAtEventProv = (coords?: LiquityForkCoords, origin?: OriginEnvelope | null): Provenance => {
    const scaling = scalingOf(origin, "rate");
    return {
      kind: "chain",
      pclass: coords?.isBatched ? "indexed" : "emitted",
      verify: txVerify(coords),
      words: EVENT.rate,
      summary: `Annual interest rate at this event. ${
        coords?.isBatched
          ? `the rate of this Trove's batch, as the batch last logged it at or before this event. The ${terms.delegate} sets it for every Trove in the batch.`
          : "the rate the contract logged for the Trove at this event."
      }${scaling ? "" : " The contract stores a rate as a fraction with 18 decimal places, shown here as a percentage."}`,
      contract: troveManagerContract(coords),
      via: origin
        ? `${streamVia()} · ${originSeg(origin, "")}`
        : coords?.isBatched
          ? `${streamVia()} · BatchUpdated log (this Trove's batch) · annual_interest_rate · ÷10^16`
          : `${streamVia()} · TroveUpdated log · annual_interest_rate · ÷10^16`,
      scaling,
      inputs: eventInputs(coords),
    };
  };

  // ── The opened card's valued figures (the Liquity V2 grid's four cells) ────
  //
  // Every one is arithmetic over two things the card already states: a logged
  // balance and the branch price at the block (atBlockPriceProv). A row whose
  // block the filler has not priced carries none of them.

  const priceInput = (coords: LiquityForkCoords, priceUsd: number): ProvInput => ({
    label: `${collSym(coords)} price`,
    kind: "chain",
    pclass: "oracle",
    ...priceOperand(priceUsd, coords.priceExact, { note: "PriceFeed.lastGoodPrice at this block" }),
  });

  /** The collateral valued at the branch price at the block. */
  const collUsdProv = (
    coords: LiquityForkCoords,
    vals: { coll: string; priceUsd: number; which: "before" | "after" },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "oracle",
    words: vals.which === "after" ? EVENT.heldUsd : EVENT.heldUsdBefore,
    summary: `Collateral value ${vals.which} this event in US dollars. The collateral ${vals.which} the event, times the price the branch's PriceFeed held for ${collSym(coords)} at this block.`,
    contract: cfg.priceFeedContract(coords.collateralType),
    formula: "collateral × price",
    inputs: [
      { label: "collateral", value: opVal(vals.coll), kind: "chain", pclass: "emitted", note: vals.which },
      priceInput(coords, vals.priceUsd),
      ...eventInputs(coords),
    ],
  });

  /** The Trove's collateral ratio at the branch price at the block. The before
   *  side is the previous balances at THIS block's price, so the two sides
   *  differ only by what the event moved. */
  const collRatioProv = (
    coords: LiquityForkCoords,
    vals: { coll: string; debt: string; priceUsd: number; which: "before" | "after" },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "oracle",
    words: vals.which === "after" ? EVENT.ratio : EVENT.ratioBefore,
    summary: terms.ltv
      ? vals.which === "after"
        ? `LTV after this event. The debt divided by the collateral's dollar value at the branch price for this block.`
        : `LTV before this event. The Trove's previous debt and collateral, valued at the same price as the LTV after, so the two differ only by what this event moved.`
      : vals.which === "after"
        ? `${terms.ratio} after this event. The collateral's dollar value at the branch price for this block, divided by the debt.`
        : `${terms.ratio} before this event. The Trove's previous collateral and debt, valued at the same price as the ratio after, so the two differ only by what this event moved.`,
    contract: cfg.priceFeedContract(coords.collateralType),
    formula: terms.ltv ? "debt ÷ (collateral × price) × 100" : "collateral × price ÷ debt × 100",
    inputs: [
      { label: "collateral", value: opVal(vals.coll), kind: "chain", pclass: "emitted", note: vals.which },
      priceInput(coords, vals.priceUsd),
      { label: "debt", value: opVal(vals.debt), kind: "chain", note: `${cfg.stablecoin}, ${vals.which}` },
      ...eventInputs(coords),
    ],
  });

  /** The rate the Trove paid before this event. */
  const rateBeforeProv = (coords: LiquityForkCoords, vals: { rate: string; batchRow?: boolean }): Provenance => ({
    kind: "chain",
    pclass: vals.batchRow ? "emitted" : "indexed",
    words: EVENT.rateBefore,
    summary: vals.batchRow
      ? `Annual interest rate before this change. The rate the batch logged on its previous update.`
      : `Annual interest rate before this event. The rate the contract logged for the Trove at its previous change.`,
    contract: troveManagerContract(coords),
    via: vals.batchRow
      ? `${streamVia()} · the batch's previous BatchUpdated log · _annualInterestRate · ÷10^16`
      : `${streamVia()} · the previous event's rate · ÷10^16`,
    inputs: [
      { label: "rate before", value: `${vals.rate}%`, kind: "chain", pclass: "emitted" },
      ...eventInputs(coords),
    ],
  });

  /** A year's interest at the rate after this event, on the debt after it. */
  const costPerYearProv = (coords: LiquityForkCoords, vals: { debt: string; rate: string }): Provenance => ({
    kind: "derived",
    words: EVENT.yearlyInterest,
    summary: `Interest cost per year. The debt after this event times the annual rate after it. A year's interest at this rate; the rate can change.`,
    formula: "debt × rate ÷ 100",
    inputs: [
      { label: "debt", value: opVal(vals.debt), kind: "chain", note: `${cfg.stablecoin}, after` },
      { label: "rate", value: `${vals.rate}%`, kind: "chain", note: "after" },
    ],
  });

  // ── A batch manager's change (server mig 342) ──────────────────────────────
  // The batch logs one BatchUpdated for all its members; a member's share is
  // its batch debt shares over the batch's total, the division the
  // TroveManager makes for its debt.

  const shareInputs = (vals: { shares?: string; totalShares: string }): ProvInput[] => [
    {
      label: "Trove shares",
      value: opVal(vals.shares),
      kind: "chain",
      pclass: "emitted",
      note: "BatchedTroveUpdated._batchDebtShares at the Trove's last change",
    },
    {
      label: "total shares",
      value: opVal(vals.totalShares),
      kind: "chain",
      pclass: "emitted",
      note: "BatchUpdated._totalDebtShares",
    },
  ];

  /** The Trove's debt at the batch's change. */
  const batchDebtShareProv = (
    coords: LiquityForkCoords,
    vals: { debt?: string; batchDebt: string; shares?: string; totalShares: string },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.owedInBatch,
    summary: `The Trove's debt at this change. Its share of the batch's debt, which the batch logged with this change, interest and management fee included.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · BatchUpdated log · _debt × shares ÷ _totalDebtShares · ÷10^18`,
    formula: "batch debt × Trove shares ÷ total shares",
    inputs: [
      {
        label: "batch debt",
        value: opVal(vals.batchDebt),
        kind: "chain",
        pclass: "emitted",
        note: "BatchUpdated._debt",
      },
      ...shareInputs(vals),
      ...eventInputs(coords),
    ],
  });

  /** The Trove's share of a premature-adjustment fee the batch paid. */
  const batchFeeShareProv = (
    coords: LiquityForkCoords,
    vals: { fee?: string; batchFee: string; shares?: string; totalShares: string },
  ): Provenance => ({
    kind: "chain-derived",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.feeInBatch,
    summary: `Premature-adjustment fee this Trove carried. The ${terms.delegate} changed the rate inside the protocol's cooldown after its last change, so ${cfg.protocolName} added a fee to the batch's debt. Each member Trove carries it in proportion to its shares of the batch.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · BatchUpdated log · _debtIncreaseFromUpfrontFee × shares ÷ _totalDebtShares · ÷10^18`,
    formula: "batch fee × Trove shares ÷ total shares",
    inputs: [
      {
        label: "batch fee",
        value: opVal(vals.batchFee),
        kind: "chain",
        pclass: "emitted",
        note: "BatchUpdated._debtIncreaseFromUpfrontFee",
      },
      ...shareInputs(vals),
      ...eventInputs(coords),
    ],
  });

  // ── Event header: the interest-batch manager AT THIS event ─────────────────
  // A param of the Trove's BatchedTroveUpdated at this event — a claim about
  // THIS row, not a lookup of who manages the Trove today.
  const batchManagerProv = (coords: LiquityForkCoords | undefined, address: string): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: EVENT.delegate,
    summary: `${Delegate} at this event. The address the owner handed control of the Trove's interest rate to, logged with the Trove's change. A Trove in a batch pays the rate its manager sets for the whole batch, plus the manager's annual fee. The manager cannot move the Trove's collateral or debt.`,
    contract: troveManagerContract(coords),
    via: `${streamVia()} · BatchedTroveUpdated log · _interestBatchManager`,
    inputs: [
      { label: "manager", value: address, kind: "chain", pclass: "emitted", note: `${terms.delegate} at this event` },
      ...eventInputs(coords),
    ],
  });

  // ── A transfer row's counterparty: the TroveNFT's Transfer log ────────────
  const transferPartyProv = (dir: "to" | "from", coords?: LiquityForkCoords): Provenance => ({
    kind: "chain",
    pclass: "emitted",
    verify: txVerify(coords),
    words: dir === "to" ? EVENT.passedTo : EVENT.cameFrom,
    summary:
      dir === "to"
        ? `The account the Trove passed to, named as the receiver in the TroveNFT's Transfer log. Holding the NFT is holding the Trove; no collateral or ${cfg.stablecoin} moved.`
        : `The account the Trove came from, named as the sender in the TroveNFT's Transfer log. Holding the NFT is holding the Trove; no collateral or ${cfg.stablecoin} moved.`,
    contract: { name: "TroveNFT" },
    via: `captured ${cfg.protocolName} TroveNFT transfers (${cfg.tablePrefix}_trove_nft_transfer_*) · Transfer.${dir}`,
    inputs: eventInputs(coords),
  });

  return {
    collDeltaProv,
    debtDeltaProv,
    transferPartyProv,
    collAfterProv,
    debtAfterProv,
    collBeforeProv,
    debtBeforeProv,
    atBlockPriceProv,
    upfrontFeeProv,
    accruedInterestProv,
    redemptionFeeKeptProv,
    redemptionActProv,
    emittedRedemptionPriceProv,
    liqSeizedUsdProv,
    liqClearedFaceProv,
    liqPremiumProv,
    liquidationLegProv,
    redistProv,
    positionCollateralProv,
    positionDebtProv,
    positionRateProv,
    peakCollateralProv,
    peakDebtProv,
    rateAtEventProv,
    batchManagerProv,
    lifetimeFlowProv,
    collUsdProv,
    collRatioProv,
    rateBeforeProv,
    costPerYearProv,
    batchDebtShareProv,
    batchFeeShareProv,
  };
}

/** The forensics slice of the vocabulary — what the shared liquidation-
 *  forensics builder needs from a fork's instantiation. */
export type LiquityForkForensicsVocab = Pick<
  ReturnType<typeof makeLiquityForkVocabulary>,
  "atBlockPriceProv" | "liqSeizedUsdProv" | "liqClearedFaceProv" | "liqPremiumProv"
>;
