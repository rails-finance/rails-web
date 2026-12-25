// Compound's oracle price at an event's block, by `${block}:${market}`: the
// stored prices first, the archive for the pairs the server has not stored.
// Where the stored read failed twice, the archive is asked for the viewed event's
// pairs alone. A pair in neither answer was not read.

import { fetchStoredV2Prices } from "@/lib/api/fetch-compound-stored-prices";
import { fetchCompoundV2PricesAt, type CompoundV2PricesAt } from "@/lib/api/fetch-compound-v2-prices-at";
import { storedV2None, storedV2Prices } from "@/lib/compound-v2/at-block-prices";

/** The pause before the stored prices are asked for again. */
const RETRY_MS = 600;

const unlessStopped = (err: unknown): null => {
  if ((err as { name?: string })?.name === "AbortError") throw err;
  return null;
};

export async function fetchCompoundV2EventPrices(
  pairs: string[],
  /** The pairs of the event being viewed. */
  viewed: ReadonlySet<string>,
  signal?: AbortSignal,
): Promise<CompoundV2PricesAt> {
  const out: CompoundV2PricesAt = { prices: new Map(), none: new Set() };
  if (pairs.length === 0) return out;
  const readStored = () => fetchStoredV2Prices(pairs, signal).catch(unlessStopped);
  let stored = await readStored();
  if (!stored) {
    await new Promise((go) => setTimeout(go, RETRY_MS));
    stored = await readStored();
  }
  let rest = pairs.filter((p) => viewed.has(p));
  if (stored) {
    for (const [k, v] of storedV2Prices(stored)) out.prices.set(k, v);
    for (const k of storedV2None(stored)) out.none.add(k);
    const missing = new Set(stored.missing);
    rest = pairs.filter((p) => missing.has(p));
  }
  if (rest.length > 0) {
    const read = await fetchCompoundV2PricesAt(
      rest,
      signal,
      rest.every((p) => viewed.has(p)),
    ).catch(unlessStopped);
    for (const [k, v] of read?.prices ?? []) out.prices.set(k, v);
    for (const k of read?.none ?? []) out.none.add(k);
  }
  return out;
}
