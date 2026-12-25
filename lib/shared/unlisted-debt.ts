// The debts a live read finds that neither the index's balances nor the
// loaded events show: what an overview says under its balances
// (components/shared/first-view/live-differs.tsx).

import { inChainOrder } from "@/lib/shared/event-order";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The page's loaded history. */
export interface LoadedHistory {
  events: readonly BaseActivityEvent[];
  folders?: readonly (Pick<ServedFolder, "lastBlock" | "stateAfter"> & { legs?: readonly { verb: string }[] })[] | null;
}

export interface UnlistedDebt {
  /** The asset or market, as the family's rows name it. */
  key: string;
  symbol: string;
  amount: number;
  raw: string;
  decimals: number;
  /** Dollars a token, where the read has them: a debt under a cent is dust. */
  priceUsd?: number | null;
}

/** A row's debts after it, by `key`; a value null where the row does not state
 *  one it moved. */
export type StatedDebts = (data: Record<string, unknown>) => readonly (readonly [key: string, after: unknown])[];

const owing = (after: unknown) => Number(after) > 0;

/** A group's debts after its last event, by the keys its family's rows use: an
 *  asset or market ("debt:0xa0b8…"), Compound V3's one signed base balance
 *  ("base:usdc", below zero where it owes), Morpho's one loan. */
function groupDebts(after: Record<string, string>): [key: string, after: unknown][] {
  return Object.entries(after).flatMap(([k, v]): [string, unknown][] => {
    if (k.startsWith("debt:")) return [[k.slice("debt:".length), v]];
    if (k.startsWith("base:")) return [["base", -Number(v)]];
    if (k === "debt" || (k === "borrowed" && after.debt == null)) return [["loan", v]];
    return [];
  });
}

/** Less than this of a token is what a repayment leaves behind, whatever its
 *  price. */
const DUST = 1e-6;

const isDust = (d: UnlistedDebt) => d.amount < DUST || (d.priceUsd != null && d.amount * d.priceUsd < 0.01);

/** `found`: every debt of the read. `listed`: the keys the index's balances
 *  owe; they cover the events older than the loaded ones. A read older than a
 *  loaded event says nothing, as that event may have repaid, and nor does one
 *  where a group borrowed and does not state what it left owing. */
export function unlistedDebts<T extends UnlistedDebt>(
  found: readonly T[],
  listed: Iterable<string>,
  history: LoadedHistory | undefined,
  readBlock: number,
  stated: StatedDebts,
): T[] {
  const known = new Set([...listed].map((k) => k.toLowerCase()));
  const left = found.filter((d) => !isDust(d) && !known.has(d.key.toLowerCase()));
  if (left.length === 0) return left;
  const last = new Map<string, { block: number; owes: boolean }>();
  for (const e of inChainOrder(history?.events ?? [])) {
    if (e.blockNumber > readBlock) return [];
    for (const [key, after] of stated((e.context?.data ?? {}) as unknown as Record<string, unknown>))
      if (key && after != null) last.set(key.toLowerCase(), { block: e.blockNumber, owes: owing(after) });
  }
  let untold = 0;
  for (const f of history?.folders ?? []) {
    if (f.lastBlock > readBlock) return [];
    const debts = groupDebts(f.stateAfter ?? {});
    if (debts.length === 0 && f.legs?.some((l) => l.verb === "Borrowed")) untold = Math.max(untold, f.lastBlock);
    for (const [k, after] of debts) {
      const key = k.toLowerCase();
      if (f.lastBlock > (last.get(key)?.block ?? 0)) last.set(key, { block: f.lastBlock, owes: owing(after) });
    }
  }
  return left.filter((d) => {
    const told = last.get(d.key.toLowerCase());
    return !told?.owes && (told?.block ?? 0) >= untold;
  });
}

/** The Aave family's rows: a swap states a second reserve's debt. */
export const aaveFamilyStatedDebts: StatedDebts = (d) => {
  const swap = d.swap as { receivedAsset?: string; receivedDebtAfter?: string } | undefined;
  return [
    [String(d.reserve ?? ""), d.debtAfter],
    [swap?.receivedAsset ?? "", swap?.receivedDebtAfter],
  ];
};

/** Compound V2's and Moonwell's rows, by market. */
export const ctokenStatedDebts: StatedDebts = (d) => [[String(d.market ?? ""), d.debtAfter ?? d.accountBorrows]];
