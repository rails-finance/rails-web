import "server-only";

// The redeemer page's fixture switch, a dev aid: `?fixture=sample`, on a Vercel
// preview and in local dev only (`railFixturesAllowed`), on
// /ethereum/liquity-v2/redeemer/<address> and the three routes it reads. The
// rows and BOLD's price are made up (scripts/fixtures/liquity-v2-redeemer/); the
// sums are added up from the rows as rails-server's route does. Any other name,
// or an address the file lacks, is not found.
//
// SERVER-ONLY: it reads the file from disk.

import path from "node:path";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import type { BoldDailyResponse, RedeemerDay, RedeemerDaysResponse } from "./redeemer-flows";
import type {
  LiquityV2RedeemerBranch,
  LiquityV2RedeemerResponse,
  LiquityV2RedemptionRow,
} from "@/lib/sources/api/liquity-v2-redeemer";

/** The names `?fixture=` may take. */
export const LIQUITY_V2_REDEEMER_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample"]);

/** Whether `name` asks for a fixture this deployment may read. */
export const redeemerFixture = (name: string | null | undefined): boolean =>
  !!name && LIQUITY_V2_REDEEMER_FIXTURE_NAMES.has(name) && railFixturesAllowed(process.env);

interface Saved {
  address: string;
  /** Rows the page's first read takes, so the older ones stay behind the cut. */
  firstRead: number;
  /** Oldest first. */
  rows: LiquityV2RedemptionRow[];
  pool: string;
  obs: BoldDailyResponse["obs"];
}

async function saved(): Promise<Saved> {
  const { readFile } = await import("node:fs/promises");
  const file = path.join(process.cwd(), "scripts/fixtures/liquity-v2-redeemer/sample.json");
  return JSON.parse(await readFile(file, "utf8")) as Saved;
}

const BRANCHES: LiquityV2RedeemerBranch[] = ["WETH", "wstETH", "rETH"];
const sum = (rows: LiquityV2RedemptionRow[], k: "bold_raw" | "coll_raw") =>
  rows.reduce((t, r) => t + BigInt(r[k]), BigInt(0)).toString();
const counts = (rows: LiquityV2RedemptionRow[]) => ({
  operations: rows.length,
  troves_hit: new Set(rows.map((r) => `${r.collateral_type}:${r.trove_id}`)).size,
  transactions: new Set(rows.map((r) => r.transaction_hash)).size,
  bold_raw: sum(rows, "bold_raw"),
});

/** GET /api/liquity-v2/redeemer/:address, from the file; null where it lacks the address. */
export async function redeemerRowsFixture(
  address: string,
  q: { limit?: number; offset?: number; order?: string | null } = {},
): Promise<LiquityV2RedeemerResponse | null> {
  const s = await saved();
  if (s.address !== address) return null;
  const order = q.order === "asc" ? "asc" : "desc";
  const rows = order === "asc" ? s.rows : [...s.rows].reverse();
  const offset = q.offset ?? 0;
  const limit = q.limit ?? s.firstRead;
  return {
    address,
    served_thru_block: s.rows[s.rows.length - 1].block_number,
    totals: {
      ...counts(s.rows),
      first_block: s.rows[0].block_number,
      last_block: s.rows[s.rows.length - 1].block_number,
      branches: BRANCHES.map((c) => {
        const of = s.rows.filter((r) => r.collateral_type === c);
        return {
          collateral_type: c,
          ...counts(of),
          coll_raw: sum(of, "coll_raw"),
          first_block: of[0].block_number,
          last_block: of[of.length - 1].block_number,
        };
      }),
    },
    pagination: { total: s.rows.length, limit, offset, order },
    rows: rows.slice(offset, offset + limit),
  };
}

/** GET /api/liquity-v2/redeemer/:address/days, from the file. */
export async function redeemerDaysFixture(address: string): Promise<RedeemerDaysResponse | null> {
  const s = await saved();
  if (s.address !== address) return null;
  const byDay = new Map<number, LiquityV2RedemptionRow[]>();
  for (const r of s.rows) {
    const day = Math.floor(Number(r.block_timestamp) / 86_400);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  return {
    address,
    days: [...byDay].map(([day, rows]): RedeemerDay => {
      const c = counts(rows);
      return [day, c.operations, c.transactions, c.bold_raw];
    }),
  };
}

/** GET /api/liquity-v2/bold-prices/daily, from the file. */
export async function boldDailyFixture(from: number, to: number): Promise<BoldDailyResponse> {
  const { pool, obs } = await saved();
  return {
    source: "fixture",
    pool,
    quoteSymbol: "USDC",
    from,
    to,
    filledFrom: { block: obs[0][2], day: obs[0][0] },
    obs: obs.filter(([d]) => d >= from && d <= to),
  };
}
