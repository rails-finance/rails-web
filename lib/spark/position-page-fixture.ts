// The SparkLend position page's fixture switch, a dev aid: `?fixture=<name>`
// reads scripts/fixtures/spark-position-page/<name>.json in place of the
// tail's backend reads and the client's live Pool read, on a Vercel preview
// and in local dev only (`railFixturesAllowed`); any other deployment, or a
// name not listed, reads the backend. A file holds the answers the page reads
// (`positions`, `timeline`, `chain`, `flows`) and the account they are for.
// `sample-read` is `sample` with the position read around each event, which a
// page of any other name does not make.

import path from "node:path";
import { railFixturesAllowed, type RailFixtureEnv } from "../shared/rail-map/fixture";
import type { SparkPositionSummary } from "../sources/api/spark-positions";
import type { SparkTimelineResult } from "../sources/api/spark-timeline";
import type { FlowSeries } from "../api/fetch-aave-v3-flow-series";
import { stateAround } from "../aave-v3/fixture-states";
import type { AaveV3PositionState } from "../aave-v3/position-state";
import { SPARK_LT_BY_ADDR } from "./asset-catalog";
import type { SparkContext } from "../shared/types/event-shape";
import type { SparkPositionChainResponse } from "../api/fetch-spark-position";

/** The names `?fixture=` may take (scripts/verify/verify-fixture-no-live-reads.ts opens each). */
export const SPARK_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set([
  "sample",
  "sample-read",
  "reopened-open",
  "reopened-closed",
  "liquidated-last",
  "left-out",
]);

/** The fixture file `name` names, or null. */
export function sparkPageFixturePath(name: string | null | undefined, env: RailFixtureEnv, cwd: string): string | null {
  if (!name || !SPARK_PAGE_FIXTURE_NAMES.has(name) || !railFixturesAllowed(env)) return null;
  return path.join(cwd, "scripts/fixtures/spark-position-page", `${name.replace(/-read$/, "")}.json`);
}

/** A page fixture's reads, in the tail's shape, and the live Pool read. */
export interface SparkPageFixture {
  position: SparkPositionSummary | null;
  events: SparkTimelineResult["events"];
  cutoffBlock: number | null;
  chain: SparkPositionChainResponse | null;
  /** The day rows the strip and charts read; null where the file holds none. */
  flows: FlowSeries | null;
}

/** The fixture's reads where they were made for this account; null otherwise,
 *  or where the file cannot be read. */
export async function readSparkPageFixture(file: string, wallet: string): Promise<SparkPageFixture | null> {
  try {
    const { readFile } = await import("node:fs/promises");
    const json = JSON.parse(await readFile(file, "utf8")) as {
      wallet?: string;
      positions?: { data?: SparkPositionSummary[] };
      timeline?: SparkTimelineResult;
      chain?: SparkPositionChainResponse;
      flows?: FlowSeries;
    };
    if (json.wallet?.toLowerCase() !== wallet.toLowerCase() || !json.timeline) return null;
    return {
      position: json.positions?.data?.[0] ?? null,
      events: json.timeline.events ?? [],
      cutoffBlock: json.timeline.cutoffBlock ?? null,
      chain: json.chain ?? null,
      flows: json.flows ?? null,
    };
  } catch (err) {
    console.error("spark position page fixture unreadable:", err);
    return null;
  }
}

/** The position around each of the fixture's transactions, from the balances
 *  its rows list, at its days' prices. */
export function sparkFixtureStates({ events, flows, position }: SparkPageFixture): Record<string, AaveV3PositionState> {
  const out: Record<string, AaveV3PositionState> = {};
  if (!flows || !position) return out;
  const rows = [...events].sort((a, b) => a.blockNumber - b.blockNumber);
  const decimals = new Map(rows.flatMap((e) => e.flows.map((f) => [f.token.toLowerCase(), f.tokenDecimals])));
  const units = (amount: string, d: number) => {
    const [whole, part = ""] = amount.split(".");
    return BigInt(whole + part.slice(0, d).padEnd(d, "0"));
  };
  const heldAfter = (e: (typeof rows)[number]) => {
    const { allSupplies, allDebts } = e.context!.data as SparkContext;
    const of = (list: SparkContext["allDebts"]) =>
      new Map((list ?? []).map((r) => [r.address!, units(r.amount, decimals.get(r.address!) ?? 18)]));
    return { supply: of(allSupplies), debt: of(allDebts) };
  };
  const reserves = [...decimals].map(([address, d]) => ({
    address,
    symbol: rows.flatMap((e) => e.flows).find((f) => f.token.toLowerCase() === address)!.tokenSymbol,
    decimals: d,
    isCollateral: true,
    lt: SPARK_LT_BY_ADDR[address] ?? 0,
  }));
  let was: ReturnType<typeof heldAfter> = { supply: new Map(), debt: new Map() };
  for (const e of rows) {
    // A transaction's rows are one read: before its first, after its last.
    const last = rows.findLast((r) => r.txHash === e.txHash)!;
    if (out[e.txHash]) continue;
    const now = heldAfter(last);
    const state = stateAround(e, was, now, reserves, flows, {
      wallet: e.wallet!,
      market: "SparkLend",
      marketKey: "spark",
    });
    out[e.txHash] = { ...state, sources: { ...state.sources, balances: "chain-read-at-block" } };
    was = now;
  }
  return out;
}
