// What a page fixture answers in place of the reads the client makes later
// (position-page-fixture.ts): the members of its groups, and its reserves'
// rates for the market notes. Pure, and client-safe.

import { FolderRefusal, type FolderPageResult } from "@/lib/api/fetch-timeline-folder";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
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

/** `folders`: the groups the page was served, one of which an event asked for by
 *  its id is in. */
export async function fixtureMembers(
  reads: AaveFixtureReads | undefined,
  ask: FolderAsk,
  folders: readonly ServedFolder[] | null = null,
): Promise<FolderPageResult> {
  const members = reads?.members ?? {};
  const id = ask.folder ?? Object.keys(members).find((k) => members[k].some((e) => e.id === ask.event));
  const events = id == null ? undefined : members[id];
  if (!events) throw new FolderRefusal("NOT_IN_A_FOLDER", "The fixture holds no such group.");
  return { events, folder: ask.folder ? undefined : folders?.find((f) => f.responseId === id) } as FolderPageResult;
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
