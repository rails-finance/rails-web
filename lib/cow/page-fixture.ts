import "server-only";

// The CoW pages' fixture switch, a dev aid: `?fixture=sample`, on a Vercel
// preview and in local dev only (`railFixturesAllowed`). A trade's page
// (/ethereum/cow/<wallet>/event/<id>) finds the trade in the settlements saved
// from the chain (scripts/fixtures/cow-settlement/), and the Aave swap listings
// (/ethereum/aave-v3/cow-swaps, /ethereum/aave-v4/cow-swaps) read
// scripts/fixtures/cow-aave-swaps/<family>.json: saved swaps with made-up
// prices. Any other name, or a trade no settlement holds, is not found.
//
// SERVER-ONLY: it reads the files from disk.

import path from "node:path";
import { railFixturesAllowed } from "../shared/rail-map/fixture";
import type {
  CowAaveFamily,
  CowAaveFigure,
  CowAaveSort,
  CowAaveSwap,
  CowAaveSwapsPage,
  CowAaveTotals,
} from "./aave-totals";
import type { CowTradeRead } from "./event-page";
import type { CowSettlement } from "./settlement";
import { cowTokenLabel } from "./trade";
import type { CowTrade } from "./types";

/** The names `?fixture=` may take. */
export const COW_PAGE_FIXTURE_NAMES: ReadonlySet<string> = new Set(["sample"]);

/** Whether `name` asks for a fixture this deployment may read. */
export const cowPageFixture = (name: string | null | undefined): boolean =>
  !!name && COW_PAGE_FIXTURE_NAMES.has(name) && railFixturesAllowed(process.env);

const DIR = path.join(process.cwd(), "scripts/fixtures");

type SavedSettlement = CowSettlement & { timestamp: null; txIndex: null; txFrom: null };

async function readJson<T>(file: string): Promise<T> {
  const { readFile } = await import("node:fs/promises");
  return JSON.parse(await readFile(path.join(DIR, file), "utf8")) as T;
}

/** The saved settlements hold no time, sender or place in the block: the time is estimated from the merge's block at
 *  12 seconds a block, the place is 0 and the sender the zero address. */
const estimatedTime = (block: number) => 1_663_224_179 + (block - 15_537_394) * 12;
const ZERO = `0x${"0".repeat(40)}`;

/** The trade `id` of `wallet` in the saved settlements, as the trades route answers it, with its settlement. */
export async function cowTradeFixture(
  wallet: string,
  id: string,
): Promise<{ read: CowTradeRead; settlement: CowSettlement | null }> {
  const { readdir } = await import("node:fs/promises");
  for (const f of await readdir(path.join(DIR, "cow-settlement"))) {
    const s = await readJson<SavedSettlement>(`cow-settlement/${f}`);
    const t = s.trades.find((x) => `${s.blockNumber}-0-${x.logIndex}` === id && x.owner === wallet);
    if (!t) continue;
    const trade: CowTrade = {
      id,
      blockNumber: s.blockNumber,
      timestamp: estimatedTime(s.blockNumber),
      txHash: s.txHash,
      txIndex: 0,
      logIndex: t.logIndex,
      txFrom: ZERO,
      sellToken: t.sellToken,
      buyToken: t.buyToken,
      sellAmount: t.sellAmount,
      buyAmount: t.buyAmount,
      feeAmount: t.feeAmount,
      orderUid: t.orderUid,
      validTo: null,
      settlementTrades: s.trades.length,
      aave: null,
      owner: t.owner,
      placedBy: null,
      orderKind: t.settled?.order.kind ?? null,
    };
    return {
      read: {
        kind: "found",
        trade,
        sell: cowTokenLabel(t.sellToken, s.tokens),
        buy: cowTokenLabel(t.buyToken, s.tokens),
        asOf: { block: s.blockNumber, source: "sieve-checkpoint" },
        place: null,
      },
      settlement: s,
    };
  }
  return { read: { kind: "missing" }, settlement: null };
}

interface SavedAaveSwaps {
  totals: CowAaveTotals;
  swaps: CowAaveSwap[];
  tokens: CowAaveSwapsPage["tokens"];
}

const aaveSwaps = (family: CowAaveFamily) => readJson<SavedAaveSwaps>(`cow-aave-swaps/${family}.json`);

export async function cowAaveTotalsFixture(family: CowAaveFamily): Promise<CowAaveTotals> {
  return { ...(await aaveSwaps(family)).totals, fixture: true };
}

/** The swaps behind a figure, as rails-server's `swapsFor` picks and sorts them. */
export async function cowAaveSwapsFixture(
  family: CowAaveFamily,
  q: { figure: CowAaveFigure; sort: CowAaveSort; offset: number; limit: number },
): Promise<CowAaveSwapsPage> {
  const { totals, swaps, tokens } = await aaveSwaps(family);
  const behind: Record<CowAaveFigure, (t: CowAaveSwap["trade"]) => boolean> = {
    surplus: (t) => t?.surplusUsd != null,
    fees: (t) => t?.feeUsd != null,
    "no-fee": (t) => t?.surplusUsd != null && t.feeUsd == null,
    unpriced: (t) => t != null && t.surplusUsd == null,
    "not-decoded": (t) => t == null,
  };
  const usd = (s: CowAaveSwap) => (q.figure === "fees" ? s.trade?.feeUsd : s.trade?.surplusUsd) ?? 0;
  const kept = swaps
    .filter((s) => behind[q.figure](s.trade))
    .sort((a, b) => (q.sort === "usd" ? usd(b) - usd(a) : 0) || b.block - a.block);
  return {
    family,
    chainId: 1,
    asOf: totals.asOf,
    ...q,
    matched: kept.length,
    swaps: kept.slice(q.offset, q.offset + q.limit),
    tokens,
    fixture: true,
  };
}
