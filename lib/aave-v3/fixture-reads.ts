// What a page fixture answers in place of the reads the client makes later
// (position-page-fixture.ts): the members of its groups, and its reserves'
// rates for the market notes. Pure, and client-safe.

import type { FolderPageResult } from "@/lib/api/fetch-timeline-folder";
import type {
  ReserveRateLookup,
  ReserveRatePoint,
  ReserveRatesRequest,
} from "@/lib/api/fetch-aave-family-reserve-rates";
import type { FolderAsk } from "@/lib/shared/folder-members";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export interface AaveFixtureReads {
  /** A group's events, by its folder's `responseId`. */
  members: Record<string, BaseActivityEvent[]>;
  /** Per reserve, ascending: unix seconds, the supply rate and the borrow rate. */
  rates: Record<string, [number, number, number][]>;
}

export async function fixtureMembers(reads: AaveFixtureReads, ask: FolderAsk): Promise<FolderPageResult> {
  const events = ask.folder
    ? reads.members[ask.folder]
    : Object.values(reads.members).find((m) => m.some((e) => e.id === ask.event));
  if (!events) throw new Error("The fixture holds no such group.");
  return { events } as FolderPageResult;
}

/** The rates the notes ask for, each the last one before its event. `timeOf`
 *  gives a block's time. */
export function fixtureRates(
  rates: AaveFixtureReads["rates"],
  requests: readonly ReserveRatesRequest[],
  timeOf: (block: number) => number,
): ReserveRateLookup {
  const out: ReserveRateLookup = new Map();
  for (const { reserve, after, before } of requests) {
    const own = rates[reserve.toLowerCase()];
    if (!own) continue;
    const at = ([block, logIndex]: readonly [number, number, ...unknown[]]): [string, ReserveRatePoint] => {
      const [timestamp, supply, borrow] = own.findLast((r) => r[0] < timeOf(block)) ?? own[0];
      const raw = (rate: number) => `${Math.round(rate * 1e6)}${"0".repeat(21)}`;
      return [
        `${block}:${logIndex}`,
        {
          block: Math.round(block - (timeOf(block) - timestamp) / 12),
          logIndex: 1,
          txHash: `0x${timestamp.toString(16).padStart(64, "0")}`,
          timestamp,
          liquidityRate: supply,
          variableBorrowRate: borrow,
          liquidityRateRaw: raw(supply),
          variableBorrowRateRaw: raw(borrow),
        },
      ];
    };
    out.set(reserve, { symbol: null, after: new Map(after.map(at)), before: new Map(before.map(at)) });
  }
  return out;
}
