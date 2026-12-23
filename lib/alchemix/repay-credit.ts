// What a repay cleared and what it paid. The Alchemist takes only the shares
// the debt needs, which the log states beside the shares offered, so a flow
// carries the shares it took.
//
// The debt cleared is held to the debt it met. The index stores a
// repay's shares at their worth in debt at its block; the Alchemist clears the
// smaller of that and the debt still owed when the repay runs. The debt at the
// start of the block is the reading before it on the timeline, and the block's
// earlier logs move it from there.
//
// The stored figure stands where the block has no reading before it, where an
// event of the position's between that reading and the block has none, or where
// a liquidation runs ahead of the repay. Pure; running it twice changes
// nothing.

import type { AlchemistEvent } from "@/lib/alchemix/explainer-clauses";
import { readingsBefore } from "@/lib/alchemix/readings";
import { isAlchemistEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

type Captured = NonNullable<AlchemistEvent["context"]["data"]["resolvedAtCapture"]>;

const ZERO = BigInt(0);
const wei = (raw: string | null | undefined): bigint => (raw != null && /^\d+$/.test(raw) ? BigInt(raw) : ZERO);

const logIndex = (id: string): number => {
  const n = Number(id.slice(id.lastIndexOf(":") + 1));
  return Number.isFinite(n) ? n : 0;
};

/** Under this, an offer and what was taken differ by the conversion's rounding. */
const ROUNDING = BigInt(10) ** BigInt(13);

/** The shares a repay took from the caller, in wei. */
export function repayTakenRaw(raw: Record<string, string | null | undefined>): string | null {
  const [offered, taken] = [raw.amount ?? null, raw.credit_to_yield];
  return offered != null && taken != null && wei(offered) - wei(taken) > ROUNDING ? taken : offered;
}

/** Whether the debt needed fewer shares than a repay offered. */
export const repayOverOffered = (raw: Record<string, string | null | undefined>): boolean =>
  repayTakenRaw(raw) !== (raw.amount ?? null);

/** The events with each repay's `debtCredit` held to the debt left, and its
 *  flow the shares it took. */
export function repaysAsRun<T extends BaseActivityEvent>(events: T[]): T[] {
  return withTakenShares(holdRepayCredits(events));
}

function withTakenShares<T extends BaseActivityEvent>(events: T[]): T[] {
  const over = (e: T) =>
    isAlchemistEvent(e) && e.context.data.eventType === "repay" && repayOverOffered(e.context.data.raw);
  if (!events.some(over)) return events;
  return events.map((e) => {
    if (!over(e)) return e;
    const { raw } = (e as unknown as AlchemistEvent).context.data;
    const taken = repayTakenRaw(raw)!;
    const paid = e.flows.findIndex((f) => f.amount === raw.amount);
    return {
      ...e,
      flows: e.flows.map((f, i) =>
        i === paid ? { ...f, amount: taken, amountFormatted: Number(taken) / 10 ** f.tokenDecimals } : f,
      ),
    };
  });
}

function holdRepayCredits<T extends BaseActivityEvent>(events: T[]): T[] {
  const rows = events.filter((e) => isAlchemistEvent(e)) as unknown as AlchemistEvent[];
  if (!rows.some((e) => e.context.data.eventType === "repay")) return events;
  const before = readingsBefore(rows);
  const held = new Map<string, Pick<Captured, "debtCredit" | "offeredRaw" | "debtBefore">>();
  const byBlock = new Map<number, AlchemistEvent[]>();
  for (const e of rows) byBlock.set(e.blockNumber, [...(byBlock.get(e.blockNumber) ?? []), e]);
  for (const [block, inBlock] of byBlock) {
    if (!inBlock.some((e) => e.context.data.eventType === "repay")) continue;
    const reading = before.get(block);
    const start = reading?.debtRaw;
    if (reading == null || start == null) continue;
    const unread = rows.some(
      (e) => e.context.data.scope === "position" && e.blockNumber > reading.blockNumber && e.blockNumber < block,
    );
    if (unread) continue;
    let left = wei(start);
    const take = (n: bigint) => (left = n < left ? left - n : ZERO);
    walk: for (const e of [...inBlock].sort((a, b) => logIndex(a.id) - logIndex(b.id))) {
      const c = e.context.data;
      switch (c.eventType) {
        case "mint":
          left += wei(c.raw.amount);
          break;
        case "burn":
        case "force_repay":
          take(wei(c.raw.amount));
          break;
        case "redemption":
          take(wei(c.debtClearedFromReadings?.amountRaw));
          break;
        case "repay": {
          const captured = c.resolvedAtCapture;
          const credit = captured?.debtCredit;
          if (captured == null || credit == null) break walk;
          const debtBefore = { raw: start, blockNumber: reading.blockNumber };
          if (wei(credit) > left) held.set(e.id, { debtCredit: left.toString(), offeredRaw: credit, debtBefore });
          // Held by the api, which serves no reading beside it.
          else if (captured.offeredRaw && !captured.debtBefore)
            held.set(e.id, { debtCredit: credit, offeredRaw: captured.offeredRaw, debtBefore });
          take(wei(credit));
          break;
        }
        case "self_liquidated":
        case "liquidated":
        case "batch_liquidated":
          break walk;
      }
    }
  }
  if (held.size === 0) return events;
  return events.map((e) => {
    const h = held.get(e.id);
    if (h == null) return e;
    const row = e as unknown as AlchemistEvent;
    return {
      ...row,
      context: {
        ...row.context,
        data: { ...row.context.data, resolvedAtCapture: { ...row.context.data.resolvedAtCapture!, ...h } },
      },
    } as unknown as T;
  });
}
