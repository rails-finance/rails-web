// Comet's oracle prices at a position's event blocks: the prices the server
// stores first (/api/compound/prices-at), the archive
// (/api/chain/compound/prices-at-block) for the blocks it has not stored. Where
// the stored read failed twice, the archive is asked for the viewed event's
// block alone. A block in neither answer was not read.

import { fetchStoredCometPrices } from "@/lib/api/fetch-compound-stored-prices";
import { storedCometFactors, storedCometPrices, type CometFactor } from "@/lib/compound/at-block-prices";
import type { CompoundDeploymentKey } from "@/lib/compound/deployments";

export const COMPOUND_CHAIN_ID = { ethereum: 1, base: 8453, arbitrum: 42161 } as const;

/** The deployments whose event-block prices and daily prices rails-server
 *  stores; elsewhere (Arbitrum) every price is an archive read and assets are
 *  carried between events at their latest priced row. */
export const COMPOUND_STORED: Record<CompoundDeploymentKey, boolean> = { ethereum: true, base: true, arbitrum: false };
/** Archive price reads in flight at once; the keyless Arbitrum gateway
 *  refuses a wide burst. */
const READS_AT_ONCE: Record<CompoundDeploymentKey, number> = { ethereum: 6, base: 6, arbitrum: 2 };
/** A failed archive read is asked once more where the gateway refuses
 *  bursts. */
const RETRY: Record<CompoundDeploymentKey, boolean> = { ethereum: false, base: false, arbitrum: true };
const RETRY_BACKOFF_MS = 800;
/** A read with no answer by then has failed. */
const READ_MS = 15_000;

/** One block's read: the prices, and an ETH-quoted Comet's two factors. */
type PricesAt = { prices: Record<string, number>; factors: Record<string, CometFactor> };
const cache = new Map<string, Promise<PricesAt | null>>();

/** Comet's oracle prices at one block, cached for the page's life (a past
 *  block's answer never changes); null where the read failed. */
export function loadPricesAt(
  deployment: CompoundDeploymentKey,
  market: string,
  block: number,
  assets: string[],
): Promise<PricesAt | null> {
  const url = `/api/chain/compound/prices-at-block?deployment=${deployment}&market=${market}&block=${block}&assets=${assets.join(",")}`;
  let p = cache.get(url);
  if (!p) {
    const once = () =>
      fetch(url, { signal: AbortSignal.timeout(READ_MS) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) =>
          d?.prices && typeof d.prices === "object"
            ? {
                prices: d.prices as Record<string, number>,
                factors: (d.factors && typeof d.factors === "object" ? d.factors : {}) as Record<string, CometFactor>,
              }
            : null,
        )
        .catch(() => null);
    // The keyless Arbitrum gateway refuses a burst now and then: one more
    // ask after a short back-off.
    p = once().then((v) =>
      v != null || !RETRY[deployment]
        ? v
        : new Promise<PricesAt | null>((r) => setTimeout(() => r(once()), RETRY_BACKOFF_MS)),
    );
    p.then((v) => {
      if (v == null) cache.delete(url);
    });
    cache.set(url, p);
  }
  return p;
}

/** The pause before the stored prices are asked for again. */
const RETRY_STORED_MS = 600;

export interface CometEventPrices {
  prices: Map<number, Record<string, number>>;
  factors: Map<number, Record<string, CometFactor>>;
}

export async function fetchCometEventPrices(p: {
  deployment: CompoundDeploymentKey;
  market: { key: string; comet: string };
  blocks: readonly number[];
  assets: string[];
  /** The block of the event being viewed. */
  viewed: number | null;
  /** The page has gone: no further block is asked for. */
  stopped?: () => boolean;
}): Promise<CometEventPrices> {
  const { deployment, market, blocks, assets, viewed, stopped } = p;
  const out: CometEventPrices = { prices: new Map(), factors: new Map() };
  if (blocks.length === 0) return out;
  let list = [...blocks];
  if (COMPOUND_STORED[deployment]) {
    // One limit for both asks.
    const limit = AbortSignal.timeout(READ_MS);
    const readStored = () =>
      fetchStoredCometPrices(COMPOUND_CHAIN_ID[deployment], market.comet, blocks, limit).catch(() => null);
    let stored = await readStored();
    if (!stored && !limit.aborted && !stopped?.()) {
      await new Promise((go) => setTimeout(go, RETRY_STORED_MS));
      if (!stopped?.()) stored = await readStored();
    }
    if (stored) {
      for (const b of blocks) {
        const s = stored.blocks[String(b)];
        if (!s) continue;
        // A stored block with no price is an answer: the Comet gave none.
        out.prices.set(b, storedCometPrices(s, assets) ?? {});
        out.factors.set(b, storedCometFactors(s, assets));
      }
      const missing = new Set(stored.missing);
      list = blocks.filter((b) => missing.has(b));
    } else list = viewed != null ? [viewed] : [];
  }
  let next = 0;
  const worker = async () => {
    while (!stopped?.() && next < list.length) {
      const b = list[next++];
      const r = await loadPricesAt(deployment, market.key, b, assets);
      if (r) {
        out.prices.set(b, r.prices);
        out.factors.set(b, r.factors);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE[deployment], list.length) }, worker));
  return out;
}
