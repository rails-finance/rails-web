// Client for /api/chain/compound-v2/prices-at — Compound V2's oracle price at
// each (block, market) pair a position's rows touch. A failed or partial read
// leaves pairs out, and the page says their price was not read.

const ROUTE = "/api/chain/compound-v2/prices-at";
const MAX_PAIRS = 400;

export interface CompoundV2PricesAt {
  prices: Map<string, number>;
  /** The pairs the oracle was asked for and gave no price. */
  none: Set<string>;
}

export async function fetchCompoundV2PricesAt(
  pairs: string[],
  signal?: AbortSignal,
  /** Each of the archive's calls is made once: a refused one is not repeated. */
  once = false,
): Promise<CompoundV2PricesAt | null> {
  if (pairs.length === 0) return { prices: new Map(), none: new Set() };
  if (pairs.length > MAX_PAIRS) return null;
  const res = await fetch(ROUTE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pairs, ...(once ? { once } : {}) }),
    signal,
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { prices?: Record<string, number>; none?: string[] };
  return { prices: new Map(Object.entries(body.prices ?? {})), none: new Set(body.none ?? []) };
}
