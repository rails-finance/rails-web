// Server-side reads of rails-server's CoW routes (api/src/routes/cow.ts and
// cowRail.ts), with the bearer token. Imported by the CoW wallet page, the
// trades and rail proxies, the wallet view's page (/wallet/<address>), the Aave
// CoW figures' proxies, the trade page's read (lib/cow/event-page.ts) and the
// CoW map's read only.

import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import type { CowTradeAaveSwap, CowRouteKind, CowTradesPage, CowWalletEntry, CowWalletTokens } from "@/lib/cow/types";
import type { CowRailAnswer } from "@/lib/cow/rail";
import type { CowSettlement } from "@/lib/cow/settlement";
import type { CowAaveFamily, CowAaveFigure, CowAaveSort, CowAaveSwapsPage, CowAaveTotals } from "@/lib/cow/aave-totals";

export class CowReadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const CURSOR = /^\d+-\d+-\d+$/;

async function read<T>(
  path: string,
  readerIp?: string,
  signal?: AbortSignal,
  root = "/api/cow/ethereum/wallet",
): Promise<T> {
  const base = process.env.RAILS_API_URL;
  if (!base) throw new Error("RAILS_API_URL environment variable is not set");
  const res = await fetch(`${base}${root}${path}`, {
    ...createAuthFetchOptions({ signal }, readerIp),
    cache: "no-store",
  });
  if (!res.ok) throw new CowReadError(res.status, `cow ${path.split("?")[0]}: ${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export interface CowTradesQuery {
  tokens: string[];
  pair: boolean;
  before?: string;
  limit?: number;
  /** NOT SENT YET (`cowTradesServerFilters` below): the trades route takes none of these today. Once
   *  rails-server serves them, the page's Kind and Date filters pass them here in place of narrowing the loaded
   *  rows. `kinds` is any subset (`kind=direct,aave_adapter,ethflow`); `since` and `until` are unix seconds,
   *  inclusive, UTC (`month=YYYY-MM` is the server's shorthand for one month); each combines with token, pair and
   *  before, and `matched` counts within all of them. `numbered` asks for each row's wallet-wide `n` (only with
   *  ethflow=1), sent on a filtered view only: the plain list numbers its rows from the count. */
  kinds?: CowRouteKind[];
  since?: number;
  until?: number;
  numbered?: boolean;
}

/** Whether the trades route takes kind, since, until and numbered: false until rails-server deploys them. */
const cowTradesServerFilters = false;

/** The CoW pages read the wallet's ETH sells too (`?ethflow=1`, rails-server cowRail.ts): the trades route then
 *  lists them, `kind` on every row. */
const ETHFLOW = "ethflow=1";

/** The query a URL carries: `token` addresses, `pair=1`, `before`, `limit`.
 *  Anything malformed is dropped. */
export function parseCowTradesQuery(sp: URLSearchParams): CowTradesQuery {
  const tokens = (sp.get("token") ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => ADDRESS.test(t))
    .slice(0, 20);
  const before = sp.get("before");
  const limit = Number(sp.get("limit"));
  return {
    tokens: [...new Set(tokens)],
    pair: sp.get("pair") === "1" && tokens.length === 2,
    before: before && CURSOR.test(before) ? before : undefined,
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : undefined,
  };
}

/** A wallet's trades. Each trade's `aave` is null where the answer has none, so an
 *  answer from before rails-server served the field reads as no swap. Outside
 *  production, `COW_AAVE_SWAP_FIXTURES=1` sets `aave` from the swaps read on
 *  production for ui-jobs 853 (lib/cow/dev-aave-swap-fixture.json, by trade id)
 *  where the answer has none, so the link can be read before the route is deployed. */
export async function readCowTrades(
  wallet: string,
  q: CowTradesQuery,
  readerIp?: string,
  signal?: AbortSignal,
): Promise<CowTradesPage> {
  const p = new URLSearchParams();
  if (q.tokens.length) p.set("token", q.tokens.join(","));
  if (q.pair) p.set("pair", "1");
  if (q.before) p.set("before", q.before);
  if (q.limit) p.set("limit", String(q.limit));
  if (cowTradesServerFilters) {
    if (q.kinds?.length) p.set("kind", q.kinds.join(","));
    if (q.since != null) p.set("since", String(q.since));
    if (q.until != null) p.set("until", String(q.until));
    if (q.numbered) p.set("numbered", "1");
  }
  const qs = p.toString().replace(/%2C/g, ",");
  const page = await read<CowTradesPage>(`/${wallet}/trades?${qs ? `${qs}&` : ""}${ETHFLOW}`, readerIp, signal);
  let fixture: Record<string, CowTradeAaveSwap> | null = null;
  if (process.env.NODE_ENV !== "production" && process.env.COW_AAVE_SWAP_FIXTURES === "1")
    fixture = (await import("@/lib/cow/dev-aave-swap-fixture.json")).default as Record<string, CowTradeAaveSwap>;
  if (process.env.NODE_ENV !== "production" && process.env.COW_ADAPTER_TRADE_FIXTURES === "1" && !q.tokens.length)
    await mergeAdapterTradeFixture(page, wallet, q);
  for (const t of page.trades) {
    t.aave = t.aave ?? fixture?.[t.id] ?? null;
    t.owner = t.owner ?? null;
    t.placedBy = t.placedBy ?? null;
  }
  return page;
}

/** Dev only (`COW_ADAPTER_TRADE_FIXTURES=1`, never in production; with `COW_ADAPTER_UNREAD_FIXTURE=1` too the page also
 *  answers `adapterTrades: "unread"`): adds the adapter-placed trades in
 *  lib/cow/dev-adapter-trade-fixture.json, read on production from the settlement route, to the
 *  wallet's page where the trades route does not return them yet (the server half, ui-jobs follow-up
 *  to 853). A trade joins a page whose `before` cursor lies past it, in id order. */
async function mergeAdapterTradeFixture(page: CowTradesPage, wallet: string, q: CowTradesQuery): Promise<void> {
  const all = (await import("@/lib/cow/dev-adapter-trade-fixture.json")).default as Record<
    string,
    { trades: CowTradesPage["trades"]; tokens: CowTradesPage["tokens"] }
  >;
  const entry = all[wallet.toLowerCase()];
  if (!entry) return;
  if (process.env.COW_ADAPTER_UNREAD_FIXTURE === "1") page.adapterTrades = "unread";
  const key = (id: string) => id.split("-").map(Number);
  const cmp = (a: string, b: string) => {
    const [x, y] = [key(a), key(b)];
    return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) as number;
  };
  const have = new Set(page.trades.map((t) => t.id));
  const add = entry.trades.filter((t) => !have.has(t.id) && (!q.before || cmp(t.id, q.before) < 0));
  if (!add.length) return;
  page.trades = [...page.trades, ...add].sort((a, b) => cmp(b.id, a.id));
  if (q.limit) page.trades = page.trades.slice(0, q.limit);
  page.tokens = { ...entry.tokens, ...page.tokens };
  if (page.matched != null) page.matched += add.length;
}

/** The wallet's tokens and counts. The CoW pages read its ETH sells too (`ethflow`); the wallet view's row (W7)
 *  reads without them, as before. */
export function readCowTokens(
  wallet: string,
  readerIp?: string,
  signal?: AbortSignal,
  ethflow = true,
): Promise<CowWalletTokens> {
  return read<CowWalletTokens>(`/${wallet}/tokens${ethflow ? `?${ETHFLOW}` : ""}`, readerIp, signal);
}

const TRADE_ID = /^\d{1,10}-\d{1,6}-\d{1,6}$/;

/** The wallet's CoW trades as rail-map figures (rails-server GET /api/cow/rail/:address): routes, token groups,
 *  receivers, a count a month. `token` narrows the months; `trade` adds one trade's place among the wallet's
 *  trades (the event page's one read). */
export function readCowRail(
  wallet: string,
  q: { tokens?: string[]; trade?: string; groups?: number } = {},
  readerIp?: string,
  signal?: AbortSignal,
): Promise<CowRailAnswer> {
  const p = new URLSearchParams();
  const tokens = (q.tokens ?? []).filter((t) => ADDRESS.test(t)).slice(0, 20);
  if (tokens.length) p.set("token", tokens.join(","));
  if (q.trade) {
    if (!TRADE_ID.test(q.trade)) throw new CowReadError(400, "malformed trade id");
    p.set("trade", q.trade);
  }
  if (q.groups && Number.isInteger(q.groups) && q.groups >= 1 && q.groups <= 8) p.set("groups", String(q.groups));
  const qs = p.toString().replace(/%2C/g, ",");
  return read<CowRailAnswer>(`/${wallet}${qs ? `?${qs}` : ""}`, readerIp, signal, "/api/cow/rail");
}

/** The wallet view's budget for the CoW read (W7). */
const WALLET_VIEW_COW_MS = 3000;

/** The wallet's CoW summary for the wallet view (W7): its trades and its
 *  first and last trade, at the checkpoint block. Null when the wallet has
 *  no trade, or the read fails or runs past its budget; the view then draws
 *  no CoW row. */
export async function readCowWalletEntry(wallet: string, readerIp?: string): Promise<CowWalletEntry | null> {
  try {
    const { summary, asOf } = await readCowTokens(wallet, readerIp, AbortSignal.timeout(WALLET_VIEW_COW_MS), false);
    return summary.trades > 0 ? { summary, asOf } : null;
  } catch {
    return null;
  }
}

const TX_HASH = /^0x[0-9a-f]{64}$/;

/** A settlement's trades with the clearing prices its settle() call gave them
 *  (rails-server GET /api/cow/ethereum/settlement/:block/:tx). Outside
 *  production, `COW_SETTLEMENT_FIXTURES=1` answers from the settlements read
 *  on chain for ui-jobs 711 (scripts/fixtures/cow-settlement/<tx>.json), a 404
 *  for any other, so the panel can be read before the route is deployed. */
export async function readCowSettlement(
  block: number,
  txHash: string,
  readerIp?: string,
  signal?: AbortSignal,
): Promise<CowSettlement> {
  const tx = txHash.toLowerCase();
  if (!Number.isSafeInteger(block) || block < 0 || !TX_HASH.test(tx))
    throw new CowReadError(400, "malformed block or hash");
  if (process.env.NODE_ENV !== "production" && process.env.COW_SETTLEMENT_FIXTURES === "1") {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    try {
      const body = JSON.parse(
        await readFile(join(process.cwd(), "scripts/fixtures/cow-settlement", `${tx}.json`), "utf8"),
      ) as CowSettlement;
      if (body.blockNumber !== block) throw new CowReadError(404, "no such settlement in the fixtures");
      return body;
    } catch (err) {
      throw err instanceof CowReadError ? err : new CowReadError(404, "no such settlement in the fixtures");
    }
  }
  return read<CowSettlement>(`/${block}/${tx}`, readerIp, signal, "/api/cow/ethereum/settlement");
}

/** The Aave CoW figures' budget: a cold read on the server takes about 7 s (Aave V3's 92,000 swaps), then it is held
 *  for an hour. Past this the proxy answers 504 and the block keeps its loading line. */
const COW_AAVE_MS = 15_000;

const timeoutOr = (signal?: AbortSignal) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(COW_AAVE_MS)]) : AbortSignal.timeout(COW_AAVE_MS);

/** The CoW figures across one Aave family's swaps (rails-server GET /api/cow/ethereum/aave/:family/totals). */
export function readCowAaveTotals(
  family: CowAaveFamily,
  readerIp?: string,
  signal?: AbortSignal,
): Promise<CowAaveTotals> {
  return read<CowAaveTotals>(`/${family}/totals`, readerIp, timeoutOr(signal), "/api/cow/ethereum/aave");
}

/** One page of the swaps behind a figure (rails-server GET /api/cow/ethereum/aave/:family/swaps). */
export function readCowAaveSwaps(
  family: CowAaveFamily,
  q: { figure: CowAaveFigure; sort: CowAaveSort; offset: number; limit: number },
  readerIp?: string,
  signal?: AbortSignal,
): Promise<CowAaveSwapsPage> {
  const p = new URLSearchParams({ figure: q.figure, sort: q.sort, offset: String(q.offset), limit: String(q.limit) });
  return read<CowAaveSwapsPage>(`/${family}/swaps?${p}`, readerIp, timeoutOr(signal), "/api/cow/ethereum/aave");
}
