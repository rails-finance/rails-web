// The query the CoW trades route reads (rails-server api/src/routes/cow.ts,
// GET /api/cow/ethereum/wallet/:address/trades; ui-jobs 988): what a URL
// carries, parsed, and the query string sent upstream. The route's kind,
// since, until and numbered params are built (rails-server wt/cow-order-kind)
// and not deployed: `COW_TRADES_SERVER_FILTERS` gates them, and turning it on
// is the whole switch. Off, the page's Kind and Date filters narrow the loaded
// trades; on, they go to the server, which pages and counts within them.
// Pure, and imports nothing through `@/`: scripts/test loads it directly.

import type { CowRouteKind } from "./types";

/** Whether the trades route takes kind, since, until and numbered: false until rails-server deploys them. */
export const COW_TRADES_SERVER_FILTERS = false;

/** The route kinds in the server's order. */
export const COW_TRADE_KINDS: readonly CowRouteKind[] = ["direct", "aave_adapter", "ethflow"];

export interface CowTradesQuery {
  tokens: string[];
  pair: boolean;
  before?: string;
  limit?: number;
  /** Any subset (`kind=direct,aave_adapter,ethflow`). */
  kinds?: CowRouteKind[];
  /** Unix seconds, inclusive, UTC; each may stand alone. A since after its until is dropped with it (the route
   *  answers that with a 400). */
  since?: number;
  until?: number;
  /** Each row's wallet-wide `n` (`numbered=1`; the route needs ethflow=1, which every read sends), asked on a
   *  filtered view only: the plain list numbers its rows from the count. */
  numbered?: boolean;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const CURSOR = /^\d+-\d+-\d+$/;
const SECONDS = /^\d{1,12}$/;

/** The CoW pages read the wallet's ETH sells too (`?ethflow=1`): the route then lists them, `kind` on every row. */
export const COW_ETHFLOW_PARAM = "ethflow=1";

/** The query a URL carries: `token` addresses, `pair=1`, `before`, `limit`, `kind`, `since`, `until`,
 *  `numbered=1`. Anything malformed is dropped. */
export function parseCowTradesQuery(sp: URLSearchParams): CowTradesQuery {
  const tokens = (sp.get("token") ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => ADDRESS.test(t))
    .slice(0, 20);
  const before = sp.get("before");
  const limit = Number(sp.get("limit"));
  const asked = new Set((sp.get("kind") ?? "").split(",").map((k) => k.trim()));
  const kinds = COW_TRADE_KINDS.filter((k) => asked.has(k));
  const sec = (k: string) => {
    const v = sp.get(k);
    return v && SECONDS.test(v) ? Number(v) : undefined;
  };
  let since = sec("since");
  let until = sec("until");
  if (since != null && until != null && since > until) since = until = undefined;
  return {
    tokens: [...new Set(tokens)],
    pair: sp.get("pair") === "1" && tokens.length === 2,
    before: before && CURSOR.test(before) ? before : undefined,
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : undefined,
    ...(kinds.length ? { kinds } : {}),
    ...(since != null ? { since } : {}),
    ...(until != null ? { until } : {}),
    ...(sp.get("numbered") === "1" ? { numbered: true } : {}),
  };
}

/** The query string the route is read with, ending in `ethflow=1`, commas left readable. The kind, time and
 *  numbered params go only with `serverFilters`. */
export function cowTradesSearch(q: CowTradesQuery, serverFilters = COW_TRADES_SERVER_FILTERS): string {
  const p = new URLSearchParams();
  if (q.tokens.length) p.set("token", q.tokens.join(","));
  if (q.pair) p.set("pair", "1");
  if (q.before) p.set("before", q.before);
  if (q.limit) p.set("limit", String(q.limit));
  if (serverFilters) {
    const kinds = COW_TRADE_KINDS.filter((k) => q.kinds?.includes(k));
    // All three kinds is no kind filter.
    if (kinds.length && kinds.length < COW_TRADE_KINDS.length) p.set("kind", kinds.join(","));
    const open = q.since != null && q.until != null && q.since > q.until;
    if (!open && q.since != null) p.set("since", String(q.since));
    if (!open && q.until != null) p.set("until", String(q.until));
    if (q.numbered) p.set("numbered", "1");
  }
  const qs = p.toString().replace(/%2C/g, ",");
  return `${qs ? `${qs}&` : ""}${COW_ETHFLOW_PARAM}`;
}

/** The page's Kind and Date choice and its tokens, as the server params: `numbered` on any filtered view. */
export function cowServerFilters(
  f: { kind: CowRouteKind | null; range: readonly [number, number] | null },
  tokensFiltered: boolean,
): Pick<CowTradesQuery, "kinds" | "since" | "until" | "numbered"> {
  const narrowed = f.kind != null || f.range != null;
  return {
    ...(f.kind ? { kinds: [f.kind] } : {}),
    ...(f.range ? { since: f.range[0], until: f.range[1] } : {}),
    ...(narrowed || tokensFiltered ? { numbered: true } : {}),
  };
}

/** The page's own proxy query (`/api/cow/…/trades`): the same params, without ethflow=1, which the proxy adds. */
export function cowProxySearch(q: CowTradesQuery, serverFilters = COW_TRADES_SERVER_FILTERS): string {
  return cowTradesSearch(q, serverFilters).replace(/&?ethflow=1$/, "");
}
