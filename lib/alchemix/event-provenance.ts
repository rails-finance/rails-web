// Alchemix V3 provenance vocabulary — what every figure on the position page
// traces to, and the four different answers this protocol can give.
// ----------------------------------------------------------------------------
// THE GRADE IS PER LINE, NOT PER POSITION (rails-ops decisions/0032). Debt
// steps at the position's own events AND at the Alchemist's global
// `Redemption`, which carries one uint256, no indexed field and no per-account
// attribution. So:
//
//   • a line that has never had a redemption is graded `derived`: its figures
//     come from the position's own events alone and are exact to the wei;
//   • from a line's FIRST redemption it is graded `read`: the served figures
//     are a `getCDP` reading at a named block, because the events can no longer
//     account for every step;
//   • `unavailable` is a read-grade line with no current reading for this
//     position — then only the event-derived figures are known;
//   • `refused` is the reducer declining the position outright, and no figure
//     is served rather than a wrong one.
//
// EARMARKED IS A POINT READING. It accrues inside `_earmark()` on every block,
// so a stored figure is true at the block it was read at and at no other. Every
// earmarked receipt therefore names its own block and never a range.
//
// THE HEADLINE FIGURES ARE A CHAIN READ, not an index row: one `getCDP` call
// and one share-price call, both pinned to the block read first. That is the
// only condition under which earmarked may stand beside debt, and the receipts
// say which block it was.
//
// COLLATERAL IS MYT SHARES. The share count is what the position holds; the
// underlying is the share count times the vault's share price, and the two need
// not have been read at the same block — both blocks are on the wire and both
// are in the receipt.

import type { AlchemixReading } from "@/lib/alchemix/readings";
import type { RedemptionNet } from "@/lib/alchemix/redemption-net";
import type { Provenance, ProvInput, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import { formatUnitsExact, numberText } from "@/lib/utils/format";
import { ltvExact, ltvOfCollateralization } from "@/lib/alchemix/ltv";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { ALCHEMIX_EVENT_NOTES, ALCHEMIX_FIELD_NOTES, ALCHEMIX_POSITION_NOTES } from "@/lib/alchemix/receipt-notes";
import { printCount } from "@/lib/shared/plural";

/** Where the figures on this page were captured from, in custody terms. */
const ALCHEMIX_VIA = "captured Alchemist + position NFT logs (alchemix_v3_*)";

export interface AlchemixCoords {
  chainId: ChainId;
  lineKey: string;
  tokenId: string;
  /** The event's type, where the figure is one event's: the words pick by it. */
  event?: string;
  /** The Alchemist that emitted the log, where the row names one. */
  emitter?: string;
  txHash?: string;
  blockNumber?: number;
}

const alchemistContract = (coords: AlchemixCoords) => ({
  name: "Alchemist V3",
  address: coords.emitter,
});

/** Etherscan tx-logs link for an emitted field — a link out, never a read. */
function txVerify(coords: AlchemixCoords): ProvVerify | undefined {
  if (!coords.txHash) return undefined;
  return {
    kind: "etherscan",
    href: explorerUrl(coords.chainId, "tx-logs", coords.txHash),
    text: "Confirm in the tx event logs",
  };
}

function coordInputs(coords: AlchemixCoords, extra: ProvInput[] = []): ProvInput[] {
  const inputs: ProvInput[] = [...extra];
  inputs.push({
    label: "market",
    value: coords.lineKey,
    kind: "offchain",
    note: "one synthetic on one chain — the scope a token id is unique inside",
  });
  inputs.push({ label: "token id", value: coords.tokenId, kind: "chain", note: "the position NFT" });
  if (coords.blockNumber != null) {
    inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
  }
  if (coords.txHash) inputs.push({ label: "tx", value: coords.txHash, kind: "chain", note: "captured log" });
  return inputs;
}

// ── The event's own emitted amounts ─────────────────────────────────────────

/** What a field of each event is; `any` is one that says the same in every event. */
const FIELDS: Record<string, Record<string, ReceiptNote>> = {
  deposit: { amount: ALCHEMIX_FIELD_NOTES.depositAmount },
  withdraw: { amount: ALCHEMIX_FIELD_NOTES.withdrawAmount },
  mint: { amount: ALCHEMIX_FIELD_NOTES.mintAmount },
  burn: { amount: ALCHEMIX_FIELD_NOTES.burnAmount },
  repay: { amount: ALCHEMIX_FIELD_NOTES.repayOffered, credit_to_yield: ALCHEMIX_FIELD_NOTES.repayTaken },
  force_repay: {
    amount: ALCHEMIX_FIELD_NOTES.earmarkedAsked,
    credit_to_yield: ALCHEMIX_FIELD_NOTES.earmarkedPaid,
    protocol_fee_total: ALCHEMIX_FIELD_NOTES.earmarkedFee,
  },
  self_liquidated: { amount_liquidated: ALCHEMIX_FIELD_NOTES.selfPaid },
  liquidated: {
    amount: ALCHEMIX_FIELD_NOTES.seized,
    fee_in_yield: ALCHEMIX_FIELD_NOTES.liquidatorFee,
    fee_in_underlying: ALCHEMIX_FIELD_NOTES.liquidatorFeeFromVault,
  },
  repayment_fee: {
    fee_in_yield: ALCHEMIX_FIELD_NOTES.callerFee,
    fee_in_underlying: ALCHEMIX_FIELD_NOTES.callerFeeFromVault,
  },
  redemption: { amount: ALCHEMIX_FIELD_NOTES.redeemedAcrossMarket },
  batch_liquidated: {
    amount: ALCHEMIX_FIELD_NOTES.seizedAcrossBatch,
    fee_in_yield: ALCHEMIX_FIELD_NOTES.liquidatorFee,
    fee_in_underlying: ALCHEMIX_FIELD_NOTES.liquidatorFeeFromVault,
  },
  fee_shortfall: { requested: ALCHEMIX_FIELD_NOTES.shortfallAsked, paid: ALCHEMIX_FIELD_NOTES.shortfallPaid },
  any: {
    liquidator: ALCHEMIX_FIELD_NOTES.liquidator,
    fee_receiver: ALCHEMIX_FIELD_NOTES.feeReceiver,
    to_addr: ALCHEMIX_FIELD_NOTES.nftTo,
    from_addr: ALCHEMIX_FIELD_NOTES.nftFrom,
  },
};
const fieldNote = (event: string | undefined, field: string): ReceiptNote =>
  FIELDS[event ?? ""]?.[field] ?? FIELDS.any[field] ?? ALCHEMIX_FIELD_NOTES.other;

/** What a reading states: the axis its label names, after the event it was
 *  read at, or after the one before where its block is earlier. */
const READ_NOTES: Record<string, { after: ReceiptNote; last: ReceiptNote; now: ReceiptNote }> = {
  Collateral: {
    after: ALCHEMIX_EVENT_NOTES.heldAfter,
    last: ALCHEMIX_EVENT_NOTES.heldLast,
    now: ALCHEMIX_POSITION_NOTES.held,
  },
  Debt: {
    after: ALCHEMIX_EVENT_NOTES.owedAfter,
    last: ALCHEMIX_EVENT_NOTES.owedLast,
    now: ALCHEMIX_POSITION_NOTES.owed,
  },
  Earmarked: {
    after: ALCHEMIX_EVENT_NOTES.earmarked,
    last: ALCHEMIX_EVENT_NOTES.earmarkedLast,
    now: ALCHEMIX_POSITION_NOTES.earmarked,
  },
};
/** The axis a caller's label names: "Deposit" on a listing, "Earmarked debt" on the sheet. */
const readNotes = (label: string) =>
  READ_NOTES[label === "Deposit" ? "Collateral" : label.startsWith("Earmarked") ? "Earmarked" : label] ?? {
    after: ALCHEMIX_EVENT_NOTES.read,
    last: ALCHEMIX_EVENT_NOTES.read,
    now: ALCHEMIX_EVENT_NOTES.read,
  };
const beforeEvent = (atBlock: number, coords: AlchemixCoords) =>
  coords.blockNumber != null && atBlock < coords.blockNumber;

/** A quantity the log itself states — the deposit's shares, the mint's
 *  synthetic, the withdraw's shares. Nothing recomputes it. */
export function emittedAmountProv(
  field: string,
  symbol: string,
  raw: string | null,
  coords: AlchemixCoords,
  decimals = 18,
): Provenance {
  return {
    kind: "chain",
    pclass: "emitted",
    words: fieldNote(coords.event, field),
    summary: `${symbol} — the \`${field}\` field of this event's log`,
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA} · ${field}${raw ? `: ${raw}` : ""}`,
    verify: txVerify(coords),
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: coordInputs(coords),
    scaling: raw ? { raw, from: "log", places: decimals, why: `${symbol} carries ${decimals} decimals` } : undefined,
  };
}

/** The two quantities `Repay` and `ForceRepay` do not emit, resolved when the
 *  log was captured and stored beside it.
 *
 *  THE REPAY CASE IS THE SHARP ONE. The `Repay` log's amount is a YIELD-TOKEN
 *  quantity — what the caller offered — and the debt it bought is
 *  `min(that amount converted to debt at this block, the position's debt, the
 *  line's total debt)`. Flow and delta are different numbers, and this receipt
 *  is what keeps the card from reading one as the other. */
export function resolvedAtCaptureProv(
  what: "debt credit" | "collateral fee",
  symbol: string,
  /** Null where it was not read. */
  raw: string | null,
  coords: AlchemixCoords,
  /** Set where the offered shares were worth more than was owed: their worth,
   *  and the reading the debt still owed was replayed from. */
  held?: { offeredRaw?: string | null; debtBefore?: { raw: string; blockNumber: number } },
): Provenance {
  const debt = what === "debt credit";
  if (raw == null) return notReadAtCaptureProv(debt ? "Debt cleared" : "Redemption fee", debt, coords);
  const { offeredRaw, debtBefore } = held ?? {};
  return {
    kind: offeredRaw ? "derived" : "chain-derived",
    pclass: "indexed",
    words: debt ? ALCHEMIX_EVENT_NOTES.repayCleared : ALCHEMIX_EVENT_NOTES.repayFee,
    summary: offeredRaw
      ? `${symbol} — the debt this repay cleared: all that was still owed when it ran, less than its shares were worth`
      : `${symbol} — the ${what} this event carried, resolved when the log was captured`,
    contract: alchemistContract(coords),
    via: offeredRaw
      ? `getCDP(${coords.tokenId}) at the reading before this block, moved by the block's earlier logs`
      : `${ALCHEMIX_VIA} · ${debt ? "debt_credit" : "collateral_fee"}: ${raw}`,
    formula: offeredRaw
      ? "debt at the reading before this block + the block's earlier mints − its earlier burns, repays, forced repays and redemptions"
      : debt
        ? "min(the offered amount converted to debt at this block, the position's debt, the market's total debt)"
        : "the redemption fee leg of the same transaction's share transfer",
    verify: {
      kind: "recompute",
      text: offeredRaw
        ? `To check: call getCDP(${coords.tokenId}) at ${coords.blockNumber != null ? `block ${coords.blockNumber - 1}` : "the block before this one"}, then apply this block's earlier logs to its debt.`
        : "To check: add up the transfers in this transaction.",
    },
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: coordInputs(coords, [
      ...(offeredRaw && debtBefore
        ? [
            {
              label: "debt at the reading before",
              value: `${formatUnitsExact(debtBefore.raw, 18)} ${symbol}`,
              kind: "chain" as const,
              pclass: "state" as const,
              note: `getCDP debt at block ${debtBefore.blockNumber}`,
            },
          ]
        : []),
      ...(offeredRaw
        ? [
            {
              label: "the offered shares in debt",
              value: `${formatUnitsExact(offeredRaw, 18)} ${symbol}`,
              kind: "chain-derived" as const,
              pclass: "indexed" as const,
              note: "converted at this block when the log was captured",
            },
          ]
        : []),
      {
        label: "why it is not in the log",
        value: debt ? "Repay states what was offered, not what it cleared" : "the fee rides a separate transfer",
        kind: "offchain",
      },
    ]),
    scaling: !offeredRaw ? { raw, from: "log", places: 18, why: `${symbol} carries 18 decimals` } : undefined,
  };
}

/** The absence of either: the log does not state it, and it was not read from
 *  the transaction when the log was captured. */
function notReadAtCaptureProv(figure: string, debt: boolean, coords: AlchemixCoords): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: ALCHEMIX_EVENT_NOTES.repayNotRead,
    summary: `${figure} not read — the log does not state it, and it was not read from the transaction when the log was captured`,
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA} · ${debt ? "debt_credit" : "collateral_fee"} is empty`,
    verify: { kind: "none", text: "There is no figure to check" },
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: coordInputs(coords),
  };
}

// ── What a redemption cleared for one position ──────────────────────────────
//
// A `Redemption` log carries one line-wide uint256 and attributes nothing, so
// the per-position figure is A DIFFERENCE OF TWO READINGS: this position's debt
// at the redemption's block, subtracted from its debt at the reading before it.
// Both blocks ride in the receipt because the figure is the span between them.
// The receipt's kind is `chain-derived` for the subtraction and its class is
// `state`, because both operands are contract slots read at a block — the
// nearest a figure can stand to chain state while still being arithmetic.

/** One side of a getCDP reading either side of a redemption, in 18-decimal
 *  units; null where the page holds no reading at that block. */
export interface ReadingPair {
  before: string | null;
  after: string | null;
}

/** The pair `cleared` spans, on one side: the reading before the redemption
 *  only where it is the one at `fromBlock`. */
export const readingPairOf = (
  side: "debtRaw" | "collateralRaw",
  cleared: { fromBlock?: number | null; atBlock?: number | null },
  before: AlchemixReading | null,
  at: { blockNumber?: number | null; debtRaw?: string | null; collateralRaw?: string | null } | null | undefined,
): ReadingPair => ({
  before: before && before.blockNumber === cleared.fromBlock ? before[side] : null,
  after: at && at.blockNumber === cleared.atBlock ? (at[side] ?? null) : null,
});

const readingValue = (raw: string | null, unit: string): string =>
  raw == null ? "—" : `${formatUnitsExact(raw, 18)} ${unit}`;

/** The debt one redemption cleared for this position, from the two readings it
 *  sits between. */
export function debtClearedFromReadingsProv(
  symbol: string,
  raw: string,
  fromBlock: number,
  atBlock: number,
  coords: AlchemixCoords,
  readings: ReadingPair,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionCleared,
    summary: `${symbol} this redemption cleared here — this position's debt read at two blocks, one either side of it`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock}`,
    formula: `debt at block ${fromBlock} − debt at block ${atBlock}`,
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock} and take the difference`,
    },
    source: { block: atBlock },
    inputs: coordInputs(coords, [
      {
        label: `debt at block ${fromBlock}`,
        value: readingValue(readings.before, symbol),
        kind: "chain",
        note: "the reading before the redemption",
      },
      {
        label: `debt at block ${atBlock}`,
        value: readingValue(readings.after, symbol),
        kind: "chain",
        note: "the reading at the redemption",
      },
      {
        label: "what the log gives",
        value: "one market-wide amount, no position named",
        kind: "chain",
        note: "which is why the figure comes from the readings",
      },
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** The total a RUN of redemptions cleared for this position — the sum of each
 *  member's own difference. Summing is sound because a cleared amount is a flow
 *  between two blocks; nothing else on this protocol's timeline may be summed
 *  across a run, and an earmarked figure never may. `statedAt` lists the
 *  members whose figure could be read, and is short of `count` on a run the
 *  total does not cover whole. */
export function clearedRunProv(
  symbol: string,
  raw: string,
  count: number,
  /** When each redemption whose figure could be read ran, in unix seconds. */
  statedAt: readonly number[],
  range: string,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionsCleared,
    summary: `${symbol} this run cleared here — the sum of what each redemption in it cleared for this position`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) either side of each redemption in the run`,
    formula: `Σ (debt before − debt at) over ${printCount(statedAt.length)} redemption${statedAt.length === 1 ? "" : "s"}`,
    verify: { kind: "rollup", text: "It rolls up the redemptions in this run; each carries a receipt." },
    inputs: coordInputs(coords, [
      { label: "redemptions in the run", value: `${printCount(count)}, ${range}`, kind: "chain" },
      ...sumRowsOf(statedAt, {
        of: "redemptions",
        ...(statedAt.length < count ? { leftOut: `${printCount(count - statedAt.length)} with no reading` } : {}),
      }),
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** The collateral one redemption took from this position, from the same two
 *  readings the cleared debt is taken from. Only built where the reading before
 *  it is the one `debtClearedFromReadings` names, so the two figures always
 *  span the same pair of blocks. */
export function collateralTakenFromReadingsProv(
  symbol: string,
  raw: string,
  fromBlock: number,
  atBlock: number,
  coords: AlchemixCoords,
  readings: ReadingPair,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionTook,
    summary: `${symbol} this redemption took from this position's collateral — the share count read at two blocks, one either side of it`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock}`,
    formula: `collateral at block ${fromBlock} − collateral at block ${atBlock}`,
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock} and take the difference`,
    },
    source: { block: atBlock },
    inputs: coordInputs(coords, [
      {
        label: `collateral at block ${fromBlock}`,
        value: readingValue(readings.before, symbol),
        kind: "chain",
        note: "the reading before the redemption",
      },
      {
        label: `collateral at block ${atBlock}`,
        value: readingValue(readings.after, symbol),
        kind: "chain",
        note: "the reading at the redemption",
      },
      {
        label: "where it went",
        value: "the market's Transmuter",
        kind: "chain",
        note: "it backs the debt the redemption cleared",
      },
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** The collateral a RUN of redemptions took from this position, summed the
 *  way `clearedRunProv` sums the debt. */
export function takenRunProv(
  symbol: string,
  raw: string,
  count: number,
  /** When each redemption whose figure could be read ran, in unix seconds. */
  statedAt: readonly number[],
  range: string,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionsTook,
    summary: `${symbol} this run took from this position's collateral — the sum over each redemption in it`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) either side of each redemption in the run`,
    formula: `Σ (collateral before − collateral at) over ${printCount(statedAt.length)} redemption${statedAt.length === 1 ? "" : "s"}`,
    verify: { kind: "rollup", text: "It rolls up the redemptions in this run; each carries a receipt." },
    inputs: coordInputs(coords, [
      { label: "redemptions in the run", value: `${printCount(count)}, ${range}`, kind: "chain" },
      ...sumRowsOf(statedAt, {
        of: "redemptions",
        ...(statedAt.length < count ? { leftOut: `${printCount(count - statedAt.length)} with no reading` } : {}),
      }),
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** The change on one axis between the reading before a card and the reading at
 *  it: two readings, subtracted. On earmarked debt the two readings are true at
 *  their own blocks, and the receipt names both. */
export function readingChangeProv(
  label: string,
  symbol: string,
  fromBlock: number,
  atBlock: number,
  coords: AlchemixCoords,
  /** The two readings as they print, unit included. */
  readings: { before: string; after: string },
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.change,
    summary: `${label} change — this position read at block ${fromBlock} and again at block ${atBlock}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock}`,
    formula: `${label.toLowerCase()} after − ${label.toLowerCase()} before`,
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) at blocks ${fromBlock} and ${atBlock} and take the difference`,
    },
    source: { block: atBlock },
    inputs: coordInputs(coords, [
      {
        label: `${label.toLowerCase()} before`,
        value: readings.before,
        kind: "chain",
        note: `read at block ${fromBlock}`,
      },
      { label: `${label.toLowerCase()} after`, value: readings.after, kind: "chain", note: `read at block ${atBlock}` },
    ]),
  };
}

// ── What the position read as at one event's block ──────────────────────────
//
// A READING, NOT AN ACCUMULATION. The sweep stores a `getCDP` result at every
// block a position's own events could move it and at every line `Redemption`,
// so the figure served beside an event is what the chain answered at that
// block. Adding the position's own deltas would not reach it: a redemption
// moves debt line-wide and names no position, so the events are short by
// whatever the redemptions took.
//
// THE RECEIPT NAMES THE BLOCK AND WHAT ELSE SHARES IT. One reading covers every
// event in its block, so `eventsInBlock` rides in the trace: at 1 the figure is
// this event's alone, above 1 it is the state after all of them, and the
// receipt says which rather than leaving a reader to assume the first.

/** One axis of the reading taken at an event's block. `eventsInBlock` is how
 *  many of this position's events that one reading covers. */
export function stateAtBlockFromReadingProv(
  label: string,
  symbol: string,
  raw: string | null,
  atBlock: number,
  eventsInBlock: number,
  coords: AlchemixCoords,
  decimals = 18,
): Provenance {
  const shared = eventsInBlock > 1;
  return {
    kind: "chain",
    pclass: "state",
    words: beforeEvent(atBlock, coords) ? readNotes(label).last : readNotes(label).after,
    summary: `${label} — this position read from the Alchemist at block ${atBlock}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at block ${atBlock}`,
    verify: { kind: "recompute", text: `Call getCDP(${coords.tokenId}) at block ${atBlock}` },
    source: { block: atBlock },
    inputs: coordInputs({ ...coords, blockNumber: atBlock }, [
      {
        label: "what the figure is",
        value: "one reading of the Alchemist at this block",
        kind: "chain",
        note: "a redemption moves debt across the whole market, so the position's own events cannot reach this figure",
      },
      {
        label: "this position's events in the block",
        value: printCount(eventsInBlock),
        kind: "chain",
        note: shared
          ? "the reading covers all of them, so it is the state after the last of them"
          : eventsInBlock === 1
            ? "this event alone, so the reading is its state-after"
            : "none — the block belongs to a market-wide event, and the reading is the state after it",
      },
      // The two unit caveats the card face used to carry in prose, each on the
      // receipt of the figure it governs and nowhere else.
      ...(label === "Collateral"
        ? [
            {
              label: "what this counts",
              value: `${symbol} shares`,
              kind: "chain" as const,
              note: "the vault share count",
            },
          ]
        : []),
      ...(label.startsWith("Earmarked")
        ? [
            {
              label: "how long it holds",
              value: `block ${atBlock} only`,
              kind: "chain" as const,
              note: "it grows block by block as the Transmuter's stakes mature (decisions/0032 point 6), so it holds at this block alone",
            },
          ]
        : []),
    ]),
    scaling: raw ? { raw, from: "call", places: decimals, why: `${symbol} carries ${decimals} decimals` } : undefined,
  };
}

// ── The debt the position's own events add up to ────────────────────────────
//
// The card states it only where it differs from the debt read now. A
// redemption clears debt line-wide with no event of the position's to show
// it, so from the line's first redemption the sum of the position's own events
// can sit above the debt the Alchemist reports.

/** The debt this position's own events add up to, replayed to a block. */
export function eventsAloneDebtProv(
  symbol: string,
  raw: string,
  reducedToBlock: number,
  validToBlock: number,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: ALCHEMIX_POSITION_NOTES.owedByEvents,
    summary: `${symbol} debt from this position's events alone. Every mint, burn, repay and liquidation it emitted, added up to block ${reducedToBlock}. A redemption clears debt with no event of the position's to show it, so from the market's first redemption at block ${validToBlock} this sum can sit above the debt read now.`,
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA} · replayed per position`,
    formula: "Σ debt added by the position's own events − Σ debt they cleared",
    verify: { kind: "recompute", text: "To check: add up the debt moves on this position's event cards." },
    source: { block: reducedToBlock },
    inputs: coordInputs(coords, [
      { label: "replayed to", value: `block ${reducedToBlock}`, kind: "chain" },
      {
        label: "exact to",
        value: `block ${validToBlock}`,
        kind: "chain",
        note: "the market's first redemption; past it the sum can differ from the debt read",
      },
    ]),
    scaling: { raw, from: "log", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** A figure a `derived` line replays from the position's events, exact to the
 *  wei at the block it states (no redemption on the line). */
export function replayedFigureProv(
  label: string,
  symbol: string,
  raw: string,
  asOfBlock: number,
  coords: AlchemixCoords,
  decimals = 18,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: readNotes(label).now,
    summary: `${label} — every mint, burn, repay, deposit, withdrawal and liquidation this position emitted, added up to block ${asOfBlock}; the line has had no redemption, so the sum is exact to the wei.`,
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA} · replayed per position`,
    verify: { kind: "recompute", text: "To check: add up the moves on this position's event cards." },
    source: { block: asOfBlock },
    inputs: coordInputs(coords, [{ label: "replayed to", value: `block ${asOfBlock}`, kind: "chain" }]),
    scaling: { raw, from: "log", places: decimals, why: `${symbol} carries ${decimals} decimals` },
  };
}

/** The CURRENT figures — one call at one block. The block is part of the
 *  figure, and never a range: earmarked is the figure that makes this so. */
export function liveFigureProv(
  label: string,
  symbol: string,
  raw: string | null,
  asOfBlock: number,
  coords: AlchemixCoords,
  decimals = 18,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: readNotes(label).now,
    summary: `${label} — read from the Alchemist at block ${asOfBlock}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at block ${asOfBlock}`,
    verify: { kind: "recompute", text: `Call getCDP(${coords.tokenId}) at block ${asOfBlock}` },
    source: { block: asOfBlock },
    inputs: coordInputs(coords, [
      {
        label: "reading",
        value: `debt, collateral and earmarked debt at block ${asOfBlock}`,
        kind: "chain",
        note: "one call, one block — which is what lets these three stand together",
      },
    ]),
    scaling: raw ? { raw, from: "call", places: decimals, why: `${symbol} carries ${decimals} decimals` } : undefined,
  };
}

/** The underlying behind a share count: shares × the vault's share price. The
 *  two figures can come from different blocks, and both are named. */
export function underlyingProv(
  symbol: string,
  raw: string,
  decimals: number,
  shares: { raw: string; symbol: string },
  sharesBlock: number | null,
  sharePriceRaw: string,
  sharePriceBlock: number | null,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_POSITION_NOTES.worth,
    summary: `${symbol} behind the vault shares — the share count taken to the asset the vault holds`,
    contract: { name: "Metavault (MYT)" },
    formula: "shares × share price",
    via: `convertToAssets(1e18) = ${sharePriceRaw}${sharePriceBlock != null ? ` at block ${sharePriceBlock}` : ""}`,
    verify: { kind: "recompute", text: "Recompute it from the share count and the share price" },
    source: { block: sharesBlock ?? undefined },
    inputs: coordInputs(coords, [
      {
        label: "shares",
        value: readingValue(shares.raw, shares.symbol),
        kind: "chain",
        note: sharesBlock != null ? `counted at block ${sharesBlock}` : "no block stated",
      },
      {
        label: "share price",
        value: `${formatUnitsExact(sharePriceRaw, decimals)} ${symbol}`,
        kind: "chain",
        note: sharePriceBlock != null ? `read at block ${sharePriceBlock}` : "no block stated",
      },
    ]),
    scaling: { raw, from: "call", places: decimals, why: `${symbol} carries ${decimals} decimals` },
  };
}

/** The shares a self-liquidation used on the debt left after its force repay:
 *  `SelfLiquidated.amount` states both parts, so the earmarked part the same
 *  transaction's `ForceRepay` states is taken off (lib/alchemix/self-liquidation.ts). */
export function selfLiquidationRestProv(
  symbol: string,
  split: { totalRaw: bigint; setAsideRaw: bigint; restRaw: bigint },
  coords: AlchemixCoords,
): Provenance {
  const raw = split.restRaw.toString();
  return {
    kind: "chain-derived",
    pclass: "emitted",
    words: ALCHEMIX_EVENT_NOTES.closePaidRest,
    summary: `${symbol} that paid the rest of the debt — the close's amount less the earmarked part its force repay states`,
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA} · SelfLiquidated.amount − ForceRepay.creditToYield`,
    formula: "SelfLiquidated.amount − ForceRepay.creditToYield",
    verify: txVerify(coords),
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: coordInputs(coords, [
      { label: "SelfLiquidated.amount", value: readingValue(split.totalRaw.toString(), symbol), kind: "chain" },
      { label: "ForceRepay.creditToYield", value: readingValue(split.setAsideRaw.toString(), symbol), kind: "chain" },
      { label: "where it went", value: "the market's Transmuter", kind: "chain" },
    ]),
    scaling: { raw, from: "log", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

/** What a self-liquidation did that its logs do not state, measured from the
 *  reading before it (lib/alchemix/self-liquidation.ts): the collateral swept
 *  back to the holder, or the debt the close paid off. */
export function closeFromReadingProv(
  what: "returned" | "debt",
  symbol: string,
  raw: string,
  fromBlock: number,
  coords: AlchemixCoords,
): Provenance {
  const returned = what === "returned";
  return {
    kind: "chain-derived",
    pclass: "state",
    words: returned ? ALCHEMIX_EVENT_NOTES.closeReturned : ALCHEMIX_EVENT_NOTES.closeCleared,
    summary: returned
      ? `${symbol} returned at the close — the collateral read before it, less the shares that paid debt and the fee`
      : `${symbol} paid off at the close — the debt read before it, which the close takes to zero`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at block ${fromBlock}${returned ? " · SelfLiquidated.amount · ForceRepay.protocolFeeTotal" : ""}`,
    formula: returned
      ? `collateral at block ${fromBlock} − SelfLiquidated.amount − ForceRepay.protocolFeeTotal`
      : `debt at block ${fromBlock}`,
    verify:
      returned && coords.txHash
        ? {
            kind: "etherscan",
            href: explorerUrl(coords.chainId, "tx-logs", coords.txHash),
            text: "Match the vault share transfer to the recipient in the close's transaction",
          }
        : { kind: "recompute", text: `Call getCDP(${coords.tokenId}) at block ${fromBlock}` },
    source: { block: coords.blockNumber, txHash: coords.txHash },
    inputs: coordInputs(coords, [
      { label: "reading before the close", value: `block ${fromBlock}`, kind: "chain" },
      ...(returned
        ? [{ label: "where it went", value: "the address the holder named in selfLiquidate", kind: "chain" as const }]
        : []),
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}

// ── The position's health ───────────────────────────────────────────────────
//
// Alchemix states the ratio as LTV, the debt over the collateral's value
// (lib/alchemix/ltv.ts). The Alchemist's getters state the inverse, so each
// receipt shows the raw it read and divides one by it.

/** The LTV: the debt over `totalValue(tokenId)`, both at one block.
 *  `totalValue` is the collateral in debt-token units, where the contract
 *  counts one unit of the underlying as one unit of debt. */
export function ltvProv(
  collateralValueRaw: string,
  debtRaw: string,
  asOfBlock: number,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_POSITION_NOTES.ltv,
    summary: "LTV — the debt over the collateral's value in the underlying, at one block",
    contract: alchemistContract(coords),
    formula: `debt ÷ collateral value = ${ltvExact(Number(debtRaw) / Number(collateralValueRaw))}`,
    via: `totalValue(${coords.tokenId}) and getCDP(${coords.tokenId}) at block ${asOfBlock}`,
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) and totalValue(${coords.tokenId}) at block ${asOfBlock} and divide the debt by the value`,
    },
    source: { block: asOfBlock },
    inputs: coordInputs(coords, [
      { label: "debt", value: debtRaw, kind: "chain", note: "getCDP's debt, 18 decimals" },
      {
        label: "collateral value",
        value: collateralValueRaw,
        kind: "chain",
        note: "totalValue: the vault shares in the underlying, one underlying counted as one unit of debt, 18 decimals",
      },
    ]),
  };
}

/** The line's Max LTV or liquidation threshold: one over the getter the
 *  Alchemist states it as, read at the reading's block. Both getters have
 *  setters, so neither is a constant. */
export function lineRatioProv(
  getter: "minimumCollateralization" | "collateralizationLowerBound",
  raw: string,
  asOfBlock: number,
  coords: AlchemixCoords,
): Provenance {
  const ltv = ltvOfCollateralization(raw);
  return {
    kind: "chain-derived",
    pclass: "state",
    words:
      getter === "minimumCollateralization"
        ? ALCHEMIX_POSITION_NOTES.maxLtv
        : ALCHEMIX_POSITION_NOTES.liquidationThreshold,
    summary:
      getter === "minimumCollateralization"
        ? "Max LTV — a mint or a withdrawal must leave the position's LTV below it"
        : "Liquidation threshold — at or above this LTV, anyone may liquidate the position",
    contract: alchemistContract(coords),
    via: `${getter}() at block ${asOfBlock}`,
    formula: `1 ÷ ${getter}${ltv != null ? ` = 1e18 ÷ ${raw} = ${ltvExact(ltv)}` : ""}`,
    verify: {
      kind: "recompute",
      text: `Call ${getter}() on the Alchemist at block ${asOfBlock} and divide 1e18 by it`,
    },
    source: { block: asOfBlock },
    inputs: coordInputs(coords, [
      {
        label: getter,
        value: raw,
        kind: "chain",
        note: "collateral over debt, 1e18 is 100%; governance can change it",
      },
    ]),
  };
}

/** How many liquidations the line has had, counted over the captured logs. */
export function lineLiquidationsProv(count: number, throughBlock: number | null, coords: AlchemixCoords): Provenance {
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: ALCHEMIX_POSITION_NOTES.marketLiquidations,
    summary: "Liquidations on this market — every Liquidated and BatchLiquidated log captured",
    contract: alchemistContract(coords),
    via: `${ALCHEMIX_VIA}${throughBlock != null ? ` · to block ${throughBlock}` : ""}`,
    verify: { kind: "rollup", text: "It counts the market's captured liquidation logs" },
    source: { block: throughBlock ?? undefined },
    inputs: coordInputs(coords, [{ label: "liquidations", value: printCount(count), kind: "chain-derived" }]),
  };
}

// ── Redemption net, share price, distance to liquidation ─────────────────────

const fmtUnits = (raw: string, places: number, max = 6) => {
  const n = Number(raw) / 10 ** places;
  return numberText(n, { maximumFractionDigits: max });
};

/** One redemption's net for this position, in the underlying
 *  (lib/alchemix/redemption-net): the debt cleared at one underlying each, less
 *  the shares taken at the share price read at the redemption's block. */
export function redemptionNetProv(
  n: Extract<RedemptionNet, { status: "stated" }>,
  syntheticSymbol: string,
  mytSymbol: string,
  underlyingSymbol: string,
  coords: AlchemixCoords,
): Provenance {
  const price = fmtUnits(n.sharePriceRaw, n.underlyingDecimals, 8);
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionNet,
    summary: `Net for this position — the ${syntheticSymbol} debt cleared, valued at 1 ${underlyingSymbol} each as the protocol counts it, less the ${mytSymbol} taken, valued at the share price read at the redemption's block${n.fee && n.fee.bps > 0 ? `. The shares taken include the market's redemption fee (${n.fee.bps / 100}%, ${fmtUnits(n.fee.sharesRaw, 18)} ${mytSymbol})` : ""}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at blocks ${n.fromBlock} and ${n.atBlock}, and the ${mytSymbol} share price at block ${n.atBlock}`,
    formula:
      `debt cleared × 1 − collateral taken × share price ` +
      `= ${fmtUnits(n.clearedRaw, 18)} ${syntheticSymbol} × 1 − ${fmtUnits(n.takenRaw, 18)} ${mytSymbol} × ${price} ${underlyingSymbol} ` +
      `= ${fmtUnits(n.clearedRaw, 18)} − ${fmtUnits(n.takenValueRaw, 18)} = ${fmtUnits(n.netRaw, 18)} ${underlyingSymbol}`,
    verify: { kind: "recompute", text: "Recompute it from the debt cleared, the collateral taken and the share price" },
    source: { block: n.atBlock },
    inputs: coordInputs(coords, [
      {
        label: "debt cleared",
        value: n.clearedRaw,
        kind: "chain",
        note: `getCDP debt at ${n.fromBlock} − at ${n.atBlock}`,
      },
      {
        label: "collateral taken",
        value: n.takenRaw,
        kind: "chain",
        note: `getCDP collateral at ${n.fromBlock} − at ${n.atBlock}, in ${mytSymbol} shares`,
      },
      {
        label: "share price",
        value: n.sharePriceRaw,
        kind: "chain",
        note: `convertToAssets(1e18) at block ${n.atBlock}, ${n.underlyingDecimals} decimals of ${underlyingSymbol}`,
      },
    ]),
  };
}

/** The line's redemption fee inside one redemption's shares taken from this
 *  position (lib/alchemix/redemption-net). The Alchemist sends the Transmuter
 *  shares worth the debt cleared and its fee receiver `protocolFee` bps on top,
 *  so bps ÷ (10,000 + bps) of what a position gives up is the fee. */
export function redemptionFeeProv(
  n: Extract<RedemptionNet, { status: "stated" }>,
  mytSymbol: string,
  underlyingSymbol: string,
  coords: AlchemixCoords,
): Provenance {
  const fee = n.fee!;
  const price = fmtUnits(n.sharePriceRaw, n.underlyingDecimals, 8);
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionFee,
    summary: `Redemption fee — the market's ${fee.bps / 100}% fee, charged on every redemption in ${mytSymbol} on top of the shares the Transmuter gets, and paid to Alchemix's protocol fee receiver. It is the main part of the net`,
    contract: alchemistContract(coords),
    via: `protocolFee() = ${fee.bps} bps · getCDP(${coords.tokenId}) at blocks ${n.fromBlock} and ${n.atBlock} · the ${mytSymbol} share price at block ${n.atBlock}`,
    formula:
      `collateral taken × protocolFee ÷ (10,000 + protocolFee) × share price ` +
      `= ${fmtUnits(n.takenRaw, 18)} ${mytSymbol} × ${fee.bps} ÷ ${10000 + fee.bps} = ${fmtUnits(fee.sharesRaw, 18)} ${mytSymbol}` +
      ` × ${price} = ${fmtUnits(fee.valueRaw, 18)} ${underlyingSymbol}`,
    verify: {
      kind: "recompute",
      text: `In the redemption's transaction, the ${mytSymbol} sent to the protocol fee receiver is ${fee.bps / 100}% of the ${mytSymbol} sent to the Transmuter`,
    },
    source: { block: n.atBlock },
    inputs: coordInputs(coords, [
      {
        label: "protocolFee",
        value: String(fee.bps),
        kind: "chain",
        note: fee.read ? `basis points at this block: ${fee.read}` : "basis points, read from the Alchemist",
      },
      {
        label: "collateral taken",
        value: n.takenRaw,
        kind: "chain",
        note: `getCDP collateral at ${n.fromBlock} − at ${n.atBlock}, in ${mytSymbol} shares`,
      },
      {
        label: "share price",
        value: n.sharePriceRaw,
        kind: "chain",
        note: `convertToAssets(1e18) at block ${n.atBlock}, ${n.underlyingDecimals} decimals of ${underlyingSymbol}`,
      },
      ...(n.restRaw != null
        ? [
            {
              label: "rest of the net",
              value: `${fmtUnits(n.restRaw, 18)} ${underlyingSymbol}`,
              kind: "derived" as const,
              step: true as const,
              note: `the net plus this fee: ${fmtUnits(n.netRaw, 18)} + ${fmtUnits(fee.valueRaw, 18)}`,
            },
          ]
        : []),
    ]),
  };
}

/** The position's redemptions' nets summed. */
export function redemptionNetTotalProv(
  /** When each redemption summed ran, in unix seconds. */
  times: readonly number[],
  underlyingSymbol: string,
  coords: AlchemixCoords,
  fee: { bps: number | null; valueRaw: string } | null = null,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionsNet,
    summary: `Net for this position across its redemptions, in ${underlyingSymbol} — the sum of each redemption's net`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) either side of each redemption, and the share price at each redemption's block`,
    formula: "Σ (debt cleared × 1 − shares taken × share price)",
    verify: { kind: "rollup", text: "It rolls up the redemptions on the timeline; each carries a receipt." },
    inputs: coordInputs(coords, [
      ...sumRowsOf(times, { of: "redemptions" }),
      ...(fee && fee.valueRaw !== "0"
        ? [
            {
              label: "of which the redemption fee",
              value: `−${formatUnitsExact(fee.valueRaw, 18)} ${underlyingSymbol}`,
              kind: "chain-derived" as const,
              note: fee.bps != null ? `${fee.bps / 100}%` : "at each redemption's rate",
            },
          ]
        : []),
    ]),
  };
}

/** The MYT's share price: one share in the underlying, read at a block. */
export function sharePriceProv(
  mytSymbol: string,
  underlyingSymbol: string,
  raw: string,
  decimals: number,
  asOfBlock: number | null,
  mytAddress: string | null,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: ALCHEMIX_POSITION_NOTES.sharePrice,
    summary: `${mytSymbol} share price — what one share is worth in ${underlyingSymbol}, which moves as the vault earns or loses`,
    contract: { name: `${mytSymbol} (Morpho Vault V2)`, ...(mytAddress ? { address: mytAddress } : {}) },
    via: `convertToAssets(1e18)${asOfBlock != null ? ` at block ${asOfBlock}` : ""}`,
    verify: {
      kind: "recompute",
      text: `Call convertToAssets(1e18) on the ${mytSymbol} vault${asOfBlock != null ? ` at block ${asOfBlock}` : ""}`,
    },
    ...(asOfBlock != null ? { source: { block: asOfBlock } } : {}),
    inputs: coordInputs(coords),
    scaling: { raw, from: "call", places: decimals, why: `${underlyingSymbol} carries ${decimals} decimals` },
  };
}

/** The synthetic at the value the protocol counts it at. */
export const countedAtProv = (sym: string, underlyingSymbol: string): Provenance => ({
  kind: "derived",
  words: ALCHEMIX_POSITION_NOTES.countedAt,
  summary: `${sym} as Alchemix counts it — each ${sym} of debt is one ${underlyingSymbol}, the protocol's accounting value. Its market price can differ.`,
  formula: `1 ${sym} = 1 ${underlyingSymbol}`,
});

/** The liquidation threshold as a receipt's step, worked from its getter. */
export function thresholdRow(lowerBoundRaw: string): ProvInput {
  const threshold = ltvOfCollateralization(lowerBoundRaw);
  return {
    label: "liquidation threshold",
    value: threshold != null ? ltvExact(threshold) : "—",
    kind: "derived",
    step: true,
    note: "1 ÷ collateralizationLowerBound, to 4 decimal places",
  };
}

/** How far the share price could fall before the liquidation threshold. */
export function liquidationDistanceProv(
  collateralizationRaw: string,
  lowerBoundRaw: string,
  fall: number,
  asOfBlock: number,
  coords: AlchemixCoords,
): Provenance {
  const ltv = ltvOfCollateralization(collateralizationRaw);
  const threshold = ltvOfCollateralization(lowerBoundRaw);
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_POSITION_NOTES.drop,
    summary:
      "Distance to liquidation — the fall in the vault's share price that would take this position's LTV to the liquidation threshold. Debt and collateral are counted in one underlying, so the LTV moves with the share price alone",
    contract: alchemistContract(coords),
    via: `totalValue(${coords.tokenId}), getCDP(${coords.tokenId}) and collateralizationLowerBound() at block ${asOfBlock}`,
    formula: `1 − LTV ÷ liquidation threshold${ltv != null && threshold != null ? ` = 1 − ${ltvExact(ltv)} ÷ ${ltvExact(threshold)}` : ""} = ${numberText(fall * 100, { maximumFractionDigits: 4 })}%`,
    verify: { kind: "recompute", text: "Recompute it from the LTV and the liquidation threshold beside it" },
    source: { block: asOfBlock },
    inputs: coordInputs(coords, [
      {
        label: "totalValue ÷ debt",
        value: collateralizationRaw,
        kind: "chain-derived",
        note: "1e18 is 100%",
      },
      ...(ltv != null
        ? [
            {
              label: "LTV",
              value: ltvExact(ltv),
              kind: "derived" as const,
              step: true as const,
              note: "1 ÷ (totalValue ÷ debt), to 4 decimal places",
            },
          ]
        : []),
      {
        label: "collateralizationLowerBound",
        value: lowerBoundRaw,
        kind: "chain",
        note: "1e18 is 100%",
      },
      thresholdRow(lowerBoundRaw),
    ]),
  };
}

/** The net's absence: the reading at the redemption's block carries no share
 *  price, so the collateral taken has no value in the underlying there. */
export function redemptionNetUnavailableProv(atBlock: number, coords: AlchemixCoords): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: ALCHEMIX_EVENT_NOTES.redemptionNetNone,
    summary:
      "Net not stated — the reading at this redemption's block carries no share price, so the collateral taken cannot be valued in the underlying there",
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at block ${atBlock}, with no share price beside it`,
    verify: { kind: "none", text: "There is no figure to check" },
    source: { block: atBlock },
    inputs: coordInputs(coords),
  };
}

/** LTV at one reading: the reading's debt over its share count valued at
 *  the share price stored with it. The same ratio the position card reads
 *  from `totalValue`, taken here from the stored reading so a past block has
 *  one. */
export function readingLtvProv(
  collateralRaw: string,
  sharePriceRaw: string,
  debtRaw: string,
  atBlock: number,
  underlyingDecimals: number,
  mytSymbol: string,
  underlyingSymbol: string,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: beforeEvent(atBlock, coords) ? ALCHEMIX_EVENT_NOTES.ltvLast : ALCHEMIX_EVENT_NOTES.ltv,
    summary: `LTV at block ${atBlock} — the debt over the ${mytSymbol} held, valued in ${underlyingSymbol} at the share price read with it, one debt unit counted as one ${underlyingSymbol}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) and the ${mytSymbol} share price at block ${atBlock}`,
    formula: "debt ÷ (collateral × share price)",
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) and the vault's convertToAssets(1e18) at block ${atBlock}, then divide the debt by the collateral's value`,
    },
    source: { block: atBlock },
    inputs: coordInputs(coords, [
      { label: "debt", value: debtRaw, kind: "chain", note: "getCDP debt, 18 decimals" },
      {
        label: "collateral",
        value: collateralRaw,
        kind: "chain",
        note: `getCDP collateral, ${mytSymbol} shares, 18 decimals`,
      },
      {
        label: "share price",
        value: sharePriceRaw,
        kind: "chain",
        note: `convertToAssets(1e18), ${underlyingDecimals} decimals of ${underlyingSymbol}`,
      },
    ]),
  };
}

/** The collateral's value at one reading: the share count at the share price
 *  stored with it. */
export function readingCollateralValueProv(
  collateralRaw: string,
  sharePriceRaw: string,
  atBlock: number,
  underlyingDecimals: number,
  mytSymbol: string,
  underlyingSymbol: string,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: beforeEvent(atBlock, coords) ? ALCHEMIX_EVENT_NOTES.worthLast : ALCHEMIX_EVENT_NOTES.worth,
    summary: `Collateral at block ${atBlock}, in ${underlyingSymbol} — the ${mytSymbol} held, valued at the share price read with it`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) and the ${mytSymbol} share price at block ${atBlock}`,
    formula: "collateral × share price",
    verify: {
      kind: "recompute",
      text: `Call getCDP(${coords.tokenId}) and the vault's convertToAssets(1e18) at block ${atBlock}, then multiply`,
    },
    source: { block: atBlock },
    inputs: coordInputs(coords, [
      {
        label: "collateral",
        value: collateralRaw,
        kind: "chain",
        note: `getCDP collateral, ${mytSymbol} shares, 18 decimals`,
      },
      {
        label: "share price",
        value: sharePriceRaw,
        kind: "chain",
        note: `convertToAssets(1e18), ${underlyingDecimals} decimals of ${underlyingSymbol}`,
      },
    ]),
  };
}

/** A figure carried to a block with no reading of its own, from the reading
 *  in force there. Debt and collateral step only at blocks the sweep reads
 *  (decisions/0032 point 5), so the row in force at a block states them at
 *  that block. Earmarked debt grows every block and is never carried. */
export function carriedReadingProv(
  label: string,
  symbol: string,
  raw: string,
  readBlock: number,
  eventBlock: number,
  coords: AlchemixCoords,
): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: label === "Debt" ? ALCHEMIX_EVENT_NOTES.owedUnchanged : ALCHEMIX_EVENT_NOTES.heldUnchanged,
    summary: `${label} — unchanged since this position's reading at block ${readBlock}, the one in force at block ${eventBlock}`,
    contract: alchemistContract(coords),
    via: `getCDP(${coords.tokenId}) at block ${readBlock}`,
    verify: { kind: "recompute", text: `Call getCDP(${coords.tokenId}) at block ${eventBlock}` },
    source: { block: readBlock },
    inputs: coordInputs(coords, [
      {
        label: "why it carries",
        value: `no step between blocks ${readBlock} and ${eventBlock}`,
        kind: "chain",
        note: "debt and collateral move only at the position's own axis-moving events and the market's redemptions, and every such block carries a reading",
      },
    ]),
    scaling: { raw, from: "call", places: 18, why: `${symbol} carries 18 decimals` },
  };
}
