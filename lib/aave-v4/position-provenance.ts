// Provenance vocabulary for the Aave V4 spoke view — the Aave analogue of
// Liquity's trove-state-origin helpers. The spoke detail page blends three
// kinds of source, and these builders name each one the same way wherever a
// figure surfaces (headline card, position explanation, event cards, Lifetime
// flows), so the receipts read consistently:
//
//   • ON-CHAIN VALUES  — live on-chain reads served by /api/aave-v4/spoke-position
//     (health factor, current per-asset supply/debt balances, liquidation
//     thresholds). What the spoke contract answers at the latest block:
//     getUserAccountData, getUserSuppliedAssets, getUserTotalDebt. V4 has no
//     Pool — the position lives on the spoke — so the receipts name the spoke.
//   • EMITTED — a value read from one decoded on-chain log: the moved
//     amount on the spoke's Supply/Withdraw/Borrow/Repay/LiquidationCall
//     events, or the hub's UpdateAsset drawnRate.
//   • REPLAYED — the running per-reserve balances, reconstructed as the signed
//     sum of the amounts the position's logs moved, in on-chain order.
//   • DERIVED — accumulations over the spoke's event stream (lifetime flows,
//     peaks, tx count, interest carry) and the position calculation over the per-asset
//     thresholds the spoke reports (borrowing power, liquidation price).
//     Computed in the browser.
//
// Receipt prose states ORIGIN, not custody (provenance-receipts-grammar §3):
// the summary says what the value means on chain, the via line owns the log
// anatomy (log name · field · scaling). "Read from the rails-server index" is
// custody — it survives only as the via line's leading segment, which the
// embedded receipt renderer drops.
//
// USD figures multiply a token amount by a resolved price, and the receipt
// names which price. Since server migration 314 (2026-09-22) every Aave V4
// price Rails states for a V4-listed asset — stored history and live read
// alike — is the spoke AaveOracle's `getReservePrice(reserveId)`, source
// `iaave-oracle`; DAI, rETH and cbETH, which no V4 spoke lists, stay on
// Chainlink (rails-ops reference/pricing.md, "Aave V4"). So an oracle-priced
// figure says "Aave's oracle", never "Chainlink", and a figure priced off
// chain says it came from a market feed.

import {
  AAVE_ACCOUNT_NOTES,
  AAVE_EVENT_NOTES,
  AAVE_POSITION_NOTES,
  principalNote,
} from "@/lib/aave-family/receipt-notes";
import { V4_EVENT_NOTES, V4_MARKET_NOTES, V4_POSITION_NOTES, v4BalanceNote } from "@/lib/aave-v4/receipt-notes";
import type { AaveV4BalancesAsOf } from "@/lib/aave-v4/last-balances";
import { allDigits } from "@/lib/shared/leg-rows";
import { interestRows } from "@/lib/shared/interest-rows";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { hubLabel } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";
import { factorText } from "@/lib/shared/format-compact";
import { formatExactDecimal } from "@/lib/utils/format";
import { amountText, priceText } from "@/lib/shared/shown-usd";
import { APY_FORMULA, COMPOUNDED, rateFraction, v4Apy } from "@/lib/aave-v4/rates";
import type { Provenance, ProvInput, ProvScaling, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import type { AaveV4PriceSource } from "@/lib/shared/types/protocols/aave-v4";
import type { OriginEnvelope } from "@/lib/shared/types/event-shape";
import { explorerUrl } from "@/lib/shared/chains";
import { chainIdForSpokeAddress } from "@/lib/aave-v4/spoke-meta";

// Both vias lead with the custody segment the embedded receipt drops
// (provenance.tsx), so every segment after it is origin and nothing is lost.
const SPOKE_POSITION_VIA = "GET /api/aave-v4/spoke-position · the spoke's read at the latest block";
const INDEX_VIA = "rails-server index of decoded Aave V4 logs";

/** The concrete on-chain coordinates of an event-level value — the spoke
 *  contract it was emitted by, the exact tx + block, and the reserve it
 *  concerns. Threaded from the event so the receipt can show (and link / copy)
 *  the specific facts behind a number rather than a boilerplate sentence. Every
 *  field is optional: a partial detail still enriches what it can. */
export interface EventProvDetail {
  spokeName?: string;
  spokeAddress?: string;
  txHash?: string;
  blockNumber?: number;
  /** The reserve token this value concerns (e.g. "USDC"). */
  asset?: string;
  /** The raw integer behind the value (ctx.raw.*) — the log's uint256 for
   *  an emitted field, the MV's integer sum for a replayed balance. Rendered
   *  on the via line; passed through untouched (it IS the chain value; never
   *  reconstruct it from the rounded float). */
  raw?: string | null;
  /** The backend's origin envelope for this value (ctx.origin.*) — the log,
   *  ABI param, raw integer, and divisor exponent, stamped in the transformer
   *  beside the SQL. When present it is AUTHORITATIVE: the via line renders
   *  from it instead of the caller's hand-written log/field strings (which
   *  stay as the fallback for pre-envelope API responses). */
  origin?: OriginEnvelope | null;
}

/** Log-anatomy via segment: `field: <raw>` when the index delivered the log's
 *  raw integer, plain `field` until it does (the Liquity fieldSeg pattern). */
const fieldSeg = (field: string, raw?: string | null): string =>
  raw != null && raw !== "" ? `${field}: ${raw}` : field;

/** The scaling sentence for a value that IS one delivered log field (receipts
 *  grammar §5): the envelope's untouched integer and the reserve's decimals.
 *  No envelope, no raw, no sentence — and never rebuilt from the scaled float.
 *  A replayed or summed figure carries none; its via states the sum. */
const scalingOf = (detail?: EventProvDetail): ProvScaling | undefined => {
  const o = detail?.origin;
  const raw = o?.raw ?? detail?.raw;
  if (!o || raw == null || raw === "") return undefined;
  const what = detail?.asset ? `${detail.asset} amounts` : "this reserve's amounts";
  return { raw, places: o.scale, why: `${what} have ${o.scale} decimal places` };
};

// Build the copyable input chips (block / tx / reserve) for an event-level prov.
function eventInputs(detail: EventProvDetail | undefined): ProvInput[] {
  if (!detail) return [];
  const inputs: ProvInput[] = [];
  if (detail.asset) inputs.push({ label: "reserve", value: detail.asset, kind: "chain" });
  if (detail.blockNumber != null)
    inputs.push({ label: "block", value: String(detail.blockNumber), kind: "chain", note: "event block" });
  if (detail.txHash)
    inputs.push({
      label: "tx",
      value: detail.txHash,
      kind: "chain",
      note: "indexed log",
    });
  return inputs;
}

// The emitting spoke as a clickable/copyable contract slot.
function spokeContract(detail?: EventProvDetail): Provenance["contract"] {
  if (!detail?.spokeAddress) return undefined;
  return { name: `Aave V4${detail.spokeName ? ` ${detail.spokeName}` : ""} spoke`, address: detail.spokeAddress };
}

// Emitted log fields carry third-party proof of their own: the tx's event logs.
// Point verify at Etherscan (a link-out, never a live read) when we have the tx.
function txVerify(detail?: EventProvDetail): ProvVerify | undefined {
  return detail?.txHash
    ? {
        kind: "etherscan",
        href: explorerUrl(chainIdForSpokeAddress(detail.spokeAddress), "tx-logs", detail.txHash),
        text: "Confirm in the tx event logs",
      }
    : undefined;
}

/** A live chain-state field (current balance, supply/debt total) read from
 *  Aave at the latest block via the spoke-position endpoint — a contract STATE
 *  read (`state`), not an emitted log field. */
export function chainTruthProv(what: string, side: "supply" | "debt"): Provenance {
  return {
    words: side === "supply" ? V4_POSITION_NOTES.supplied : V4_POSITION_NOTES.owed,
    kind: "chain",
    pclass: "state",
    summary: `${what} — what the spoke contract answers for this position at the latest block. It carries the interest accrued up to that block.`,
    contract: { name: "Aave V4 spoke" },
    via: `${SPOKE_POSITION_VIA} · spoke getUserSuppliedAssets / getUserTotalDebt`,
  };
}

/** A balance where the spoke was not read: what the position's last event
 *  states (lib/aave-v4/last-balances.ts). */
export function lastBalanceProv(
  what: string,
  side: "supply" | "debt",
  asOf: AaveV4BalancesAsOf | undefined,
): Provenance {
  const moved = side === "supply" ? V4_POSITION_NOTES.suppliedMoved : V4_POSITION_NOTES.owedMoved;
  if (!asOf) return accumProv(what, { formula: "in − out", words: moved });
  const at = `block ${asOf.block.toLocaleString("en-US")}`;
  return asOf.basis === "chain"
    ? {
        kind: "chain",
        pclass: "indexed",
        words: side === "supply" ? V4_POSITION_NOTES.suppliedThen : V4_POSITION_NOTES.owedThen,
        source: { block: asOf.block },
        summary: `${what} at ${at}, the position's last event. The spoke was not read, so interest since then is left out.`,
        contract: { name: "Aave V4 spoke" },
        via: "the position's shares after its last event, valued at the hub's state at that block",
      }
    : accumProv(`${what} at ${at}, the position's last event, with no interest in it`, {
        formula: "in − out",
        words: moved,
      });
}

/** A raw value read off one event log (the moved amount: suppliedAmount,
 *  drawnAmount, debtAmountRestored, …). `detail` carries the concrete
 *  coordinates (emitting spoke contract, tx, block, reserve) so the receipt
 *  shows the specific facts, not just a sentence. `log` names the emitted
 *  event ("Supply", "LiquidationCall") — the via line's anatomy, and the
 *  segment the Etherscan verify link rides. */
export function eventLogProv(
  what: string,
  field: string,
  detail: EventProvDetail | undefined,
  log: string | undefined,
  words: ReceiptNote,
): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  // Envelope authoritative: the backend stamped this value's log anatomy
  // (event · param · raw · ÷10^scale) beside its SQL, so render that. The
  // caller's hand-written log/field strings survive only as the fallback for
  // pre-envelope API responses.
  const o = detail?.origin;
  const via = o
    ? `${INDEX_VIA} · ${o.event} log · ${fieldSeg(o.param, o.raw ?? detail?.raw)} · ÷10^${o.scale}`
    : `${INDEX_VIA} · ${log ? `${log} log · ` : ""}${fieldSeg(field, detail?.raw)}`;
  return {
    kind: "chain",
    pclass: "emitted",
    words,
    verify: txVerify(detail),
    summary: `${what}${asset} — the amount this event moved, as the spoke wrote it into the log${
      detail?.blockNumber != null ? ` at block ${detail.blockNumber}` : ""
    }.`,
    contract: spokeContract(detail),
    via,
    scaling: scalingOf(detail),
    inputs: eventInputs(detail),
  };
}

/** The health factor either side of an event — the spoke's getUserAccountData
 *  read at the end of the block before the event's and at the end of its own
 *  (TO-DO-ui-jobs §100). A later transaction in the same block lands in the
 *  "after" figure too. */
export function healthFactorAtBlockProv(
  when: "before" | "after",
  detail: EventProvDetail,
  read: { block: number; wad: string | null },
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words:
      read.wad == null
        ? AAVE_ACCOUNT_NOTES.healthNoDebt
        : when === "before"
          ? V4_EVENT_NOTES.healthBefore
          : V4_EVENT_NOTES.healthAfter,
    summary: `Health factor ${when} this event — the spoke's getUserAccountData for this position, read at the end of block ${read.block.toLocaleString("en-US")}${
      when === "before" ? ", the block before the event's" : ", the event's block"
    }. The spoke works it out as the collateral, each asset weighted by its collateral factor, divided by the debt, at its oracle's prices. Below 1 the position can be liquidated.${
      read.wad == null ? " The position had no debt, so the factor has no finite value." : ""
    }`,
    contract: spokeContract(detail),
    via: `GET /api/chain/aave-v4/health-factor · spoke getUserAccountData @ block ${read.block} · healthFactor${
      read.wad != null ? ` = ${read.wad}` : ""
    } · ÷10^18`,
  };
}

/** Third-party action: the position owner neither signed the transaction nor
 *  made the spoke call. Chain-derived over three chain facts — the tx
 *  envelope's sender, the spoke event's `caller` param (msg.sender,
 *  authorized for the user), and the owner (`user`) — each compared against
 *  the owner. V4 spokes emit a true caller on every action, so any of the
 *  five can mark; liquidation's actor is the liquidator instead. */
export function externalActorProv(
  args: { eventType: string; owner: string; txFrom: string; caller: string },
  detail?: EventProvDetail,
): Provenance {
  const label = args.eventType.replace(/_/g, " ");
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: V4_EVENT_NOTES.thirdParty,
    verify: txVerify(detail),
    summary: `This ${label} was executed by a third party — the position owner neither signed the transaction nor made the spoke call. The transaction sender and the spoke event's caller param (msg.sender, authorized for the user) are both chain facts${
      detail?.blockNumber != null ? ` at block ${detail.blockNumber}` : ""
    }; each is compared against the owner. Routed flows keep the owner as signer and contract-owned positions keep the owner as caller — this event has the owner as neither.`,
    contract: spokeContract(detail),
    via: `${INDEX_VIA} · tx envelope from + caller param vs user`,
    inputs: [
      { label: "position owner", value: args.owner, kind: "chain", note: "whose position this event moved (user)" },
      {
        label: "transaction sender",
        value: args.txFrom,
        kind: "chain",
        note: "signed the transaction (tx envelope from)",
      },
      {
        label: "spoke caller",
        value: args.caller,
        kind: "chain",
        note: "msg.sender at the spoke (the event's caller param)",
      },
      ...eventInputs(detail),
    ],
  };
}

/** Whose position the event moved, on a row the page's wallet sent for another account. */
export function positionOwnerProv(detail: EventProvDetail | undefined, owner: string): Provenance {
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: V4_EVENT_NOTES.owner,
    verify: txVerify(detail),
    summary: "The position's owner, the event's user param. This page's wallet called the spoke for it.",
    contract: spokeContract(detail),
    via: `${INDEX_VIA} · user param`,
    inputs: [{ label: "position owner", value: owner, kind: "chain", note: "whose position this event moved (user)" }],
  };
}

/** The running supply/debt balance carried on an event (`supplyAfter` /
 *  `debtAfter`). Unlike eventLogProv this is NOT a single log field — it is
 *  replayed: the signed sum of every amount the position's logs moved on this
 *  reserve, in on-chain (block, tx, log) order up to this event, and held at
 *  zero rather than allowed to go negative (server mig 207's
 *  `GREATEST(…, 0)`). `side` narrows the prose to the leg's log roster.
 *  Chain-derived (every input is an emitted amount), `indexed` pclass (the sum
 *  is our arithmetic — no single-slot third-party proof). */
export function snapshotProv(
  what: string,
  detail: EventProvDetail | undefined,
  side: "supply" | "debt",
  when: "before" | "after",
): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  const meaning =
    side === "supply"
      ? "supplies add; withdrawals and the collateral a liquidator seized subtract"
      : "draws add; repayments and the debt a liquidator covered subtract";
  const logs = side === "supply" ? "Supply/Withdraw/LiquidationCall logs" : "Borrow/Repay/LiquidationCall logs";
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: principalNote(side, when),
    summary: `${what}${asset} — the position's balance on this reserve after this event, added up from the amounts its events moved (${meaning}) in the order the chain recorded them. The running total is held at zero where the amounts would take it below, and the interest accrued between events is missing from it.`,
    contract: spokeContract(detail),
    via: `${INDEX_VIA} · Σ ±amount across ${logs}${detail?.raw ? ` = ${detail.raw}` : ""} · in on-chain order`,
    inputs: eventInputs(detail),
  };
}

/** The position's premium at the block a debt balance is read at
 *  (lib/aave-v4/use-health-factor-around.ts `premiumAt`): its risk premium in
 *  basis points, and its premium debt on the reserve in token units (null where
 *  the read is not of this reserve). */
export interface AaveV4PremiumAt {
  /** The block whose end the premium was read at. */
  block: number;
  riskPremiumBps: number;
  premiumDebt: string | null;
}

/** The sentence a debt receipt closes on: the premium debt the spoke charges on
 *  top of the drawn debt, as read at the block. */
function premiumSentence(premium: AaveV4PremiumAt | undefined, asset: string | undefined): string {
  if (!premium)
    return " The spoke also charges premium debt, set by the position's risk premium; its read at this block has not loaded.";
  const pct = `${(premium.riskPremiumBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const debt = premium.premiumDebt != null ? Number(premium.premiumDebt) : null;
  if (debt == null)
    return ` At the end of block ${premium.block} the position's risk premium was ${pct} (getUserAccountData). The premium debt the spoke charges on top of this figure was not read for this hub's reserve.`;
  if (debt === 0)
    return ` At the end of block ${premium.block} the position's risk premium was ${pct} (getUserAccountData), and it owed no premium debt on this reserve.`;
  const owed = `${debt.toLocaleString("en-US", { maximumFractionDigits: 6 })}${asset ? ` ${asset}` : ""} of premium debt (getUserDebt's second figure)`;
  return ` At the end of block ${premium.block} the position's risk premium was ${pct} (getUserAccountData), and it owed ${owed} on this reserve on top of this figure.`;
}

/** A whole number of the chain's state at the block, as the contract holds it. */
const stateInput = (label: string, raw: string | null | undefined, note: string): ProvInput => ({
  label,
  ...(raw && /^\d+$/.test(raw) ? { value: raw.replace(/\B(?=(\d{3})+$)/g, ",") } : {}),
  kind: "chain",
  pclass: "state",
  note,
});

/** A balance the chain held at this event (server migration 347): the spoke's
 *  running shares for the position, valued at the hub's state at the end of
 *  this block — the figure getUserSuppliedAssets / getUserDebt's drawn debt
 *  answered there, interest included. `raw` carries the integer, the shares and
 *  the hub state; `premium` the position's premium at that block (debt only). */
export function chainBalanceProv(
  what: string,
  detail: EventProvDetail | undefined,
  side: "supply" | "debt",
  when: "before" | "after",
  raw?: { value?: string | null; shares?: string | null; a?: string | null; b?: string | null },
  premium?: AaveV4PremiumAt,
): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  const block = detail?.blockNumber != null ? ` at block ${detail.blockNumber}` : "";
  const summary =
    side === "supply"
      ? `${what}${asset} — what the spoke held for this position on this reserve${block}: its supplied shares (the running sum of the shares its Supply, Withdraw and LiquidationCall logs moved) valued at the hub's share price there, interest included. It equals the spoke's getUserSuppliedAssets read at the block.`
      : `${what}${asset} — what the position owed on this reserve${block}: its drawn shares (the running sum of the shares its Borrow, Repay and LiquidationCall logs moved) times the hub's drawn index there, interest included. It equals the drawn debt the spoke's getUserDebt answered at the block.${premiumSentence(premium, detail?.asset)}`;
  const via =
    side === "supply"
      ? `shares × (hub addedAssets + 10^6) ÷ (addedShares + 10^6), rounded down${raw?.shares ? ` · ${raw.shares} shares` : ""}${raw?.a && raw?.b ? ` × (${raw.a} + 10^6) ÷ (${raw.b} + 10^6)` : ""}${raw?.value ? ` = ${raw.value}` : ""}`
      : `drawn shares × hub drawnIndex ÷ 10^27, rounded up${raw?.shares ? ` · ${raw.shares} shares` : ""}${raw?.a ? ` × ${raw.a} ÷ 10^27` : ""}${raw?.value ? ` = ${raw.value}` : ""}`;
  return {
    kind: "chain-derived",
    pclass: "state",
    words: v4BalanceNote(side, when),
    summary,
    contract: { name: "Aave V4 hub" },
    via,
    formula: side === "supply" ? "shares × (addedAssets + 10^6) ÷ (addedShares + 10^6)" : "drawn shares × drawn index",
    inputs: [
      ...(side === "supply"
        ? [
            stateInput("shares", raw?.shares, "the position's supplied shares on the reserve"),
            stateInput("addedAssets", raw?.a, "the hub's assets added for the reserve"),
            stateInput("addedShares", raw?.b, "the hub's shares for them"),
          ]
        : [
            stateInput("drawn shares", raw?.shares, "the position's drawn shares on the reserve"),
            stateInput("drawn index", raw?.a, "the hub's index, ÷ 10^27"),
          ]),
      ...eventInputs(detail),
    ],
  };
}

/** Interest the moved reserve accrued between the position's previous event on
 *  it and this one: this event's before-balance less that event's after-balance,
 *  both chain balances. No event moved the shares between them; the hub's
 *  price did. */
export function interestSincePreviousProv(
  detail: EventProvDetail | undefined,
  side: "supply" | "debt",
  /** The interest and a balance either side of it, in token units. */
  balance: Parameters<typeof interestRows>[0],
): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  return {
    kind: "chain-derived",
    pclass: "state",
    words: side === "supply" ? AAVE_EVENT_NOTES.earnedSince : AAVE_EVENT_NOTES.chargedSince,
    summary: `Interest ${side === "supply" ? "earned on the supply" : "accrued on the debt"}${asset} since the position's previous event on this reserve, up to this one${
      detail?.blockNumber != null ? ` at block ${detail.blockNumber}` : ""
    } — the balance just before this event less the balance just after the previous one, both valued from the spoke's shares at the hub's state at their blocks.`,
    contract: { name: "Aave V4 hub" },
    via: "balance before this event − balance after the previous event",
    formula: "before − previous after",
    inputs: [...interestRows(balance), ...eventInputs(detail)],
  };
}

/** The single-number balance change surfaced by the before→after toggle — the
 *  position's balance after this event minus its balance before, in token
 *  units. Arithmetic over the two replayed balances, so chain-derived like
 *  them (matches the V3 vocabulary). `detail` scopes it to the reserve + event
 *  coordinates. The before/after balances themselves carry snapshotProv. */
export function deltaProv(
  detail: EventProvDetail | undefined,
  side: "supply" | "debt",
  balance: { before: string; after: string },
): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  return {
    kind: "chain-derived",
    words: side === "supply" ? AAVE_EVENT_NOTES.suppliedMoved : AAVE_EVENT_NOTES.borrowedMoved,
    summary: `Balance change at this event${asset} — the balance after this event less the balance before, as one signed number. Both balances sit at this event's block, so the change is what this event moved${
      detail?.blockNumber != null ? ` at block ${detail.blockNumber}` : ""
    }.`,
    contract: spokeContract(detail),
    via: "balance after − balance before",
    formula: "after − before",
    inputs: [
      {
        label: "balance before",
        value: formatExactDecimal(balance.before),
        kind: "chain-derived",
        pclass: "indexed",
        note: "the position's balance just before this event",
      },
      {
        label: "balance after",
        value: formatExactDecimal(balance.after),
        kind: "chain-derived",
        pclass: "indexed",
        note: "the position's balance just after this event",
      },
      ...eventInputs(detail),
    ],
  };
}

/** The borrow rate shown against each held debt — NOT a field of this event's
 *  log. The hub emits its instantaneous variable borrow rate (drawnRate,
 *  ray-scaled) on every UpdateAsset accrual; the index attaches the newest
 *  rate at or before this event's block, per reserve. So supply/withdraw
 *  events show the true held-debt rate too, not just the moved asset's. */
export function heldDebtRateProv(detail?: EventProvDetail, apr?: number | null): Provenance {
  const asset = detail?.asset ? ` (${detail.asset})` : "";
  const inputs: ProvInput[] = [
    {
      label: "drawn rate",
      ...(apr != null ? { value: rateFraction(apr) } : {}),
      kind: "chain",
      pclass: "emitted",
      note: "the hub's UpdateAsset drawnRate ÷ 10^27, a year",
    },
    { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
  ];
  if (detail?.asset) inputs.push({ label: "reserve", value: detail.asset, kind: "chain" });
  if (detail?.blockNumber != null)
    inputs.push({
      label: "block",
      value: String(detail.blockNumber),
      kind: "chain",
      note: "rate read at or before this block",
    });
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: V4_EVENT_NOTES.heldRate,
    summary: `Borrow APY on the held debt${asset} — the variable rate the hub set for this asset the last time it accrued interest at or before this event's block, ${COMPOUNDED}. The hub writes the rate as a ray, so dividing by 10^27 gives the rate a year, where 10^27 is 100%.`,
    contract: { name: "Aave V4 hub" },
    via: `${INDEX_VIA} · hub UpdateAsset log · drawnRate · ÷10^27, compounded`,
    formula: APY_FORMULA,
    inputs,
  };
}

/** An aggregate accumulated over the spoke's event stream (lifetime flow, peak,
 *  tx count). Computed client-side from the indexed timeline — no extra fetch. */
export function accumProv(
  what: string,
  opts: { formula?: string; inputs?: ProvInput[]; words: ReceiptNote },
): Provenance {
  return {
    kind: "derived",
    words: opts.words,
    summary: `${what} — added up across every event this position has on this spoke.`,
    via: "added up across the position's events on this spoke",
    formula: opts.formula,
    inputs: opts.inputs,
  };
}

/** One reserve the position holds. A spoke can list a token in two reserves,
 *  one per hub. */
interface RiskLeg {
  symbol: string;
  amount: number;
  price: number;
  hub?: string | null;
}

/** The balances, prices and factors a position's calculated risk figures are
 *  worked out from: the card's legs. */
export interface AaveV4RiskLegs {
  supplyLegs?: (RiskLeg & { lt?: number; collateralEnabled: boolean })[];
  debtLegs?: RiskLeg[];
}

/** The rows a formula names: each collateral reserve's balance, price and
 *  factor, then each debt's balance and price. Two reserves of one token are
 *  told apart by their hub, and the token's price stands once. */
function riskInputs(legs: AaveV4RiskLegs, sides: "both" | "collateral"): ProvInput[] {
  const rows: ProvInput[] = [];
  const side = <L extends RiskLeg>(
    all: readonly L[],
    what: "collateral" | "debt",
    more: (l: L, sym: string, at: string) => ProvInput[],
  ) => {
    all.forEach((l, i) => {
      const sym = aaveV4DisplaySymbol(l.symbol);
      const twins = all.filter((x) => x.symbol === l.symbol);
      const at =
        twins.length < 2
          ? ""
          : ` (${hubLabel(l.hub) ?? `reserve ${all.slice(0, i + 1).filter((x) => x.symbol === l.symbol).length}`})`;
      rows.push({
        label: `${sym} ${what}${at}`,
        value: `${amountText(l.amount)} ${sym}`,
        kind: "chain",
        pclass: "state",
        note: "the spoke's read",
      });
      if (!rows.some((r) => r.label === `${sym} price`))
        rows.push({
          label: `${sym} price`,
          value: priceText(l.price),
          kind: "chain",
          pclass: "oracle",
          note: "Aave's oracle (getReservePrice)",
        });
      rows.push(...more(l, sym, at));
    });
  };
  side(countedLegs(legs), "collateral", (l, sym, at) => [
    {
      label: `${sym} collateral factor${at}`,
      value: factorText(l.lt!),
      kind: "chain",
      pclass: "state",
      note: "reported by the spoke",
    },
  ]);
  if (sides === "both")
    side(
      (legs.debtLegs ?? []).filter((l) => l.amount > 0),
      "debt",
      () => [],
    );
  return rows;
}

/** The supplies the health factor counts. */
const countedLegs = (legs: AaveV4RiskLegs) =>
  (legs.supplyLegs ?? []).filter((l) => l.collateralEnabled && l.amount > 0 && (l.lt ?? 0) > 0);

/** Said where a supply is held that the figure leaves out. */
const leftOut = (legs: AaveV4RiskLegs): string =>
  (legs.supplyLegs ?? []).filter((l) => l.amount > 0).length > countedLegs(legs).length
    ? " A supply that is not collateral, or whose collateral factor is 0, does not count and is not listed."
    : "";

/** A figure worked out from a collateral factor that was not read. */
export const factorUnreadProv = (what: string): Provenance => ({
  kind: "derived",
  summary: `${what}. No figure: the collateral factor the spoke applies to this position was not read.`,
});

/** Health factor — the spoke's calculation for this position, read live from
 *  getUserAccountData (the figure Aave's interface shows); falls back to a
 *  client-side calculation over the per-asset thresholds when the live read is
 *  unavailable. */
export function healthFactorProv(
  spoke: AaveV4RiskLegs & {
    healthFactorBasis?: "calc" | "chain";
  },
): Provenance {
  if (spoke.healthFactorBasis === "calc")
    return calcProv(
      "Health factor, over the same balances and prices as the collateral and debt shown beside it (the spoke's getUserAccountData works it out the same way)",
      {
        after: leftOut(spoke),
        formula: "Σ(collateral × price × collateral factor) ÷ Σ(debt × price)",
        inputs: riskInputs(spoke, "both"),
        words: V4_POSITION_NOTES.health,
      },
    );
  return {
    kind: "chain",
    pclass: "state",
    words: V4_POSITION_NOTES.health,
    summary:
      "Health factor — the spoke's calculation for this position, read at the latest block, so it is the figure the spoke would liquidate on. When that read is unavailable the page calculates it from the balances and each asset's liquidation threshold.",
    contract: { name: "Aave V4 spoke" },
    via: `${SPOKE_POSITION_VIA} · spoke getUserAccountData · healthFactor · ÷10^18`,
  };
}

/** A figure calculated from chain-state balances and the per-asset thresholds
 *  the spoke reports — liquidation price, borrowing power, blended-threshold
 *  debt ceiling. The USD leg is Aave's oracle price, the figure the spoke
 *  values the position at, so the number tracks what Aave would liquidate on.
 *  An off-chain market price backstops an asset the oracle registry leaves
 *  out. (The hand-maintained LT table is gone — see
 *  lib/aave-v4/apply-chain-truth.ts.) */
export function calcProv(
  what: string,
  opts: { formula?: string; inputs?: ProvInput[]; after?: string; words: ReceiptNote },
): Provenance {
  return {
    kind: "derived",
    words: opts.words,
    summary: `${what} — worked out in the browser from the position's collateral and debt, each asset weighted by the collateral factor the spoke reports for it, and valued at the price Aave's oracle answers.${opts.after ?? ""}`,
    via: "calculateAaveV4Position · the spoke's thresholds · Aave's oracle price",
    formula: opts.formula,
    inputs: opts.inputs?.some((i) => i.pclass === "oracle")
      ? opts.inputs
      : [
          { label: "asset price", kind: "chain", pclass: "oracle", note: "Aave's oracle (getReservePrice)" },
          ...(opts.inputs ?? []),
        ],
  };
}

// The position pane's three calculated-risk receipts, hosted HERE rather than
// inline in the pane component: receipts keep their value-epistemics — exact
// formulas and method names — and this vocabulary file is where that register
// lives (the Explanation surfaces are charter-swept and register-gated; a
// receipt embedded there would have to water its basis down).
/** The blended collateral factor — the risk strip's pivot figure. A
 *  bespoke summary rather than the calcProv template: the receipt must say
 *  what the WEIGHTING means, which the generic calculation boilerplate
 *  doesn't. */
export const blendedLtProv = (spoke: AaveV4RiskLegs): Provenance => ({
  kind: "derived",
  words: V4_POSITION_NOTES.factor,
  summary: `The position's collateral factor — each collateral-enabled asset's collateral factor weighted by its dollar share of the basket, so a mixed basket reads as one figure; with one collateral asset it is that asset's factor. The balances are the spoke's read, each factor is what the spoke reports for that asset, and the dollar legs use the price Aave's oracle answers.${leftOut(spoke)}`,
  via: "Σ(collateral $ × collateral factor) ÷ Σ(collateral $) · spoke balances · Aave's oracle price",
  formula: "Σ(collateral × price × collateral factor) ÷ Σ(collateral × price)",
  inputs: riskInputs(spoke, "collateral"),
});

/** What the position could still borrow before its health factor reaches 1. */
export const borrowRoomProv = (spoke: AaveV4RiskLegs): Provenance =>
  calcProv("Room to borrow", {
    formula: spoke.debtLegs?.some((l) => l.amount > 0)
      ? "Σ(collateral × price × collateral factor) − Σ(debt × price)"
      : "Σ(collateral × price × collateral factor)",
    inputs: riskInputs(spoke, "both"),
    after: leftOut(spoke),
    words: V4_POSITION_NOTES.room,
  });

/** The most a liquidation of this position can pay over the debt it repays,
 *  per collateral asset. */
export const LIQ_BONUS_PROV: Provenance = {
  kind: "chain",
  pclass: "state",
  words: V4_POSITION_NOTES.bonus,
  summary:
    "The maximum liquidation bonus. It is read from the spoke's reserve settings for each collateral asset, at the settings this position holds.",
  contract: { name: "Aave V4 spoke" },
  via: `${SPOKE_POSITION_VIA} · each reserve's maximum liquidation bonus − 1`,
};

/** `DUST_LIQUIDATION_THRESHOLD`, in dollars. */
export const LIQ_DUST_PROV: Provenance = {
  kind: "chain",
  pclass: "state",
  words: V4_POSITION_NOTES.remainder,
  summary:
    "The $1,000 rule. Where a liquidation would leave less than this of the debt it repays or the collateral it takes, it takes all of that debt or collateral. A constant of the spoke's code.",
  contract: { name: "Aave V4 spoke" },
  via: "DUST_LIQUIDATION_THRESHOLD = 1000e26 · ÷10^26",
};

const healthFactorRow = (hf: number | null | undefined): ProvInput => ({
  label: "health factor",
  ...(hf != null ? { value: allDigits(hf) } : {}),
  kind: "chain",
  pclass: "state",
  note: "the spoke's getUserAccountData",
});

export const liqDropProv = (hf: number | null | undefined): Provenance => ({
  kind: "derived",
  words: AAVE_POSITION_NOTES.liquidationDrop,
  summary:
    "The drop to liquidation. How far the dollar value of all the collateral can fall, the debt standing still, before the health factor reaches 1 and the position can be liquidated.",
  via: "1 − 1 ÷ health factor",
  formula: "1 − 1 ÷ health factor",
  inputs: [healthFactorRow(hf)],
});

/** Interest carry — the chain-state current balance minus the principal
 *  (deposits) reduced from the event stream, valued at the current price. No
 *  annualized rate. The principal-side deposits come from the indexed logs. */
export function interestProv(what: string, side: "supply" | "debt"): Provenance {
  return {
    words: side === "supply" ? V4_POSITION_NOTES.interestEarned : V4_POSITION_NOTES.interestCharged,
    kind: "derived",
    summary: `${what} — the balance the spoke reports now less the amounts the position's events put in, valued at the price Aave's oracle answers. It is what the balance has grown by to date, with no rate assumed.`,
    via: "the spoke's balance − the amounts the position's events put in · Aave's oracle price",
    inputs: [
      { label: "current balance", kind: "chain", pclass: "state", note: "spoke-position read" },
      { label: "supplies", kind: "chain", pclass: "indexed", note: "the Supply/Repay amounts the logs recorded" },
      { label: "price", kind: "chain", pclass: "oracle", note: "Aave's oracle (getReservePrice)" },
    ],
  };
}

/** True when a price source is an on-chain read (Chainlink family, IAaveOracle,
 *  or Pendle's on-chain TWAP) rather than an off-chain pin/aggregate — the
 *  chain-derived vs off-chain distinction the chain-state gate keys on. */
export function isOnChainPriceSource(source: AaveV4PriceSource | null): boolean {
  return (
    source === "chainlink" ||
    source === "chainlink-eth-derived" ||
    source === "iaave-oracle" ||
    source === "pendle-twap"
  );
}

/** What a price source is, in a receipt's words. */
function priceSourceWords(source: AaveV4PriceSource): string {
  return source === "chainlink"
    ? "a Chainlink feed. Aave's oracle reads this asset through one, and no V4 spoke lists it"
    : source === "chainlink-eth-derived"
      ? "two Chainlink feeds multiplied together, the asset's price in ETH and ETH's in dollars, because no feed quotes it in dollars"
      : source === "iaave-oracle"
        ? "Aave's oracle, which is what the spoke values this asset at. It answers in dollars with eight decimal places"
        : source === "pendle-twap"
          ? "Pendle's on-chain TWAP oracle, priced against the asset the principal token redeems for"
          : source === "stablecoin"
            ? "a pin to $1, a source no Aave V4 row has carried since September 2026"
            : "an approximation";
}

/** Provenance for an event-detail asset-price pill — the per-unit USD price the
 *  row states, tagged by its on-chain feed or off-chain pin, and — when the
 *  wire names the feed row's block — stated AT this event's block only when
 *  that is literally where the row was read. The price lane writes every
 *  registry asset at every event block, so the two blocks agree on nearly
 *  every row; where they differ the receipt names the earlier row and how far
 *  back it is (the lane states no price beyond 14,400 blocks). */
export function pricePillProv(
  symbol: string,
  source: AaveV4PriceSource,
  priceBlock?: number,
  eventBlock?: number,
): Provenance {
  const onChain = isOnChainPriceSource(source);
  const atBlock =
    priceBlock == null || eventBlock == null
      ? "at this event's block"
      : priceBlock === eventBlock
        ? `at this event's block ${eventBlock.toLocaleString("en-US")}`
        : `from the feed's newest row at block ${priceBlock.toLocaleString("en-US")}, ${(eventBlock - priceBlock).toLocaleString("en-US")} blocks before this event (no row of the feed at the event's block)`;
  return {
    kind: onChain ? "chain" : "offchain",
    pclass: onChain ? "oracle" : "offchain",
    words: V4_EVENT_NOTES.price,
    summary: `${symbol} price ${atBlock} — from ${priceSourceWords(source)}.`,
    via: priceBlock == null ? `price source · ${source}` : `price source · ${source} · block ${priceBlock}`,
  };
}

/** A price in the page's info bar: the oracle read's, at its block. */
export function barPriceProv(symbol: string, source: AaveV4PriceSource, block: number | null | undefined): Provenance {
  const at = block != null ? `at block ${block.toLocaleString("en-US")}` : "at the page's latest read";
  return {
    kind: isOnChainPriceSource(source) ? "chain" : "offchain",
    pclass: isOnChainPriceSource(source) ? "oracle" : "offchain",
    words: V4_MARKET_NOTES.oraclePrice,
    summary: `${symbol} price ${at} — from ${priceSourceWords(source)}.`,
    via: `price source · ${source}${block != null ? ` · block ${block}` : ""}`,
    ...(block != null ? { source: { block } } : {}),
  };
}

/** A USD figure = token amount × resolved price. The amount's kind
 *  (chain-state balance vs. a figure summed from events) is passed through;
 *  the price is a named input. */
export function usdProv(
  what: string,
  opts: {
    amountLabel: string;
    amountKind: "chain" | "derived";
    amountNote?: string;
    priceNote?: string;
    words: ReceiptNote;
  },
): Provenance {
  return {
    kind: "derived",
    words: opts.words,
    // The off-chain price leg is the weakest link, so the product inherits it.
    pclass: "offchain",
    summary: `${what} valued in USD — the token amount times the price the page resolved for the asset.`,
    via: "amount × price",
    formula: `${opts.amountLabel} × price`,
    inputs: [
      {
        label: opts.amountLabel,
        kind: opts.amountKind,
        pclass: opts.amountKind === "chain" ? "state" : "indexed",
        note: opts.amountNote,
      },
      {
        label: "price",
        kind: "offchain",
        pclass: "offchain",
        note: opts.priceNote ?? "an off-chain market feed",
      },
    ],
  };
}

// ── The position card's receipts ────────────────────────────────────────────
// One receipt per figure, read by the card's cells and footnotes
// (components/protocol/aave-v4/aave-v4-spoke-card.tsx,
// aave-v4-liquidation-footnote.tsx) and by its explanation
// (aave-v4-position-explanation.tsx), so a figure printed in both places opens
// the same receipt.

export const COLL_USD_PROV = usdProv("Current collateral", {
  amountLabel: "collateral balance",
  amountKind: "chain",
  words: V4_POSITION_NOTES.collateralWorth,
});
export const DEBT_USD_PROV = usdProv("Current debt", {
  amountLabel: "debt balance",
  amountKind: "chain",
  words: V4_POSITION_NOTES.worth,
});
export const SUPPLY_USD_PROV = usdProv("Currently supplied", {
  amountLabel: "supply balance",
  amountKind: "chain",
  words: V4_POSITION_NOTES.worth,
});

/** The latest borrow rate on this spoke, `apr` the drawn rate a year (0.05 = 5%). */
export const borrowRateProv = (apr: number): Provenance => ({
  kind: "derived",
  words: V4_POSITION_NOTES.borrowRate,
  summary: `The latest borrow APY recorded on this spoke — the hub's drawn rate at the position's most recent rate event, ${COMPOUNDED}.`,
  via: "added up across the position's events on this spoke · the latest event's drawn rate, compounded",
  formula: APY_FORMULA,
  inputs: [
    {
      label: "drawn rate",
      value: rateFraction(apr),
      kind: "chain",
      pclass: "emitted",
      note: "the hub's UpdateAsset drawnRate ÷ 10^27, a year",
    },
    { label: "seconds a year", value: "31,536,000", kind: "chain-derived", definition: true, note: "365 days" },
  ],
});

/** What the debt costs in a year at the latest borrow APY: the one debt held
 *  (yearlyDebtCost), at `apr`. */
export const yearlyCostProv = (spoke: AaveV4RiskLegs, apr: number): Provenance => {
  const debt = spoke.debtLegs?.find((l) => l.amount > 0);
  const sym = debt && aaveV4DisplaySymbol(debt.symbol);
  return {
    kind: "derived",
    words: V4_POSITION_NOTES.yearlyCost,
    summary:
      "What the debt costs in a year at the latest borrow APY — the debt as it stands now times that APY. The rate moves with the hub, so this is today's pace.",
    via: "debt balance × latest borrow APY",
    formula: "debt × borrow APY",
    inputs: [
      { label: "debt", value: debt && `${amountText(debt.amount)} ${sym}`, kind: "chain", pclass: "state" },
      {
        label: "borrow APY",
        value: rateFraction(v4Apy(apr)),
        kind: "derived",
        pclass: "emitted",
        note: "the hub's drawn rate, compounded",
      },
    ],
  };
};

const PEAK_PRICE_INPUT: ProvInput = {
  label: "price",
  kind: "chain",
  pclass: "oracle",
  note: "each reserve at the price stored for its last event before the peak: the spoke oracle's getReservePrice at that event's block (server migrations 314/315), so the figure stays at the value of the day",
};
export const PEAK_COLL_PROV = accumProv("The peak collateral this position has held", {
  words: V4_POSITION_NOTES.peakCollateral,
  formula: "max(Σ collateral × price)",
  inputs: [
    {
      label: "collateral",
      kind: "chain",
      pclass: "indexed",
      note: "the position's balance at each event, from the indexed stream",
    },
    PEAK_PRICE_INPUT,
  ],
});
export const PEAK_DEBT_PROV = accumProv("The peak debt this position has carried", {
  words: V4_POSITION_NOTES.peakDebt,
  formula: "max(Σ debt × price)",
  inputs: [
    {
      label: "debt",
      kind: "chain",
      pclass: "indexed",
      note: "the position's balance at each event, from the indexed stream",
    },
    PEAK_PRICE_INPUT,
  ],
});

/** The single collateral's liquidation price: the current market price over
 *  the health factor. The off-chain price leg makes it a derived read. */
export const liqPriceProv = (symbol: string, price: number, healthFactor: number | null | undefined): Provenance => ({
  kind: "derived",
  words: V4_POSITION_NOTES.liquidationPrice,
  summary:
    "Liquidation price for this collateral — the price at which the health factor reaches 1; below it the position can be liquidated. Derived from the current price and the health factor.",
  via: "current price ÷ health factor",
  formula: "current price ÷ health factor",
  inputs: [
    { label: "current price", value: priceText(price), kind: "chain", pclass: "oracle", note: symbol },
    healthFactorRow(healthFactor),
  ],
});

/** The collateral's price in the debt asset at which the position becomes
 *  liquidatable, where the debt moves with the collateral. */
export function liqRatioProv(
  collSymbol: string,
  debtSymbol: string,
  /** The collateral's price in the debt asset now. */
  ratio: number,
  healthFactor: number | null | undefined,
): Provenance {
  return {
    kind: "derived",
    words: V4_POSITION_NOTES.liquidationRatio,
    summary: `Liquidation price. The ${collSymbol} price, in ${debtSymbol}, at which the health factor reaches 1; below it the position can be liquidated. The debt moves with the collateral, so the price between the two is the one that matters.`,
    via: "collateral price ÷ debt price ÷ health factor",
    formula: "price in the debt asset ÷ health factor",
    inputs: [
      {
        label: "price in the debt asset",
        value: `${allDigits(ratio)} ${debtSymbol}`,
        kind: "derived",
        note: `the ${collSymbol} price ÷ the ${debtSymbol} price`,
      },
      healthFactorRow(healthFactor),
    ],
  };
}

// The explanation's interest bullet reads the position's lifetime interest
// (interestPnl), a figure the card does not print; these are its receipts.
export const SUPPLY_INTEREST_PROV = interestProv("Earned interest on the supplies", "supply");
export const BORROW_INTEREST_PROV = interestProv("Accrued interest on the debt", "debt");

/** The same on Ethereum, where the day rows give the prices it built up at
 *  (lib/aave-v4/past-interest.ts). */
const interestAtEventsProv = (what: string, side: "supply" | "debt"): Provenance => {
  const at = interestProv(what, side);
  return {
    ...at,
    summary: `${what} — the balance the spoke reports now less the amounts the position's events put in. Each stretch between two events is valued at the oracle price of the day that ended it, or the nearest within 7 days, and what has built up since the last event at the price now.`,
  };
};
export const INTEREST_AT_EVENTS_PROVS = {
  supply: interestAtEventsProv("Earned interest on the supplies", "supply"),
  debt: interestAtEventsProv("Accrued interest on the debt", "debt"),
};

/** The same in tokens, where a part of a side's interest has no dollars. */
const interestTokensProv = (what: string, side: "supply" | "debt"): Provenance => {
  const at = interestProv(what, side);
  return {
    ...at,
    summary: `${what} — the balance of each token the spoke reports now less the amounts the position's events put in. It is in tokens because a part of it could not be valued in dollars.`,
    via: "the spoke's balance − the amounts the position's events put in",
    inputs: at.inputs?.filter((i) => i.label !== "price"),
  };
};
export const INTEREST_TOKENS_PROVS = {
  supply: interestTokensProv("Earned interest on the supplies", "supply"),
  debt: interestTokensProv("Accrued interest on the debt", "debt"),
};
