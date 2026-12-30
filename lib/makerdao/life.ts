// A Maker vault's last life as its overview tells it, read from the
// Lifetime flows replay (`replayMaker`): when it filled and emptied, the
// stability fee its debt built, and what liquidations seized and cleared.
// A vault that emptied can take a new deposit; the life is the last. Collateral
// an auction handed back, put into the emptied vault and taken out again, is
// the end of the life the liquidation closed.

import { digitsAbs, digitsOf, digitsSum } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { MAKER_STATUS_DUST } from "@/lib/makerdao/asset-catalog";
import type { MakerAuctionOutcome, MakerAuctionRead } from "@/lib/makerdao/chain-history-types";
import { MK, type MakerReplayed } from "@/lib/makerdao/flows";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { MAKER_VAULT_NOTES, sinceReopened } from "@/lib/makerdao/receipt-notes";
import { lastLife } from "@/lib/shared/last-life";
import { priceOperand } from "@/lib/shared/price-operand";
import { sumRowsOf } from "@/lib/shared/sum-receipt";

/** A liquidation (grab) as the overview dates it. */
export interface MakerGrab {
  /** Unix seconds. */
  at: number;
  block: number;
  /** Its transaction, lowercased; null for a row that names none. */
  tx: string | null;
}

export interface MakerLife {
  /** Unix seconds of the row that filled the vault. */
  from: number;
  /** Unix seconds of the row that emptied it; null while open. */
  to: number | null;
  /** The stability fee the debt built between the life's rows. */
  fee: number;
  /** What the life's liquidations (grabs) seized and cleared. */
  seized: number;
  cleared: number;
  grabs: MakerGrab[];
  /** The liquidations of the lives before it. */
  earlier: MakerGrab[];
  /** The vault held something before this life and was emptied. */
  reopened: boolean;
  /** The most it held and owed at any of its rows. */
  peakInk: number;
  peakDebt: number;
  rows: number;
  /** What was seized in every digit; undefined where a row's are not known. */
  seizedDigits?: DecimalSum;
  /** Unix seconds of the rows each figure adds up. */
  times: Record<"fee" | "seized" | "cleared", number[]>;
}

type AuctionReads = ReadonlyMap<string, MakerAuctionRead>;

const sum = (rows: readonly MakerReplayed[], bucket: string) =>
  rows.reduce((t, r) => t + r.legs.filter((l) => l.bucket === bucket).reduce((a, l) => a + l.amount, 0), 0);

/** The times of the rows with a leg in a bucket. */
const timesOf = (rows: readonly MakerReplayed[], bucket: string) =>
  rows.filter((r) => r.legs.some((l) => l.bucket === bucket)).map((r) => r.ev.ts);

const grabsOf = (rows: readonly MakerReplayed[]): MakerGrab[] =>
  rows
    .filter((r) => r.ev.kind === "grab")
    .map((r) => ({ at: r.ev.ts, block: r.ev.block, tx: r.ev.tx?.toLowerCase() ?? null }));

/** The row put back what auction `a` returned, in the transaction that settled
 *  it: LockStake's engine does so, less its exit fee. */
const settledBack = (r: MakerReplayed, a: MakerAuctionRead | undefined) =>
  a?.kind === "clipper" &&
  a.settledAt != null &&
  r.ev.kind === "frob" &&
  r.ev.ts === a.settledAt &&
  r.ev.dink > 0 &&
  r.ev.dink <= Number(a.leftoverInk);

/** The rows from `start` put in what an auction returned and took it out, a
 *  trace aside, and nothing else. Where the auction of the liquidation before
 *  them has no terms read, a deposit within what it seized counts as its. */
function onlyReturned(replayed: readonly MakerReplayed[], start: number, end: number, auctions?: AuctionReads) {
  const life = replayed.slice(start, end + 1);
  const before = replayed[start - 1].ev;
  const read = before.tx ? auctions?.get(before.tx.toLowerCase()) : undefined;
  const unread = auctions != null && before.kind === "grab" && read?.kind !== "clipper";
  return (
    (life[0].ev.returned || settledBack(life[0], read) || (unread && life[0].ev.dink <= -before.dink)) &&
    life[life.length - 1].ev.inkAfter <= MAKER_STATUS_DUST &&
    life.every((r, i) => r.ev.debtAfter <= MAKER_STATUS_DUST && (i === 0 || r.ev.returned || r.ev.dink <= 0))
  );
}

/** The vault holds something by the lifecycle status's dust line. */
const holds = (r: MakerReplayed) => r.ev.inkAfter > MAKER_STATUS_DUST || r.ev.debtAfter > MAKER_STATUS_DUST;

export function makerLife(replayed: readonly MakerReplayed[], auctions?: AuctionReads): MakerLife | null {
  const span = lastLife(replayed, holds);
  if (!span) return null;
  if (span.start > 0 && onlyReturned(replayed, span.start, span.end, auctions))
    return makerLife(replayed.slice(0, span.start), auctions);
  const life = replayed.slice(span.start, span.end + 1);
  const seized = sum(life, MK.seized);
  const took = life.flatMap((r) => (r.ev.kind === "grab" ? [r.ev.dinkExact] : []));
  return {
    from: life[0].ev.ts,
    to: span.emptied ? life[life.length - 1].ev.ts : null,
    fee: sum(life, MK.fee),
    seized,
    seizedDigits: digitsOf(seized, digitsAbs(digitsSum(took))),
    cleared: sum(life, MK.cleared),
    grabs: grabsOf(life),
    earlier: grabsOf(replayed.slice(0, span.start)),
    reopened: replayed.slice(0, span.start).some(holds),
    peakInk: Math.max(...life.map((r) => Math.max(r.ev.inkAfter, r.ev.inkAfter - r.ev.dink))),
    peakDebt: Math.max(...life.map((r) => Math.max(r.ev.debtAfter, r.ev.debtAfter - r.ev.debtChange))),
    rows: life.length,
    times: { fee: timesOf(life, MK.fee), seized: timesOf(life, MK.seized), cleared: timesOf(life, MK.cleared) },
  };
}

/** The vault as its last life has it. The index calls a vault liquidated once
 *  any life was; one filled again and emptied by its owner is closed. An
 *  emptied vault that was filled again has the last life's peaks. */
export function makerLifeView<
  V extends { status: "open" | "closed" | "liquidated"; peakInk: number; peakDebtDai?: number | null },
>(v: V, life: MakerLife | null): V & { peaksOfLastLife?: boolean } {
  if (v.status === "open" || !life || life.to == null || !life.reopened) return v;
  return {
    ...v,
    status: life.grabs.length > 0 ? "liquidated" : "closed",
    peakInk: life.peakInk,
    peakDebtDai: life.peakDebt,
    peaksOfLastLife: true,
  };
}

/** How an emptied vault's last life ended. */
export interface MakerEnding {
  /** What emptied it: a liquidation, its owner, or a move of its collateral
   *  and debt to another vault (Vat fork). Collateral an auction returned and
   *  the owner took out leaves the ending as it was. */
  by: "liquidation" | "owner" | "move";
  /** Unix seconds of the row that emptied it. */
  at: number;
  /** The life's last liquidation; null where it had none. */
  liquidated: MakerGrab | null;
}

/** The ending the vault's whole history gives; null while it holds something. */
export function makerEnding(replayed: readonly MakerReplayed[], auctions?: AuctionReads): MakerEnding | null {
  const span = lastLife(replayed, holds);
  if (!span?.emptied) return null;
  if (span.start > 0 && onlyReturned(replayed, span.start, span.end, auctions))
    return makerEnding(replayed.slice(0, span.start), auctions);
  const last = replayed[span.end].ev;
  return {
    by: last.kind === "fork" ? "move" : last.kind === "grab" ? "liquidation" : "owner",
    at: last.ts,
    liquidated: grabsOf(replayed.slice(span.start, span.end + 1)).pop() ?? null,
  };
}

/** What became of the collateral a liquidation's auction handed back. The
 *  Clipper credits it to the vault's address, unlocked (Vat gem). The owner
 *  puts it into the vault and takes it out again, or takes it straight out of
 *  that balance (flux and exit), which leaves no row. */
export interface MakerReturned {
  /** The liquidation's transaction. */
  tx: string;
  amount: number;
  /** Unix seconds of the row that took it out; null where none did. */
  takenAt: number | null;
  /** No row put it back into the vault. A later deposit of another amount is
   *  new collateral. */
  waiting: boolean;
}

export function makerReturned(replayed: readonly MakerReplayed[], auctions: AuctionReads): MakerReturned[] {
  return replayed.flatMap((g, i) => {
    const tx = g.ev.kind === "grab" ? g.ev.tx?.toLowerCase() : undefined;
    const a = tx ? auctions.get(tx) : undefined;
    if (!tx || a?.kind !== "clipper" || !a.settled) return [];
    const amount = Number(a.leftoverInk);
    if (!(amount > 0)) return [];
    const later = replayed.slice(i + 1);
    const back = later.findIndex(
      (r) => settledBack(r, a) || (r.ev.returned && Math.abs(r.ev.dink - amount) <= 1e-9 * amount),
    );
    // A proxy's withdrawal rounds the amount down.
    const enough = (back < 0 ? amount : later[back].ev.dink) * 0.999;
    const out = back < 0 ? undefined : later.slice(back + 1).find((r) => r.ev.kind !== "frob" || r.ev.dink !== 0);
    return [
      {
        tx,
        amount,
        takenAt: out?.ev.kind === "frob" && -out.ev.dink >= enough ? out.ev.ts : null,
        waiting: back < 0,
      },
    ];
  });
}

/** What the life's auctions came to. `shortfall` and `returned` are null until
 *  every one has settled. */
export interface MakerLifeAuctions {
  auctions: MakerAuctionOutcome[];
  penalty: number;
  shortfall: number | null;
  returned: number | null;
  /** What they sold and raised; null until every one has settled. */
  sold: number | null;
  raised: number | null;
  /** The shortfall and what was returned, in every digit. */
  digits: Partial<Record<"shortfall" | "returned", DecimalSum>>;
}

/** The life's auctions from the page's reads (by transaction). "unread" where
 *  one has not been read; null where there was none, or one is an older Cat
 *  auction, whose terms the read does not hold. */
export function makerLifeAuctions(
  life: Pick<MakerLife, "grabs">,
  reads: AuctionReads,
): MakerLifeAuctions | "unread" | null {
  if (life.grabs.length === 0) return null;
  const txs = new Set(life.grabs.map((g) => g.tx));
  // Two seizures in one transaction share a read, which holds one of them.
  if (txs.has(null) || txs.size !== life.grabs.length) return null;
  const got = life.grabs.map((g) => reads.get(g.tx as string));
  if (got.some((a) => a?.kind === "not-read")) return null;
  if (got.some((a) => a == null)) return "unread";
  const auctions = got as MakerAuctionOutcome[];
  const total = (f: (a: MakerAuctionOutcome) => string) => auctions.reduce((t, a) => t + Number(f(a)), 0);
  const settled = auctions.every((a) => a.settled);
  return {
    auctions,
    penalty: total((a) => a.penaltyDai),
    shortfall: settled ? total((a) => a.shortfallDai) : null,
    returned: settled ? total((a) => a.leftoverInk) : null,
    sold: settled ? total((a) => a.soldInk) : null,
    raised: settled ? total((a) => a.raisedDai) : null,
    digits: {
      shortfall: digitsSum(auctions.map((a) => a.shortfallDai)),
      returned: digitsSum(auctions.map((a) => a.leftoverInk)),
    },
  };
}

// The overview's lifetime figures' receipts.
/** `lastLife`: the vault had been emptied before, and the figure counts since
 *  it was last opened. */
const sinceOpened = (summary: string, lastLife: boolean) =>
  lastLife ? `${summary} Counted since the vault was last opened.` : summary;
/** A figure added up over the replay's rows; `at` is their times. */
const replayProv = (
  words: ReceiptNote,
  summary: string,
  formula: string,
  at: readonly number[],
  lastLife: boolean,
): Provenance => ({
  kind: "derived",
  words: sinceReopened(words, lastLife),
  via: "added up across the vault's Lifetime flows replay",
  summary: sinceOpened(summary, lastLife),
  formula,
  inputs: sumRowsOf(at),
});
export const feeProv = (at: readonly number[], lastLife = false) =>
  replayProv(
    MAKER_VAULT_NOTES.feePaid,
    "Stability fee paid. What the debt grew by between the vault's rows beyond what it drew or repaid: the art at each row times the growth of the Vat's rate since the row before.",
    "Σ (art × rate at the row − debt after the row before)",
    at,
    lastLife,
  );
export const seizedProv = (at: readonly number[], lastLife = false) =>
  replayProv(
    MAKER_VAULT_NOTES.seized,
    "Collateral seized. The collateral the vault's liquidations (Vat grabs) took, added up.",
    "Σ grab collateral moves",
    at,
    lastLife,
  );
/** The debt cleared, with the fee it built and each auction's sale and penalty
 *  as the figure's tip states them. */
export const clearedProv = (
  auctions: readonly MakerAuctionOutcome[],
  fee: number,
  sym: { coll: string; debt: string },
  at: readonly number[],
  lastLife = false,
): Provenance => ({
  ...replayProv(
    MAKER_VAULT_NOTES.cleared,
    "Debt cleared. The debt the vault's liquidations (Vat grabs) took off it, added up.",
    "Σ grab debt moves",
    at,
    lastLife,
  ),
  inputs: [
    ...sumRowsOf(at),
    {
      label: "Stability fee built",
      kind: "derived" as const,
      ...priceOperand(fee, null, {
        unit: sym.debt,
        note: "Σ (art × rate at the row − debt after the row before)",
      }),
    },
    ...auctions.flatMap((a) => [
      {
        label: `auction ${a.auctionId} penalty`,
        value: `${a.penaltyDai} ${sym.debt}`,
        kind: "chain" as const,
        note: "Clipper Kick.tab − Dog Bark.due",
      },
      ...(a.settled
        ? [
            {
              label: `auction ${a.auctionId} sale`,
              value: `${a.soldInk} ${sym.coll} for ${a.raisedDai} ${sym.debt}`,
              kind: "chain" as const,
              note: "Σ Clipper Take lots and Take.owe",
            },
          ]
        : []),
    ]),
  ],
});

/** An auction figure's receipt, each auction's part a row under the formula's word for it. */
const auctionsProv = (
  auctions: readonly MakerAuctionOutcome[],
  symbol: string,
  word: string,
  part: (a: MakerAuctionOutcome) => string,
  t: { words: ReceiptNote; summary: string; via: string },
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  ...t,
  formula: `Σ ${word}`,
  inputs: auctions.map((a) => ({
    label: `auction ${a.auctionId} ${word}`,
    value: `${part(a)} ${symbol}`,
    kind: "chain" as const,
    note: `liquidated at block ${a.block.toLocaleString("en-US")}`,
  })),
});
export const shortfallProv = (auctions: readonly MakerAuctionOutcome[], symbol: string, lastLife = false): Provenance =>
  auctionsProv(auctions, symbol, "tab left", (a) => a.shortfallDai, {
    words: sinceReopened(MAKER_VAULT_NOTES.shortfall, lastLife),
    summary: sinceOpened(
      "Left unpaid. What was still to raise when each auction's collateral ran out, added up.",
      lastLife,
    ),
    via: "Clipper last Take.tab where Take.lot = 0",
  });
export const returnedProv = (
  auctions: readonly MakerAuctionOutcome[],
  symbol: string,
  lastLife = false,
  /** LockStake's engine locks it back, less its exit fee. */
  relocked = false,
): Provenance =>
  auctionsProv(auctions, symbol, "lot left", (a) => a.leftoverInk, {
    words: sinceReopened(relocked ? MAKER_VAULT_NOTES.returnedRelocked : MAKER_VAULT_NOTES.returned, lastLife),
    summary: sinceOpened(
      `Collateral left. What remained when each auction had raised the debt and the penalty, added up; ${relocked ? "the LockStake Engine takes its exit fee from it and locks the rest in the vault" : "the Clipper credits it to the vault's address as unlocked collateral"}.`,
      lastLife,
    ),
    via: "Clipper last Take.lot where Take.tab = 0",
  });

/** The blocks to read the collateral type's state at: each row's, and the
 *  newest folder's last where it is the vault's newest event and leaves the
 *  list within `limit`, over which none is read. */
export function makerIlkBlocks(
  rows: readonly { blockNumber: number }[],
  folders: readonly { lastBlock: number }[] | null | undefined,
  limit: number,
): number[] {
  const blocks = [...new Set(rows.map((r) => r.blockNumber))];
  const last = Math.max(0, ...(folders ?? []).map((f) => f.lastBlock));
  return last > Math.max(0, ...blocks) && blocks.length < limit ? [...blocks, last] : blocks;
}

/** The minimum ratio at the vault's newest event, a served folder's last
 *  included; null where that event's block is not read. */
export function makerMatAtNewest(
  sorted: readonly { blockNumber: number }[],
  folders: readonly { lastBlock: number }[] | null | undefined,
  ilkAt: ReadonlyMap<number, { mat: number | null }>,
): number | null {
  const newest = Math.max(sorted[sorted.length - 1]?.blockNumber ?? 0, ...(folders ?? []).map((f) => f.lastBlock));
  return ilkAt.get(newest)?.mat ?? null;
}
