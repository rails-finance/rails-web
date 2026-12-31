// Concrete-coordinate primitives for the Liquity V2 Trove view — the Liquity
// analogue of Aave's position-provenance helpers. The Trove cards build their
// `<Prov>` objects inline (TroveManager contract, before/after state, derived
// CR), but the figures that come straight off an event log were naming only a
// Solidity field — never WHICH delivery (rails-server index vs live Etherscan
// getLogs) carried that log, nor the concrete tx / block the value sits at.
//
// These builders supply that missing specificity, the same way the Aave dock
// got it: a delivery phrase + via, and copyable block / tx / asset chips
// threaded from the event.

import type { TroveLiquidationSplit } from "@/lib/shared/trove-liquidation";
import { approximateReceipt } from "@/lib/shared/figure-receipt";
import { gasWorking } from "@/lib/shared/gas-working";
import { V2_EVENT_NOTES } from "@/lib/liquity-v2/event-notes";
import { liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import type { Provenance, ProvInput, ProvScaling, ProvVerify } from "@/components/shared/provenance";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import type { OriginEnvelope } from "@/lib/shared/types/event-shape";
import { DIFFERENCE_NOTE, exactAbs, formatExact, formatUnitsExact } from "@/lib/utils/format";
import {
  exactCollAfter,
  exactCollRedist,
  exactDebtAfter,
  exactDebtBefore,
  exactDebtRedist,
} from "@/lib/liquity/utils/interest-calculator";
import { REDIST_FLOOR } from "@/lib/liquity/trove-ops";
import { explorerUrl, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { gasEscrowReceipt, LIQUIDATION_RESERVE_TERMS, type LiquityGasEscrow } from "@/lib/shared/liquity-gas-escrow";
import { printCount } from "@/lib/shared/plural";

const INDEX_VIA = "rails-server index of decoded Liquity V2 logs";

export const streamVia = () => INDEX_VIA;

/** The concrete on-chain coordinates of an event-level value — the tx + block
 *  it was emitted at, and the token it concerns. Threaded from the event so the
 *  dock can show (and copy) the specific facts behind a number rather than a
 *  boilerplate sentence. Every field is optional. */
export interface EventCoords {
  txHash?: string;
  blockNumber?: number;
  /** The token this value concerns (collateral symbol or "BOLD"). */
  asset?: string;
}

/** Build the copyable input chips (asset / block / tx) for an event-level prov,
 *  optionally appended after any figure-specific inputs the caller already has. */
export function eventInputs(coords: EventCoords | undefined, extra: ProvInput[] = []): ProvInput[] {
  const inputs = [...extra];
  if (!coords) return inputs;
  if (coords.asset) inputs.push({ label: "asset", value: coords.asset, kind: "chain" });
  if (coords.blockNumber != null)
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  if (coords.txHash)
    inputs.push({
      label: "tx",
      value: coords.txHash,
      kind: "chain",
      note: "indexed log",
    });
  return inputs;
}

/** Log-anatomy via segment: `_field: <raw>` when the index delivered the
 *  log's raw integer, plain `_field` until it does. The raw string is passed
 *  through untouched — it IS the chain value; never reconstruct it from the
 *  rounded float. */
export const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** Log-anatomy via segments driven by the backend's origin envelope — the
 *  pipeline's own {event, param, raw, scale}, stamped in rails-server beside
 *  the SQL column selections. The envelope is AUTHORITATIVE when delivered:
 *  it is truthful per row where a hand-written string can't be (a batched
 *  row's collateral names BatchedTroveUpdated; the vocabulary could only
 *  claim the regular arm). The fallback declaration renders for older api
 *  responses that predate envelopes. `prior` prefixes "previous" for
 *  before-state values — the envelope names the log, not which instance;
 *  that is the section's own meaning. */
export function originSeg(
  o: OriginEnvelope | null | undefined,
  fb: { event: string; param: string; scale: number; raw?: string | null },
  prior = false,
): string {
  const prefix = prior ? "previous " : "";
  if (!o) return `${prefix}${fb.event} log · ${fieldSeg(fb.param, fb.raw)} · ÷10^${fb.scale}`;
  return `${prefix}${o.event} log · ${fieldSeg(o.param, o.raw ?? fb.raw)} · ÷10^${o.scale}`;
}

/** The receipt's plain scaling sentence for the same field originSeg names —
 *  the raw and the power of ten from the envelope when delivered, else the
 *  fallback declaration. No raw, no sentence. */
export function scalingOf(
  o: OriginEnvelope | null | undefined,
  fb: { scale: number; raw?: string | null },
  unit: { token: string } | "rate",
): ProvScaling | undefined {
  const raw = o?.raw ?? fb.raw;
  if (raw == null || raw === "") return undefined;
  const places = o?.scale ?? fb.scale;
  return unit === "rate"
    ? { raw, places, why: "Liquity writes a rate as a fraction with 18 decimal places, where 1 means 100%", unit: "%" }
    : { raw, places, why: `${unit.token} amounts have ${places} decimal places` };
}

/** The via segments for a value summed from several log fields, each part's
 *  name/raw preferring its origin envelope; a secondary part only where its
 *  raw is present and nonzero. All parts share the primary's event and scale. */
export function originSumSeg(
  primary: { o?: OriginEnvelope | null; f: string; raw?: string | null },
  rest: Array<{ o?: OriginEnvelope | null; f: string; raw?: string | null }>,
  fb: { event: string; scale: number },
): string {
  const seg = (p: { o?: OriginEnvelope | null; f: string; raw?: string | null }) =>
    fieldSeg(p.o?.param ?? p.f, p.o?.raw ?? p.raw);
  const parts = [seg(primary)];
  for (const r of rest) {
    const raw = r.o?.raw ?? r.raw;
    if (raw != null && raw !== "" && !/^-?0$/.test(raw)) parts.push(seg(r));
  }
  return `${primary.o?.event ?? fb.event} log · ${parts.join(" + ")} · ÷10^${primary.o?.scale ?? fb.scale}`;
}

// ── The event's change receipts ──────────────────────────────────────────────
// The header's collateral/debt change values are the card's canonical "what
// moved" receipts. They're built HERE — not inline in the header — because the
// same figure re-renders elsewhere on the card (the spine flanking value, the
// detail's delta toggle), and those instances echo into the same receipt (same
// info/value/symbol key) so the locator pulse reaches every rendering. One
// builder = one identity; a drifting copy would silently split the receipt.

/** V2 TroveManager per branch — the contract these chain deltas come from.
 *  Keyed by lowercased collateral symbol. */
export const TROVE_MANAGER: Record<string, string> = {
  weth: "0x7bcb64b2c9206a5b699ed43363f6f98d4776cf5a",
  wsteth: "0xa2895d6a3bf110561dfe4b71ca539d84e1928b22",
  reth: "0xb2b2abeb5c357a234363ff5d180912d319e3e19e",
};

export interface ChangeProv {
  /** The signed change (operation + redistribution [+ fee for debt], or the
   *  after − before fallback when the TroveOperation log is absent). Callers
   *  decide sign/magnitude display; the receipt's exact is the magnitude. */
  change: number;
  info: Provenance;
  /** The exact figure — every decimal the pipeline delivered, no re-rounding. */
  value: string;
  symbol: string;
}

/** A single figure's receipt identity — the vocabulary plus the exact value
 *  string. The primary rendering passes BOTH to `<Prov>`; every other
 *  rendering of the same figure echoes with the same pair, so the receipt
 *  key (label|value|symbol) matches even when the two surfaces round to
 *  different display precisions. */
export interface FigureProv {
  info: Provenance;
  /** The exact figure — every decimal the pipeline delivered, no re-rounding. */
  value: string;
}

const changeVerify = (coords?: EventCoords): ProvVerify | undefined =>
  coords?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(MAINNET_CHAIN_ID, "tx-logs", coords.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;

/** The Trove's recorded annual interest rate AFTER this event. The detail
 *  grid's Interest Rate metric is the receipt's primary; the header's rate
 *  pills (RatePill / DelegateRatePill) echo it — the shared exact value keeps
 *  the receipt key stable whatever precision each surface renders. */
export function rateAfterProv(ctx: LiquityContext, coords?: EventCoords): FigureProv | undefined {
  const { stateAfter } = ctx;
  if (!stateAfter) return undefined;
  return {
    value: formatExact(stateAfter.annualInterestRate),
    info: {
      kind: "chain",
      pclass: "emitted",
      verify: changeVerify(coords),
      words: V2_EVENT_NOTES.rateAfter,
      summary:
        "Annual interest rate after this event — the rate the contract logged for the Trove at this event. The Trove pays interest at this rate until it next changes.",
      contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
      via: `${streamVia()} · ${originSeg(stateAfter.origin?.annualInterestRate, {
        event: "TroveUpdated",
        param: "_annualInterestRate",
        scale: 16,
        raw: stateAfter.raw?.annualInterestRate,
      })}`,
      scaling: scalingOf(
        stateAfter.origin?.annualInterestRate,
        { scale: 16, raw: stateAfter.raw?.annualInterestRate },
        "rate",
      ),
      inputs: eventInputs(coords),
    },
  };
}

/** The upfront fee this operation charged — emitted on the TroveOperation log
 *  and already included in the Trove's recorded debt after the event (the
 *  detail's "N fee" sub-line). */
export function upfrontFeeProv(
  ctx: LiquityContext,
  coords?: EventCoords,
  batchUpfront?: number,
): FigureProv | undefined {
  // A batch manager's rate change logs no fee per Trove: the fee is the rest
  // of the debt's move (`batchRateDebtMove`).
  if (ctx.operation === "setBatchManagerAnnualInterestRate" && batchUpfront != null && batchUpfront > 0) {
    const debtSym = ctx.assetType ?? "BOLD";
    return {
      value: formatExact(batchUpfront),
      info: {
        kind: "chain-derived",
        verify: changeVerify(coords),
        words: V2_EVENT_NOTES.fee,
        summary: `Upfront Borrowing Fee (${debtSym}) charged by this rate change — the delegate changed the batch's rate within 7 days of its previous change, so the protocol added a one-off fee to every Trove in the batch. No log states it per trove: it is the rest of the debt's move once the interest and management fee since the previous event are taken out. ${DIFFERENCE_NOTE}`,
        formula: "debt after − debt before − interest − management fee",
        inputs: eventInputs({ ...coords, asset: debtSym }),
      },
    };
  }
  const { troveOperation } = ctx;
  const fee = troveOperation?.debtIncreaseFromUpfrontFee ?? 0;
  if (!troveOperation || fee <= 0) return undefined;
  const debtSym = ctx.assetType ?? "BOLD";
  return {
    value: rawSum([troveOperation.raw?.debtIncreaseFromUpfrontFee]) ?? formatExact(fee),
    info: {
      kind: "chain",
      pclass: "emitted",
      verify: changeVerify(coords),
      words: V2_EVENT_NOTES.fee,
      summary: `Upfront Borrowing Fee (${debtSym}) charged by this operation — a one-off borrowing fee added to the Trove's debt.`,
      contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
      via: `${streamVia()} · ${originSeg(troveOperation.origin?.debtIncreaseFromUpfrontFee, {
        event: "TroveOperation",
        param: "_debtIncreaseFromUpfrontFee",
        scale: 18,
        raw: troveOperation.raw?.debtIncreaseFromUpfrontFee,
      })}`,
      scaling: scalingOf(
        troveOperation.origin?.debtIncreaseFromUpfrontFee,
        { scale: 18, raw: troveOperation.raw?.debtIncreaseFromUpfrontFee },
        { token: debtSym },
      ),
      inputs: eventInputs({ ...coords, asset: debtSym }),
    },
  };
}

/** The historic collateral-price pill — the on-chain oracle value at this
 *  event's block: the indexer reads the Chainlink market feeds and the LST's
 *  canonical exchange rate at the event block and applies Liquity's own
 *  PriceFeed MIN/MAX rules. Every leaf is on-chain, so the price is
 *  chain-derived, not an off-chain quote. */
export function eventPriceProv(ctx: LiquityContext, coords?: EventCoords): FigureProv | undefined {
  const price = ctx.collateralPrice ?? 0;
  if (price <= 0) return undefined;
  const collSym = ctx.collateralType ?? "collateral";
  return {
    value: formatExact(price),
    info: {
      kind: "chain-derived",
      pclass: "oracle",
      words: V2_EVENT_NOTES.price,
      summary: `${collSym} price at this event — the price Liquity used at this block, from Chainlink's on-chain price feeds (and, for staked ETH, the token's exchange rate) combined by the rules in Liquity's PriceFeed contract.`,
      via: `${streamVia()} · ${liquityV2PriceNote(collSym)}, ${
        coords?.blockNumber != null
          ? `at block ${coords.blockNumber.toLocaleString("en-US")}`
          : "at a block this read does not name"
      }`,
      inputs: eventInputs({ ...coords, asset: collSym }),
    },
  };
}

/** The receipt for a redemption's profit or loss (the price row): the debt it
 *  cleared at its $1 face, less the collateral it took at Liquity's price at
 *  the block. */
export function redemptionPlProv(
  ctx: LiquityContext,
  r: { plHistoric: number; cleared: number; lost: number },
  coords?: EventCoords,
): FigureProv {
  const coll = ctx.collateralType ?? "collateral";
  const debt = ctx.assetType ?? "BOLD";
  return {
    value: formatExact(r.plHistoric),
    info: {
      kind: "derived",
      words: V2_EVENT_NOTES.redemptionNet,
      summary: `Profit or loss from this redemption. The ${debt} debt it cleared, at its $1 face, less the ${coll} it took, at Liquity's price at this block.`,
      formula: `debt cleared × $1 − ${coll} taken × price`,
      via: streamVia(),
      source: { block: coords?.blockNumber, txHash: coords?.txHash },
      inputs: eventInputs(coords, [
        { label: "debt cleared", value: `${formatExact(r.cleared)} ${debt}`, kind: "chain" },
        { label: "face", value: "$1", kind: "derived", definition: true, note: `${debt} redeems at $1` },
        { label: `${coll} taken`, value: `${formatExact(r.lost)} ${coll}`, kind: "chain" },
        {
          label: `${coll} price`,
          value: `$${formatExact(ctx.collateralPrice ?? 0)}`,
          kind: "chain-derived",
          pclass: "oracle",
          note: `${liquityV2PriceNote(coll)}, at this event's block`,
        },
      ]),
    },
  };
}

/** The receipt for the line under a redemption's price row: the collateral it
 *  took, at the latest block's price, against the debt it cleared. */
export function redemptionTodayProv(
  t: { usd: number; price: number; debtCleared: number; collTaken: number },
  coll: string,
  debt: string,
  coords?: EventCoords,
): FigureProv {
  return {
    value: formatExact(t.usd),
    info: {
      kind: "derived",
      words: V2_EVENT_NOTES.redemptionNetNow,
      summary: `Gain or loss at the latest block's price. The gap between the ${coll} this redemption took, at that price, and the ${debt} debt it cleared, at its $1 face.`,
      formula: `|debt cleared × $1 − ${coll} taken × ${coll} price|`,
      via: streamVia(),
      inputs: eventInputs(coords, [
        { label: "debt cleared", value: `${formatExact(t.debtCleared)} ${debt}`, kind: "chain" },
        { label: "face", value: "$1", kind: "derived", definition: true, note: `${debt} redeems at $1` },
        { label: `${coll} taken`, value: `${formatExact(t.collTaken)} ${coll}`, kind: "chain" },
        {
          label: `${coll} price`,
          value: `$${formatExact(t.price)}`,
          kind: "chain-derived",
          pclass: "oracle",
          note: "at the latest block",
        },
      ]),
    },
  };
}

/** The receipt for the collateral a redemption left in a Trove whose debt it
 *  cleared: the TroveUpdated log's `_coll`, the owner's to claim. */
export function claimableCollProv(ctx: LiquityContext, coords?: EventCoords): FigureProv {
  const coll = ctx.collateralType ?? "collateral";
  const after = ctx.stateAfter;
  const field = { event: "TroveUpdated", param: "_coll", scale: 18, raw: after?.raw?.coll };
  return {
    value: formatExact(exactCollAfter(ctx)),
    info: {
      kind: "chain",
      pclass: "emitted",
      verify: changeVerify(coords),
      words: V2_EVENT_NOTES.leftAfterRedemption,
      summary: `Collateral (${coll}) left in the Trove after this redemption cleared all its debt. The owner can claim it by closing the Trove.`,
      contract: { name: "TroveManager", address: TROVE_MANAGER[coll.toLowerCase()] },
      via: `${streamVia()} · ${originSeg(after?.origin?.coll, field)}`,
      scaling: scalingOf(after?.origin?.coll, field, { token: coll }),
      inputs: eventInputs({ ...coords, asset: coll }),
    },
  };
}

/** The receipt for the gas the owner paid (the price row's gas figure): the
 *  transaction's gas used times its effective gas price, in ETH, and in USD
 *  at ETH's price at the block. A no-change run's figure sums its
 *  transactions. */
export function eventGasProv(
  gas: { eth: number; usd: number; gasUsed?: number; gasPriceWei?: string; run?: number | null },
  coords?: EventCoords,
): Provenance {
  const run = gas.run != null && gas.run > 1;
  const working = gasWorking(gas);
  const info: Provenance = {
    kind: "chain-derived",
    pclass: "emitted",
    words: run ? V2_EVENT_NOTES.gasOfRun : V2_EVENT_NOTES.gas,
    summary: run
      ? `Gas across the ${printCount(gas.run)} transactions this row stands for — each one's gas used times its effective gas price, summed, in ETH and in USD at ETH's price at each block.`
      : "Gas for this transaction — the gas used times the effective gas price, in ETH, and in USD at ETH's price at the block.",
    formula: working.formula,
    via: `${streamVia()} · transaction receipt`,
    inputs: eventInputs(run ? undefined : coords, working.inputs),
  };
  return working.approximate ? approximateReceipt(info) : info;
}

/** A liquidated neighbour's redistribution that an adjust applied: the
 *  TroveOperation's `_debtIncreaseFromRedist` / `_collIncreaseFromRedist`.
 *  Null on every other operation and where neither leg moved. */
export function liquityRedistOnAdjust(ctx: LiquityContext): { debt: number; coll: number } | null {
  const op = ctx.troveOperation;
  if (ctx.operation !== "adjustTrove" || !op) return null;
  const debt = Math.max(0, exactDebtRedist(ctx));
  const coll = Math.max(0, exactCollRedist(ctx));
  return debt > REDIST_FLOOR || coll > REDIST_FLOOR ? { debt, coll } : null;
}

/** The receipt for one leg of a redistribution an adjust applied. */
export function redistArrivalProv(
  ctx: LiquityContext,
  leg: "debt" | "coll",
  coords?: EventCoords,
): ChangeProv | undefined {
  const arr = liquityRedistOnAdjust(ctx);
  const op = ctx.troveOperation;
  if (!arr || !op) return undefined;
  const sym = leg === "debt" ? (ctx.assetType ?? "BOLD") : (ctx.collateralType ?? "collateral");
  const change = leg === "debt" ? arr.debt : arr.coll;
  const f = leg === "debt" ? "_debtIncreaseFromRedist" : "_collIncreaseFromRedist";
  return {
    change,
    value:
      rawSum([leg === "debt" ? op.raw?.debtIncreaseFromRedist : op.raw?.collIncreaseFromRedist]) ?? formatExact(change),
    symbol: sym,
    info: {
      kind: "chain",
      verify: changeVerify(coords),
      words: leg === "debt" ? V2_EVENT_NOTES.owedPassed : V2_EVENT_NOTES.heldPassed,
      summary:
        leg === "debt"
          ? `Debt (${sym}) passed to this Trove from a liquidated Trove on the branch, applied at this event.`
          : `Collateral (${sym}) passed to this Trove with that debt, applied at this event.`,
      contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
      via: `${streamVia()} · ${originSumSeg(
        {
          o: leg === "debt" ? op.origin?.debtIncreaseFromRedist : op.origin?.collIncreaseFromRedist,
          f,
          raw: leg === "debt" ? op.raw?.debtIncreaseFromRedist : op.raw?.collIncreaseFromRedist,
        },
        [],
        { event: "TroveOperation", scale: 18 },
      )}`,
      inputs: eventInputs({ ...coords, asset: sym }),
    },
  };
}

/** The magnitude of a sum of the logs' 18-decimal integers, in every digit
 *  (`rest` −1 takes the others from the first); null where one is not held. */
function rawSum(parts: (string | null | undefined)[], rest: 1 | -1 = 1): string | null {
  if (!parts.every((p): p is string => p != null && /^-?\d+$/.test(p))) return null;
  const sum = parts.reduce((a, p, i) => (i > 0 && rest < 0 ? a - BigInt(p) : a + BigInt(p)), BigInt(0));
  return exactAbs(formatUnitsExact(sum.toString(), 18));
}

/** The header's collateral-change receipt identity. `opts.actOnly`: the
 *  operation's move alone, as the sheet's event row states it beside its
 *  Redistribution row. */
export function collChangeProv(
  ctx: LiquityContext,
  coords?: EventCoords,
  opts: { actOnly?: boolean } = {},
): ChangeProv | undefined {
  const { troveOperation, stateAfter, stateBefore } = ctx;
  if (!stateAfter || !stateBefore) return undefined;
  const collSym = ctx.collateralType ?? "collateral";
  // On an adjust, a redistribution the touch applied is its own figure
  // (redistArrivalProv), so the change is the owner's act.
  const actOnly = (opts.actOnly && troveOperation != null) || liquityRedistOnAdjust(ctx) != null;
  const change = troveOperation
    ? troveOperation.collChangeFromOperation + (actOnly ? 0 : troveOperation.collIncreaseFromRedist)
    : stateAfter.coll - stateBefore.coll;
  // The key is the log's integers summed where the index delivers them; the float where it does not.
  const raw = troveOperation?.raw;
  const parts = troveOperation
    ? [raw?.collChangeFromOperation, ...(actOnly ? [] : [raw?.collIncreaseFromRedist])]
    : [stateAfter.raw?.coll, stateBefore.raw?.coll];
  const exact = rawSum(parts, troveOperation ? 1 : -1);
  return {
    change,
    value: exact ?? formatExact(Math.abs(change)),
    symbol: collSym,
    info: {
      // The prose says what the value MEANS; the via line is the log anatomy —
      // linked log, field(s) with the raw integer when the index delivers it,
      // and the wei scaling. Neither repeats the other.
      kind: troveOperation ? "chain" : "chain-derived",
      verify: changeVerify(coords),
      words: V2_EVENT_NOTES.heldMoved,
      summary: troveOperation
        ? actOnly
          ? ctx.operation === "adjustTrove"
            ? `Collateral (${collSym}) the owner added or took out in this operation.`
            : `Collateral (${collSym}) this operation added or took out — the log's _collChangeFromOperation. A share of a liquidated Trove's collateral applied at the same event is stated apart.`
          : `Collateral (${collSym}) moved by this operation — the amount this operation added or took out, plus any share of a liquidated Trove's collateral passed to this Trove.`
        : `Collateral (${collSym}) moved by this operation — the balance the contract logged after this event, minus the balance it logged at the Trove's previous change.`,
      contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
      via: troveOperation
        ? `${streamVia()} · ${originSumSeg(
            {
              o: troveOperation.origin?.collChangeFromOperation,
              f: "_collChangeFromOperation",
              raw: troveOperation.raw?.collChangeFromOperation,
            },
            actOnly
              ? []
              : [
                  {
                    o: troveOperation.origin?.collIncreaseFromRedist,
                    f: "_collIncreaseFromRedist",
                    raw: troveOperation.raw?.collIncreaseFromRedist,
                  },
                ],
            { event: "TroveOperation", scale: 18 },
          )}`
        : `${streamVia()} · TroveUpdated log · Δ_coll · ÷10^18`,
      inputs: eventInputs({ ...coords, asset: collSym }),
    },
  };
}

/** The header's debt-change receipt identity. */
export function debtChangeProv(ctx: LiquityContext, coords?: EventCoords): ChangeProv | undefined {
  const { troveOperation, stateAfter, stateBefore } = ctx;
  if (!stateAfter || !stateBefore) return undefined;
  const debtSym = ctx.assetType ?? "BOLD";
  const actOnly = liquityRedistOnAdjust(ctx) != null;
  const change = troveOperation
    ? troveOperation.debtChangeFromOperation +
      (actOnly ? 0 : troveOperation.debtIncreaseFromRedist) +
      troveOperation.debtIncreaseFromUpfrontFee
    : exactDebtAfter(ctx) - exactDebtBefore(ctx);
  const raw = troveOperation?.raw;
  const exact = troveOperation
    ? rawSum([
        raw?.debtChangeFromOperation,
        ...(actOnly ? [] : [raw?.debtIncreaseFromRedist]),
        raw?.debtIncreaseFromUpfrontFee,
      ])
    : rawSum([stateAfter.raw?.debt, stateBefore.raw?.debt], -1);
  return {
    change,
    value: exact ?? formatExact(Math.abs(change)),
    symbol: debtSym,
    info: {
      kind: troveOperation ? "chain" : "chain-derived",
      verify: changeVerify(coords),
      words: troveOperation ? V2_EVENT_NOTES.owedMoved : V2_EVENT_NOTES.owedMovedLogged,
      summary: troveOperation
        ? actOnly
          ? `Debt (${debtSym}) change from the owner's act in this operation — the amount borrowed or repaid, plus any upfront fee.`
          : `Debt (${debtSym}) change from this operation — the amount borrowed or repaid, plus any share of a liquidated Trove's debt passed to this Trove and any upfront fee.`
        : `Debt (${debtSym}) change from this operation — the debt the contract logged after this event, minus the debt it logged at the Trove's previous change.`,
      contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
      via: troveOperation
        ? `${streamVia()} · ${originSumSeg(
            {
              o: troveOperation.origin?.debtChangeFromOperation,
              f: "_debtChangeFromOperation",
              raw: troveOperation.raw?.debtChangeFromOperation,
            },
            [
              ...(actOnly
                ? []
                : [
                    {
                      o: troveOperation.origin?.debtIncreaseFromRedist,
                      f: "_debtIncreaseFromRedist",
                      raw: troveOperation.raw?.debtIncreaseFromRedist,
                    },
                  ]),
              {
                o: troveOperation.origin?.debtIncreaseFromUpfrontFee,
                f: "_debtIncreaseFromUpfrontFee",
                raw: troveOperation.raw?.debtIncreaseFromUpfrontFee,
              },
            ],
            { event: "TroveOperation", scale: 18 },
          )}`
        : `${streamVia()} · TroveUpdated log · Δ_debt · ÷10^18`,
      inputs: eventInputs({ ...coords, asset: debtSym }),
    },
  };
}

// ── The gas compensation escrow ──────────────────────────────────────────────

/** ETH_GAS_COMPENSATION: the WETH every Trove sends to its branch's GasPool at
 *  its open, on every branch, returned at the close and paid to the liquidator
 *  at a liquidation (Liquity V2's Constants.sol; docs.liquity.org, "a
 *  liquidation reserve of 0.0375 ETH regardless of the chosen collateral").
 *  An open's WETH Transfer of 0.0375 to the GasPool is in its transaction's
 *  logs (0x46fb24cd…, log 0x32, read 18 Oct 2026). */
export const LIQUITY_V2_GAS_ESCROW: LiquityGasEscrow = {
  protocol: "Liquity V2",
  amount: 0.0375,
  symbol: "WETH",
  address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  source: "Constants.sol ETH_GAS_COMPENSATION",
  label: "0.0375 WETH",
  // The docs' name ("a liquidation reserve of 0.0375 ETH"; decision 0065).
  terms: LIQUIDATION_RESERVE_TERMS,
};

/** The escrow's receipt at an event: the constant, and the transaction whose
 *  WETH Transfer to or from the GasPool carries it. */
export const liquityGasEscrowProv = gasEscrowReceipt(LIQUITY_V2_GAS_ESCROW, MAINNET_CHAIN_ID);

/** A Trove transfer's counterparty: the `to` (or `from`) of the TroveNFT's
 *  Transfer log, the timeline head's "Transferred · to 0x…". */
export function transferPartyProv(dir: "to" | "from", coords?: EventCoords): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    verify: changeVerify(coords),
    words: dir === "to" ? V2_EVENT_NOTES.passedTo : V2_EVENT_NOTES.cameFrom,
    summary:
      dir === "to"
        ? "The account the Trove passed to — the receiver the TroveNFT's Transfer log names. Ownership of the Trove is the NFT; no collateral or BOLD moved."
        : "The account the Trove came from — the sender the TroveNFT's Transfer log names. Ownership of the Trove is the NFT; no collateral or BOLD moved.",
    contract: { name: "TroveNFT" },
    via: `${streamVia()} · Transfer.${dir}`,
    inputs: eventInputs(coords),
  };
}

/** What a liquidation took of the Trove's collateral (`liquityV2LiquidationSplit`),
 *  or all that left it where the surplus was not read. */
export function liquidationTakenProv(
  ctx: LiquityContext,
  split: TroveLiquidationSplit,
  coords?: EventCoords,
): Provenance | undefined {
  const moved = collChangeProv(ctx, coords, { actOnly: true })?.info;
  if (split.state === "whole") return moved;
  if (split.state === "unread") return moved && { ...moved, words: V2_EVENT_NOTES.liquidationLeftUnread };
  const coll = ctx.collateralType;
  return approximateReceipt({
    kind: "derived",
    verify: changeVerify(coords),
    words: V2_EVENT_NOTES.liquidationTaken,
    summary: `Collateral (${coll}) the liquidation took. The Trove's collateral less the surplus set aside for the owner.`,
    formula: "collateral − surplus",
    inputs: [
      {
        label: "collateral",
        value: `${formatExact(split.taken + split.surplus)} ${coll}`,
        kind: "chain",
        note: "all that left the Trove",
      },
      { label: "surplus", value: `${split.surplusExact} ${coll}`, kind: "chain", note: "Liquidation · _collSurplus" },
      ...eventInputs(coords),
    ],
  });
}

/** A liquidation's collateral surplus: what the liquidation left over the
 *  debt and the penalty, held for the owner to claim (the timeline head's
 *  "Liquidated · 0.42 ETH claimable"). */
export function liquidationSurplusProv(ctx: LiquityContext, coords?: EventCoords): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    verify: changeVerify(coords),
    words: V2_EVENT_NOTES.liquidationSurplus,
    summary: `Claimable collateral — the ${ctx.collateralType} the liquidation left over after covering the Trove's debt and penalty. The branch's CollSurplusPool holds it until the owner claims it.`,
    contract: { name: "TroveManager", address: TROVE_MANAGER[(ctx.collateralType ?? "").toLowerCase()] },
    via: `${streamVia()} · Liquidation · collSurplus`,
    inputs: eventInputs(coords),
  };
}
