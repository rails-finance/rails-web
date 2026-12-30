// A closed Aave-family account's last life as its overview tells it (Aave V3,
// SparkLend): when it was last opened and emptied
// (lib/aave-family/account-lives.ts), whether a liquidation emptied it, and
// the most each reserve held or owed within it, from the balances its events
// state. Each stated balance is the chain's after that event, the basis of the
// index's whole-record peaks.
//
// Client-safe.

import type { Provenance } from "@/components/shared/provenance";
import type { AccountLife } from "@/lib/aave-family/account-lives";
import { formatDate } from "@/lib/date";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { AAVE_POSITION_NOTES } from "@/lib/aave-family/receipt-notes";

type Side = "supply" | "debt";

export interface AaveFamilyLife {
  /** Unix seconds of the event that last left the account holding something. */
  from: number;
  /** Unix seconds of the event that emptied it. */
  to: number;
  /** How many times it was opened. */
  opened: number;
  /** Unix seconds of its last liquidation within the life; null for none. */
  liquidatedAt: number | null;
  /** The transaction that emptied it was a liquidation's. */
  endedByLiquidation: boolean;
  /** The highest stated balance of each reserve within the life, by `peakKey`. */
  peaks: Readonly<Record<string, StatedBalance>>;
}

/** A balance as its event states it: `amount` a decimal, which a small one
 *  writes with an exponent ("3e-7"), `raw` the chain's integer. */
export interface StatedBalance {
  amount: string;
  raw: string | undefined;
}

export const peakKey = (side: Side, address: string) => `${side}:${address.toLowerCase()}`;

/** What both families' event rows say of the balances after them. */
interface FamilyContext {
  eventType?: string;
  reserve?: string;
  collateralAsset?: string;
  supplyAfter?: string;
  debtAfter?: string;
  balanceBasis?: "chain";
  raw?: { supplyAfter?: string; debtAfter?: string };
  swap?: {
    receivedAsset?: string;
    receivedSupplyAfter?: string;
    receivedDebtAfter?: string;
    raw?: { receivedSupplyAfter?: string; receivedDebtAfter?: string };
  };
}

const contextOf = (e: BaseActivityEvent) => (e.context?.data ?? {}) as FamilyContext;
const isLiquidation = (e: BaseActivityEvent) => contextOf(e).eventType === "liquidation";

function statedAfter(e: BaseActivityEvent): [string, StatedBalance][] {
  const d = contextOf(e);
  const liq = isLiquidation(e);
  const out: [string, StatedBalance][] = [];
  const state = (side: Side, address: string | undefined, amount: string | undefined, raw?: string) => {
    if (address && amount) out.push([peakKey(side, address), { amount, raw }]);
  };
  state(
    "supply",
    liq ? (d.collateralAsset ?? e.flows[0]?.token) : (d.reserve ?? e.flows[0]?.token),
    d.supplyAfter,
    d.raw?.supplyAfter,
  );
  state("debt", d.reserve ?? e.flows[liq ? 1 : 0]?.token, d.debtAfter, d.raw?.debtAfter);
  state("supply", d.swap?.receivedAsset, d.swap?.receivedSupplyAfter, d.swap?.raw?.receivedSupplyAfter);
  state("debt", d.swap?.receivedAsset, d.swap?.receivedDebtAfter, d.swap?.raw?.receivedDebtAfter);
  return out;
}

/** Whether every balance the events state is the chain's. The lives are known
 *  from those alone: a running sum of event amounts leaves the interest out,
 *  so it reaches zero with some still held. */
export const statesChainBalances = (events: readonly BaseActivityEvent[]): boolean =>
  events.every((e) => contextOf(e).balanceBasis === "chain" || statedAfter(e).length === 0);

/** Whether the account's latest life holds a liquidation; null where its lives
 *  are not known. `events` is the whole history, and `life` its last life as
 *  the page has it. */
export function lastLifeLiquidated(
  lives: readonly AccountLife[] | null,
  events: readonly BaseActivityEvent[],
  life: AaveFamilyLife | null,
): boolean | null {
  const last = lives?.[lives.length - 1];
  if (!last) return life && life.liquidatedAt != null;
  return events.some(
    (e) => isLiquidation(e) && e.timestamp >= last.from && (last.to == null || e.timestamp <= last.to),
  );
}

/** Null where the lives are not known, or the last has not ended. `events` is
 *  the whole history. */
export function aaveFamilyLastLife(
  lives: readonly AccountLife[] | null,
  events: readonly BaseActivityEvent[],
): AaveFamilyLife | null {
  const life = lives?.[lives.length - 1];
  if (!lives || !life || life.to == null) return null;
  const to = life.to;
  const within = events.filter((e) => e.timestamp >= life.from && e.timestamp <= to);
  const seized = within.filter(isLiquidation);
  const peaks: Record<string, StatedBalance> = {};
  for (const e of within)
    for (const [key, held] of statedAfter(e))
      if (Number(held.amount) > Number(peaks[key]?.amount ?? 0)) peaks[key] = held;
  return {
    from: life.from,
    to,
    opened: lives.length,
    liquidatedAt: seized.length > 0 ? seized.reduce((at, e) => Math.max(at, e.timestamp), 0) : null,
    // The liquidation's fee is a row of its own, after it in one transaction.
    endedByLiquidation: within.some((e) => e.timestamp === to && seized.some((s) => s.txHash === e.txHash)),
    peaks,
  };
}

/** Each liquidation the page knows the date of, oldest first: its own rows,
 *  and a served folder's by its last. */
export function liquidationDates(
  events: readonly BaseActivityEvent[],
  folders: readonly ServedFolder[] | null | undefined,
): { at: number }[] {
  return [
    ...events.filter(isLiquidation).map((e) => e.timestamp),
    ...(folders ?? []).filter((f) => f.kind === "liquidation").map((f) => f.lastAt),
  ]
    .sort((a, b) => a - b)
    .map((at) => ({ at }));
}

interface PeakReserve {
  address: string;
  decimals: number;
  amount: number;
  amountRaw: string;
  decimalsUnread?: true;
}

/** The balance in base units: the event's integer, else its decimal's. */
function rawOf({ amount, raw }: StatedBalance, decimals: number): string {
  if (raw != null && /^\d+$/.test(raw)) return raw;
  if (/e/i.test(amount)) return BigInt(Math.round(Number(amount) * 10 ** decimals)).toString();
  const [whole, part = ""] = amount.split(".");
  return BigInt(whole + part.slice(0, decimals).padEnd(decimals, "0")).toString();
}

function peaksWithin<R extends PeakReserve>(
  reserves: readonly R[],
  side: Side,
  peaks: Readonly<Record<string, StatedBalance>>,
): R[] {
  return reserves.flatMap((r) => {
    if (r.decimalsUnread) return [r];
    const held: StatedBalance | undefined = peaks[peakKey(side, r.address)];
    return held == null ? [] : [{ ...r, amount: Number(held.amount), amountRaw: rawOf(held, r.decimals) }];
  });
}

/** A closed account's view as its last life has it: Liquidated only where that
 *  life holds a liquidation (rails-ops
 *  reference/events-and-liquidations-across-protocols.md), and that life's
 *  peaks where it had been emptied and opened again. `liquidated` is null
 *  where the page does not know its lives, and the served status stands. */
export function lastLifeView<
  R extends PeakReserve,
  V extends { status: string; peakSupplies: R[]; peakBorrows: R[]; peaksFrom?: number },
>(view: V, life: AaveFamilyLife | null, liquidated: boolean | null): V {
  if (view.status !== "closed" && view.status !== "liquidated") return view;
  const v = liquidated == null ? view : { ...view, status: liquidated ? "liquidated" : "closed" };
  if (!life || life.opened < 2) return v;
  return {
    ...v,
    peakSupplies: peaksWithin(v.peakSupplies, "supply", life.peaks),
    peakBorrows: peaksWithin(v.peakBorrows, "debt", life.peaks),
    peaksFrom: life.from,
  };
}

const SINCE_OPENED = new Map([
  [AAVE_POSITION_NOTES.peakSupplied, AAVE_POSITION_NOTES.peakSuppliedSince],
  [AAVE_POSITION_NOTES.peakOwed, AAVE_POSITION_NOTES.peakOwedSince],
]);

/** A peak's receipt where it counts from the account's last opening. */
export const peakSince = (prov: Provenance, from: number | undefined): Provenance =>
  from == null
    ? prov
    : {
        ...prov,
        ...(prov.words ? { words: SINCE_OPENED.get(prov.words) ?? prov.words } : {}),
        inputs: [
          ...(prov.inputs ?? []),
          {
            label: "counted from",
            value: formatDate(from),
            kind: "derived",
            note: "the event that last opened the account; the highest balance stated by its events since then",
          },
        ],
      };
