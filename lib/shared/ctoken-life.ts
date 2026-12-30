// A cToken-family account's last life as its overview tells it (Compound V2,
// Moonwell), from the page's Lifetime flows replay (lib/shared/ctoken-flows.ts):
// when it last started from nothing and when that ended
// (lib/aave-family/account-lives.ts), and the interest it paid and earned
// and what liquidations seized within it, in dollars at each event's oracle
// price. A market under a cent at its last price counts as empty, as the
// card's dust split does.
//
// Client-safe.

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import type { SumSpan } from "@/lib/shared/sum-receipt";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { accountLifeRows, type AccountLife, type AccountLifeRows } from "@/lib/aave-family/account-lives";
import { CT, type CTokenFlowReplay } from "@/lib/shared/ctoken-flows";
import type { LeftOut } from "@/lib/shared/flows-sum";
import { linesSince, type PeakLine } from "@/lib/shared/ctoken-peaks";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";

/** Under a cent, a balance is dust. */
const DUST_USD = 0.01;
/** A balance in a market no row priced is held above this many tokens. */
const DUST_TOKENS = 1e-9;

/** The page's Lifetime flows, as the family's flows hook gives them. */
export interface CTokenFlows {
  read: FlowsRead;
  replay: CTokenFlowReplay | null;
}

/** A total in dollars, or "unpriced" where an event behind it has no price. */
export type CTokenTotal = number | "unpriced";

export interface CTokenLife extends AccountLife {
  /** The account emptied and started again before this life. */
  reopened: boolean;
  /** A market moved debt within the life. */
  borrowed: boolean;
  paid: CTokenTotal;
  earned: CTokenTotal;
  seized: CTokenTotal;
  /** The totals that leave out events with no price. */
  leftOut?: Partial<Record<"paid" | "earned" | "seized", LeftOut>>;
  /** How many events each total adds and their dates; absent where not known. */
  spans?: Record<"paid" | "earned" | "seized", SumSpan>;
  /** Liquidations within the life, one per transaction. */
  liquidations: number;
}

/** Each life, from every market's balances after each row, with its rows'
 *  positions in `replay.replayed`. A life ends when the account empties,
 *  however soon it starts again (rails-ops
 *  reference/events-and-liquidations-across-protocols.md). */
export function ctokenLives(replay: CTokenFlowReplay): AccountLifeRows[] {
  const held = new Map<string, { supply: number; debt: number; price: number }>();
  return accountLifeRows(
    replay.replayed.map((r) => {
      const m = r.ev.market;
      const last = held.get(m);
      held.set(m, { supply: r.supply, debt: r.debt, price: r.price > 0 ? r.price : (last?.price ?? 0) });
      const holds = [...held.values()].some((b) =>
        b.price > 0 ? (b.supply + b.debt) * b.price >= DUST_USD : b.supply + b.debt > DUST_TOKENS,
      );
      return { timestamp: r.ev.ts, holds };
    }),
    0,
  );
}

/** What the life's rows paid, earned and lost to liquidations, by the family's
 *  bucket keys. A row with no price is left out and counted where it names its
 *  asset (`leftOut`); any other leaves its total unpriced. */
export function lifeTotals(
  rows: readonly {
    ts: number;
    price: number;
    legs: readonly { bucket: string; amount: number }[];
    leftOut?: string;
  }[],
  keys: { paid: string; earned: string; seized: string },
): Pick<CTokenLife, "paid" | "earned" | "seized" | "leftOut" | "spans"> {
  const leftOut: NonNullable<CTokenLife["leftOut"]> = {};
  const spans: NonNullable<CTokenLife["spans"]> = {
    paid: { events: null },
    earned: { events: null },
    seized: { events: null },
  };
  const total = (key: "paid" | "earned" | "seized"): CTokenTotal => {
    const bucket = keys[key];
    let sum = 0;
    const added: number[] = [];
    const left: LeftOut = [];
    for (const r of rows)
      for (const l of r.legs) {
        if (l.bucket !== bucket) continue;
        if (r.price > 0) {
          sum += l.amount * r.price;
          added.push(r.ts);
        } else if (r.leftOut) left.push({ symbol: r.leftOut, events: 1 });
        else return "unpriced";
      }
    if (left.length > 0 && added.length === 0) return "unpriced";
    if (left.length > 0) leftOut[key] = left;
    spans[key] = { events: added.length, first: added[0], last: added.at(-1) };
    return sum;
  };
  const totals = { paid: total("paid"), earned: total("earned"), seized: total("seized") };
  return { ...totals, spans, ...(Object.keys(leftOut).length > 0 ? { leftOut } : {}) };
}

/** Whether the account's borrowing ended in a liquidation; false until the
 *  whole history is read. */
export const ctokenEndedInLiquidation = ({ read, replay }: CTokenFlows): boolean =>
  read === "done" &&
  replay != null &&
  endedInLiquidation(
    replay.replayed,
    (r) => r.ev.debtAfter != null,
    (r) => r.ev.kind === "liquidation",
  );

/** The last life; null until the whole history is read, or where no row
 *  left the account holding anything. */
export function ctokenLife(flows: CTokenFlows): CTokenLife | null {
  const { replay } = flows;
  if (flows.read !== "done" || !replay) return null;
  const lives = ctokenLives(replay);
  const last = lives.at(-1);
  if (!last) return null;
  // By row: a seizure in the block a restart shares stays with the life it ended.
  const rows = replay.replayed.slice(last.first, last.last + 1);
  return {
    from: last.from,
    to: last.to,
    reopened: lives.length > 1,
    borrowed: rows.some((r) => r.ev.debtAfter != null),
    ...lifeTotals(
      rows.map((r) => ({ ...r, ts: r.ev.ts, ...(r.price > 0 ? {} : { leftOut: r.ev.symbol }) })),
      { paid: CT.accrued, earned: CT.earned, seized: CT.seized },
    ),
    // A liquidation's debt leg and its seized supply are two rows of one
    // transaction. A row with no hash (a recorded fixture's) goes by its
    // block, where two liquidations would count as one.
    liquidations: new Set(rows.filter((r) => r.ev.kind === "liquidation").map((r) => r.ev.tx ?? r.ev.block)).size,
  };
}

/** A closed account's peak lines since it was last opened, where it had emptied
 *  before; null else, and where the page has not read its whole history. */
export function ctokenLastPeaks<L extends PeakLine>(
  { read, replay }: CTokenFlows,
  lines: { peakSupplies: readonly L[]; peakBorrows: readonly L[] },
): { from: number; peaks: { peakSupplies: L[]; peakBorrows: L[] } } | null {
  if (read !== "done" || !replay) return null;
  const lives = ctokenLives(replay);
  const last = lives.at(-1);
  if (!last || last.to == null || lives.length < 2) return null;
  const decimals = new Map([...lines.peakSupplies, ...lines.peakBorrows].map((l) => [l.market, l.decimals]));
  const peaks = linesSince(
    replay.replayed.slice(last.first, last.last + 1).flatMap(({ ev }) => {
      if (!ev.exact) return [];
      const { side, before, after } = ev.exact;
      return [
        {
          market: ev.market,
          decimals: decimals.get(ev.market) ?? 18,
          side,
          ...(side === "supply"
            ? { supplyBefore: before, supplyAfter: after }
            : { debtBefore: before, debtAfter: after }),
        } as const,
      ];
    }),
    lines,
  );
  return peaks && { from: last.from, peaks };
}

export type LifeProv = Record<"paid" | "earned" | "seized", Provenance>;

/** The overview's lifetime figures' receipts, in the family's words. */
export function ctokenLifeProv(brand: string): LifeProv {
  const prov = (words: ReceiptNote, summary: string, rule: string): Provenance => ({
    kind: "derived",
    words,
    via: "added up across the account's Lifetime flows replay, from its last start from nothing",
    summary,
    rule,
  });
  return {
    paid: prov(
      COMPTROLLER_POSITION_NOTES.lifePaid,
      `Interest paid. Each debt's growth between the account's events beyond what they moved, in dollars at ${brand}'s oracle price at each event, over every market, since the account last started from nothing.`,
      "interest accrued × the price at the event, added up",
    ),
    earned: prov(
      COMPTROLLER_POSITION_NOTES.lifeEarned,
      `Interest earned. Each supply's growth between the account's events beyond what they moved, from its market's exchange rate, in dollars at ${brand}'s oracle price at each event, over every market, since the account last started from nothing.`,
      "interest earned × the price at the event, added up",
    ),
    seized: prov(
      COMPTROLLER_POSITION_NOTES.lifeSeized,
      `Collateral seized. The supplies the account's liquidations took, in dollars at ${brand}'s oracle price at each liquidation, over every market, since the account last started from nothing.`,
      "each supply seized × the price at the liquidation, added up",
    ),
  };
}
