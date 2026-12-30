// An Alchemist position's latest life as its overview tells it, from the
// replayed rows (lib/alchemix/flows.ts). The position is an NFT that outlives
// what it holds: a deposit into an empty one opens it again, so a life runs
// from the block that left it holding something to the one that left it empty.
// The readings belong to blocks, so a life is found by block and a block's
// rows are never split.
//
// Client-safe.

import { NEAR_DAYS, nearestRead } from "@/lib/shared/near-price";
import type { Provenance, ReceiptNote, ProvInput } from "@/components/shared/provenance";
import { accountLifeRows } from "@/lib/aave-family/account-lives";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import type { SelfLiquidationSplit } from "@/lib/alchemix/self-liquidation";
import { digitsOf, digitsSum, negated } from "@/lib/shared/figure-receipt";
import { formatExact, formatExactDecimal, formatUnitsExact, type DecimalSum } from "@/lib/utils/format";
import { AX, type AlchemixFlowEvent, type AlchemixFlowReplay } from "@/lib/alchemix/flows";
import { latestLife, type LatestLife } from "@/lib/shared/latest-life";
import { ALCHEMIX_EVENT_NOTES, ALCHEMIX_POSITION_NOTES } from "@/lib/alchemix/receipt-notes";

const DUST = 1e-12;

export type AlchemixEnding = "collateral" | "repaid" | "redeemed" | "liquidated";

export interface AlchemixLife {
  /** Unix seconds of its first and last block; `to` null while it is open. */
  from: number;
  to: number | null;
  /** When the life before it ended; null where it is the first. */
  reopenedAfter: number | null;
  /** The highest readings: the deposit in the underlying, over the days with a
   *  share price near them (null where no day it held shares has one), the debt in the
   *  synthetic. */
  peakDeposit: number | null;
  /** The days with a reading that held shares and no share price near it. */
  depositDaysLeftOut: number;
  peakDebt: number;
  /** The reading each peak stands at. */
  peakAt: Record<"deposit" | "debt", PeakReading>;
  minted: number;
  /** The debt the owner cleared; null where a repay's figure is unstated. */
  paid: number | null;
  /** The debt redemptions cleared and the shares they took; null where one of
   *  them has no figure. */
  redeemed: number | null;
  redeemedShares: number | null;
  /** The debt liquidations cleared; null where one of them has no figure. */
  liquidated: number | null;
  /** Each partial or whole liquidation's time. */
  liquidations: number[];
  /** What emptied it; null while it is open. */
  ending: AlchemixEnding | null;
  /** The summed figures in every digit, where the rows hold them. */
  digits: Partial<Record<"minted" | "paid" | "redeemed" | "liquidated", DecimalSum>>;
  /** When the events each sum adds ran, in unix seconds. */
  times: Record<"minted" | "paid" | "redeemed" | "redeemedShares" | "liquidated", number[]>;
}

/** What a block's reading states, for a peak's receipt. */
export interface PeakReading {
  block: number;
  shares: number;
  price: number | null;
  priceBlock: number;
  debt: number;
  debtExact?: string;
}

export interface AlchemixLifeRead {
  life: AlchemixLife | null;
  /** The liquidations of the lives before it. */
  earlier: LatestLife["earlier"];
}

interface BlockRow {
  block: number;
  timestamp: number;
  holds: boolean;
  liquidated: boolean;
  /** The debt a batch liquidation cleared, whose log names no position. */
  batchDebt: number;
  batchExact?: string;
  shares: number;
  debt: number;
  debtExact?: string;
  price: number | null;
  /** The block of the reading the share price is from. */
  priceBlock: number;
  rows: AlchemixFlowEvent[];
}

const legSum = (legs: readonly { bucket: string; amount: number }[], keys: readonly string[]) =>
  legs.reduce((s, l) => (keys.includes(l.bucket) ? s + l.amount : s), 0);

const dayOf = (ts: number) => Math.floor(ts / 86_400);

const isLiquidation = (e: AlchemixFlowEvent) => e.kind === "liquidated";

function byBlock(rows: readonly AlchemixFlowEvent[]): BlockRow[] {
  const out: BlockRow[] = [];
  let [shares, debt] = [0, 0];
  let debtExact: string | undefined = "0";
  for (const r of rows) {
    if (r.reading) {
      shares = r.reading.shares;
      debt = r.reading.debt;
      debtExact = r.reading.debtExact;
    }
    const own = r.reading?.sharePrice ?? null;
    const priced = own != null ? { price: own, priceBlock: r.block } : {};
    const at = { holds: shares > DUST || debt > DUST, shares, debt, debtExact, ...priced };
    const last = out.at(-1);
    if (last?.block === r.block) {
      last.rows.push(r);
      Object.assign(last, at, { liquidated: last.liquidated || isLiquidation(r) });
    } else
      out.push({
        block: r.block,
        timestamp: r.ts,
        liquidated: isLiquidation(r),
        batchDebt: 0,
        rows: [r],
        price: null,
        priceBlock: r.block,
        ...at,
      });
  }
  // A block with no share price takes the nearest one read within 7 days, and none past that.
  const reads = out.flatMap((b) =>
    b.price != null ? [{ at: b.timestamp, day: dayOf(b.timestamp), price: b.price, block: b.block }] : [],
  );
  for (const b of out)
    if (b.price == null) {
      const near = nearestRead(reads, b.timestamp).read;
      if (near) [b.price, b.priceBlock] = [near.price, near.block];
    }
  // A redemption or a batch liquidation names no position in its log. A block
  // that emptied this one with no event of its own is the redemption's, unless
  // a batch liquidation stands in it or since the reading before. That log
  // names none of the positions it took, so one that took others alone still
  // makes such an end a liquidation.
  let batch = false;
  out.forEach((b, i) => {
    const before = out[i - 1];
    batch ||= b.rows.some((r) => r.kind === "batch_liquidated");
    const batched = batch;
    if (b.rows.some((r) => r.reading)) batch = false;
    if (b.holds || !before?.holds || b.rows.some((r) => r.scope === "position")) return;
    if (!batched && b.rows.some((r) => r.kind === "redemption")) return;
    b.liquidated = true;
    b.batchDebt = Math.max(0, before.debt - b.debt - b.rows.reduce((t, r) => t + legSum(r.legs, [AX.redeemedDebt]), 0));
    const redeemed = b.rows.flatMap((r) => r.legs.filter((l) => l.bucket === AX.redeemedDebt));
    b.batchExact = digitsSum([
      before.debtExact,
      negated(b.debtExact),
      ...redeemed.map((l) => negated(l.exact)),
    ])?.digits;
  });
  return out;
}

function endingOf(b: BlockRow): AlchemixEnding {
  if (b.rows.some((r) => r.kind === "self_liquidated")) return "collateral";
  if (b.liquidated) return "liquidated";
  return b.rows.some((r) => r.scope === "position") ? "repaid" : "redeemed";
}

/** `open`: the position holds or owes something now. No life where the rows
 *  have not reached the one that is open, or do not end the one that is not. */
export function alchemixLifeOf(replay: AlchemixFlowReplay | null, open: boolean): AlchemixLifeRead {
  const blocks = replay ? byBlock(replay.rows) : [];
  const last = latestLife(blocks, open);
  const earlier = last?.earlier ?? null;
  if (!replay || !last || last.from == null || (!open && last.to == null)) return { life: null, earlier };
  const lives = accountLifeRows(blocks, 0);
  const span = lives[lives.length - 1];
  const within = blocks.slice(span.first, span.last + 1);
  const ids = new Set(within.flatMap((b) => b.rows.map((r) => r.id)));
  const rows = replay.replayed.filter((r) => ids.has(r.ev.id));
  // The repay a liquidation makes first is the liquidator's, as is the rest.
  const forced = new Set(within.flatMap((b) => (b.liquidated ? b.rows.map((r) => r.id) : [])));
  const [theirs, own] = [rows.filter((r) => forced.has(r.ev.id)), rows.filter((r) => !forced.has(r.ev.id))];
  const sumOf = (of: typeof rows, ...keys: string[]) => of.reduce((t, r) => t + legSum(r.legs, keys), 0);
  const digits = (n: number, of: typeof rows, keys: readonly string[], more: (string | undefined)[] = []) =>
    digitsOf(
      n,
      digitsSum([...of.flatMap((r) => r.legs.flatMap((l) => (keys.includes(l.bucket) ? [l.exact] : []))), ...more]),
    );
  const PAID = [AX.burned, AX.repaid, AX.forcedDebt, AX.closedDebt];
  const LIQUIDATED = [AX.liquidatedDebt, AX.forcedDebt];
  const timesOf = (of: typeof rows, ...keys: string[]) =>
    of.filter((r) => r.legs.some((l) => keys.includes(l.bucket))).map((r) => r.ev.ts);
  const minted = sumOf(rows, AX.minted);
  const paid = sumOf(own, ...PAID);
  const redeemed = sumOf(rows, AX.redeemedDebt);
  const liquidated = sumOf(theirs, ...LIQUIDATED) + within.reduce((t, b) => t + b.batchDebt, 0);
  const unstated = (redemption: boolean, side: "collateral" | "debt") =>
    rows.some((r) => (r.ev.kind === "redemption") === redemption && r.ev.unstated.some((u) => u.side === side));
  const top = (of: (b: BlockRow) => number) => within.reduce((a, b) => (of(b) > of(a) ? b : a));
  const [deposit, debt] = [top((b) => b.shares * (b.price ?? 0)), top((b) => b.debt)];
  const worth = deposit.shares * (deposit.price ?? 0);
  const depositDaysLeftOut = new Set(
    within.flatMap((b) => (b.price == null && b.shares > DUST ? [dayOf(b.timestamp)] : [])),
  ).size;
  const reading = ({ block, shares, price, priceBlock, debt, debtExact }: BlockRow): PeakReading => ({
    block,
    shares,
    price,
    priceBlock,
    debt,
    ...(debtExact != null ? { debtExact } : {}),
  });
  return {
    life: {
      from: last.from,
      to: last.to,
      reopenedAfter: lives.length > 1 ? lives[lives.length - 2].to : null,
      depositDaysLeftOut,
      // Shares held on days with no price alone: how much they were worth is not known.
      peakDeposit: (deposit.shares > DUST && worth > 0) || depositDaysLeftOut === 0 ? worth : null,
      peakDebt: debt.debt,
      peakAt: { deposit: reading(deposit), debt: reading(debt) },
      minted,
      paid: unstated(false, "debt") ? null : paid,
      redeemed: unstated(true, "debt") ? null : redeemed,
      redeemedShares: unstated(true, "collateral") ? null : sumOf(rows, AX.redeemedColl),
      liquidated: theirs.some((r) => r.ev.unstated.some((u) => u.side === "debt")) ? null : liquidated,
      liquidations: within.filter((b) => b.liquidated).map((b) => b.timestamp),
      times: {
        minted: timesOf(rows, AX.minted),
        paid: timesOf(own, ...PAID),
        redeemed: timesOf(rows, AX.redeemedDebt),
        redeemedShares: timesOf(rows, AX.redeemedColl),
        liquidated: within.filter((b) => b.liquidated).map((b) => b.timestamp),
      },
      ending: last.to == null ? null : endingOf(within[within.length - 1]),
      digits: {
        minted: digits(minted, rows, [AX.minted]),
        paid: digits(paid, own, PAID),
        redeemed: digits(redeemed, rows, [AX.redeemedDebt]),
        liquidated: digits(
          liquidated,
          theirs,
          LIQUIDATED,
          within.flatMap((b) => (b.batchDebt > 0 ? [b.batchExact] : [])),
        ),
      },
    },
    earlier,
  };
}

const prov = (
  words: ReceiptNote,
  summary: string,
  basis: Pick<Provenance, "formula" | "rule" | "inputs">,
): Provenance => ({
  kind: "derived",
  via: "from the position's events and the readings at their blocks, since it was last opened",
  words,
  summary,
  ...basis,
});
/** A sum over the life's events, given when each ran. */
const sum =
  (words: ReceiptNote, summary: string, formula: string, of?: string) =>
  (times: readonly number[]): Provenance =>
    prov(words, summary, { formula, inputs: sumRowsOf(times, of ? { of } : {}) });
const shares = (label: string, raw: bigint | null, sym: string, step?: true): ProvInput => ({
  label,
  value: raw == null ? "—" : `${formatUnitsExact(raw.toString(), 18)} ${sym}`,
  kind: step ? "derived" : "chain",
  ...(step ? { step } : {}),
});

const atReading = (label: string, value: string, block: number): ProvInput => ({
  label,
  value,
  kind: "chain",
  pclass: "state",
  note: `the reading at block ${block.toLocaleString("en-US")}`,
});

/** The receipts of the figures a life states. */
export const ALCHEMIX_LIFE_PROV = {
  peakDeposit: (at: PeakReading, myt: string, under: string, daysLeftOut: number) =>
    prov(
      ALCHEMIX_POSITION_NOTES.peakDeposit,
      `Peak deposit. The highest worth of the position's vault shares at a reading${daysLeftOut > 0 ? ", over the days with a share price" : ""}: the shares getCDP states, at the share price ${at.priceBlock === at.block ? "read with them" : `nearest them within ${NEAR_DAYS} days`}.`,
      {
        formula: "shares × share price",
        inputs: [
          atReading("shares", `${formatExact(at.shares)} ${myt}`, at.block),
          atReading("share price", `${formatExact(at.price ?? 0)} ${under}`, at.priceBlock),
          ...(daysLeftOut > 0
            ? [
                {
                  label: "days left out",
                  value: daysLeftOut.toLocaleString("en-US"),
                  kind: "derived" as const,
                  note: `days with a reading and no share price within ${NEAR_DAYS} days, so the peak may have been higher`,
                },
              ]
            : []),
        ],
      },
    ),
  // A rule: one reading's debt, read as it is.
  peakDebt: (at: PeakReading, sym: string) =>
    prov(ALCHEMIX_POSITION_NOTES.peakDebt, "Peak debt. The highest debt getCDP states at a reading on the timeline.", {
      rule: "the highest debt at any reading",
      inputs: [
        atReading(
          "debt",
          `${at.debtExact != null ? formatExactDecimal(at.debtExact) : formatExact(at.debt)} ${sym}`,
          at.block,
        ),
      ],
    }),
  /** Beside the peak deposit's "—". */
  noPeakDeposit: prov(
    ALCHEMIX_POSITION_NOTES.peakDepositNone,
    `Peak deposit. No figure: no day the position held shares has a share price within ${NEAR_DAYS} days.`,
    {
      rule: "shares × share price, at the highest reading",
    },
  ),
  minted: sum(
    ALCHEMIX_POSITION_NOTES.borrowed,
    "Minted. The amounts of the position's Mint events.",
    "Σ each Mint event's amount",
  ),
  paid: sum(
    ALCHEMIX_POSITION_NOTES.paid,
    "Paid off by the owner. The debt cleared by burns, by repayments in vault shares and by a close with the collateral.",
    "Σ debt cleared by Burn, Repay and SelfLiquidated events",
  ),
  redeemed: sum(
    ALCHEMIX_POSITION_NOTES.redeemed,
    "Cleared by redemptions. The debt before each redemption on the timeline less the debt after it, two getCDP readings.",
    "Σ (debt before − debt after) over the redemptions",
    "redemptions",
  ),
  liquidated: sum(
    ALCHEMIX_POSITION_NOTES.liquidated,
    "Cleared by liquidation. The debt before each liquidation less the debt after it, two getCDP readings.",
    "Σ (debt before − debt after) over the liquidations",
    "liquidations",
  ),
  redeemedShares: sum(
    ALCHEMIX_POSITION_NOTES.redeemedShares,
    "Taken by redemptions. The vault shares before each redemption on the timeline less the shares after it, two getCDP readings.",
    "Σ (shares before − shares after) over the redemptions",
    "redemptions",
  ),
  closePaid: (s: Pick<SelfLiquidationSplit, "totalRaw" | "feeRaw">, sym: string) =>
    prov(
      ALCHEMIX_EVENT_NOTES.closePaid,
      "Paid at the close. The vault shares the close used to pay the debt, its fee included.",
      {
        formula: "SelfLiquidated's shares + ForceRepay's fee",
        inputs: [shares("SelfLiquidated's shares", s.totalRaw, sym), shares("ForceRepay's fee", s.feeRaw, sym)],
      },
    ),
  closeReturned: (s: Pick<SelfLiquidationSplit, "totalRaw" | "feeRaw" | "beforeRaw">, sym: string) =>
    prov(
      ALCHEMIX_EVENT_NOTES.closeReturned,
      "Returned at the close. The vault shares the position held at the reading before the close, less those that paid the debt.",
      {
        formula: "shares before the close − shares paid",
        inputs: [
          shares("shares before the close", s.beforeRaw, sym),
          shares("shares paid", s.totalRaw + s.feeRaw, sym, true),
        ],
      },
    ),
};
