// What an Aave V3-family page reads beside its timeline: the account's e-mode
// changes and the reserves it ever turned on as collateral, from the Pool's
// logs (/api/chain/<explorer>/account-switches: rails-server's read, or the
// chain's for Arbitrum and where rails-server cannot answer,
// lib/api/aave-family-account-switches.ts). An e-mode change becomes
// a timeline row, placed among the served rows and counted by the list and
// its copy alone (lib/aave-v3/export-counts.ts); the collateral set tells a
// closed SparkLend card what backed borrowing.
//
// Client-safe: no RPC.

import { AAVE_FAMILY_TERMS } from "@/lib/aave-family/terms";
import { inChainOrder, placeOfEvent } from "@/lib/shared/event-order";
import type { BaseActivityEvent, EmodeSwitchFields } from "@/lib/shared/types/event-shape";
import type { ServedTimelineRow } from "@/lib/shared/timeline-folder";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";

export interface AaveFamilyEmodeSwitch {
  blockNumber: number;
  /** Unix seconds. */
  timestamp: number;
  txHash: string;
  /** The block's logIndex. */
  logIndex: number;
  /** The transaction's index in the block, where the source gives it: a
   *  configurator change is placed against the switch by it
   *  (lib/aave-v3/config-changes.ts). */
  transactionIndex?: number;
  /** The log's number as the account's rows are numbered at that block, where
   *  rails-server states it: its place among the rows of its transaction. */
  rowLogIndex?: number;
  fromId: number;
  /** The previous category's label (null for none). */
  fromLabel: string | null;
  toId: number;
  /** The new category's on-chain label and limits at the switch's block; null
   *  for none. */
  label: string | null;
  ltvBps: number | null;
  liquidationThresholdBps: number | null;
}

export interface AaveFamilyAccountSwitches {
  wallet: string;
  emode: AaveFamilyEmodeSwitch[];
  /** Lowercased reserves the account ever turned on as collateral. */
  collateralEnabled: string[];
}

export async function fetchAccountSwitches(
  route: string,
  wallet: string,
  signal?: AbortSignal,
): Promise<AaveFamilyAccountSwitches> {
  const res = await fetch(`${route}${route.includes("?") ? "&" : "?"}wallet=${encodeURIComponent(wallet)}`, { signal });
  if (!res.ok) throw new Error(`account-switches ${res.status}`);
  return (await res.json()) as AaveFamilyAccountSwitches;
}

const fields = (x: AaveFamilyEmodeSwitch): EmodeSwitchFields => ({
  fromId: x.fromId,
  fromLabel: x.fromLabel,
  toId: x.toId,
  toLabel: x.label,
  ltvBps: x.ltvBps,
  liquidationThresholdBps: x.liquidationThresholdBps,
});

export const isEmodeEventId = (id: string): boolean => id.startsWith("emode:");

/** One timeline row per e-mode change, in the page's own context arm. */
export function emodeSwitchEvents(
  wallet: string,
  switches: AaveFamilyEmodeSwitch[],
  arm: "spark" | "aave-v3",
  chainId: ChainId,
): BaseActivityEvent[] {
  return switches.map((x) => {
    const base = {
      id: `emode:${x.txHash.toLowerCase()}:${x.logIndex}`,
      txHash: x.txHash,
      blockNumber: x.blockNumber,
      ...(x.transactionIndex != null ? { txIndex: x.transactionIndex } : {}),
      ...(x.rowLogIndex != null ? { logIndex: x.rowLogIndex } : {}),
      timestamp: x.timestamp,
      wallet: wallet.toLowerCase(),
      actionType: "emode",
      actionLabel: AAVE_FAMILY_TERMS[arm].emode,
      flows: [],
      etherscanUrl: explorerUrl(chainId, "tx-logs", x.txHash),
    };
    return arm === "spark"
      ? {
          ...base,
          context: {
            protocol: "spark" as const,
            data: {
              eventType: "emode" as const,
              reserveSymbol: "",
              side: "supply" as const,
              assetsDelta: "0",
              emodeSwitch: fields(x),
            },
          },
        }
      : {
          ...base,
          context: { protocol: "aave-v3" as const, data: { eventType: "emode" as const, emodeSwitch: fields(x) } },
        };
  });
}

/** The rows with the switches placed among them in the chain's order, in the
 *  direction the page holds its rows (newest first or oldest first). */
export function withEmodeRows<E extends BaseActivityEvent>(events: E[], rows: E[]): E[] {
  const have = new Set(events.map((e) => e.id));
  const add = rows.filter((r) => !have.has(r.id));
  if (add.length === 0) return events;
  const desc = events.length > 1 && events[0].blockNumber > events[events.length - 1].blockNumber;
  const all = inChainOrder([...(desc ? [...events].reverse() : events), ...add]);
  return desc ? all.reverse() : all;
}

/** Whether a grouped answer's row starts after an event. A folder that starts
 *  in the event's block counts as before it, and so does a row of another
 *  transaction there where either states no transaction index. */
function startsAfter<E extends BaseActivityEvent>(r: ServedTimelineRow<E>, e: E): boolean {
  if (r.kind === "folder") return r.folder.firstBlock > e.blockNumber;
  const row = placeOfEvent(r.event);
  const at = placeOfEvent(e);
  if (row.block !== at.block) return row.block > at.block;
  if (row.tx.toLowerCase() === at.tx.toLowerCase()) return row.log > at.log;
  return row.txIndex != null && at.txIndex != null && row.txIndex > at.txIndex;
}

/** A grouped answer's rows (ascending chain order) with the switches placed
 *  among them: each before the first row that starts after it. */
export function withEmodeServedRows<E extends BaseActivityEvent>(
  rows: ServedTimelineRow<E>[],
  add: E[],
): ServedTimelineRow<E>[] {
  if (add.length === 0) return rows;
  const out = [...rows];
  for (const e of inChainOrder(add)) {
    if (out.some((r) => r.kind === "event" && r.event.id === e.id)) continue;
    const at = out.findIndex((r) => startsAfter(r, e));
    out.splice(at < 0 ? out.length : at, 0, { kind: "event", event: e });
  }
  return out;
}

/** The switches inside the rows a page loaded: from the oldest loaded row (or
 *  folder) on, or all of them where the page holds the whole history. */
export function switchesInWindow(switches: AaveFamilyEmodeSwitch[], floor: number | null): AaveFamilyEmodeSwitch[] {
  return floor == null ? switches : switches.filter((s) => s.blockNumber >= floor);
}
