// This CDP's live share card — a second consumer of `loadPolarisPositionTail`,
// the exact same server read the page itself awaits (see `page.tsx` beside
// this file), plus the market board the listing reads for its ratio, plus the
// CDP's chain read at head (`loadPolarisPositionFromChain`, the loader behind
// the page's /api/chain/polaris/position), from which the card states the
// page's live window. All are server-side loaders called directly: no HTTP hop
// out of this route.

import { normalizeCdpId, normalizeMarket } from "@/lib/polaris/asset-catalog";
import { loadPolarisPositionTail } from "@/lib/polaris/position-page-data";
import { polarisShareCardModel } from "@/lib/polaris/share-card";
import { loadPolarisMarketsFromChain, loadPolarisPositionFromChain } from "@/lib/sources/chain/polaris-position";
import { polarisSinceLastTouch } from "@/lib/polaris/since-last-touch";
import { isPolarisEvent } from "@/lib/shared/types/event-shape";
import { positionImage } from "@/lib/share/position-image";
import { opened } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ market: string; id: string }>;
}

/** A testnet with no record has no image. */
export const cdpImage = (record: PolarisDeployment | null) => {
  const d = opened(record);
  if (!d) return async () => new Response(null, { status: 404 });
  return async ({ params }: Props) => {
    const { market: rawMarket, id: rawId } = await params;
    return positionImage({
      session: d.session,
      load: async () => {
        const market = normalizeMarket(rawMarket);
        const id = normalizeCdpId(rawId);
        if (!market || !id) return null;
        // The market board rides beside the tail — one multicall per image
        // render, the same read the listing makes, so the card can carry the
        // ratio. It is allowed to fail: a null board drops the ratio stat and
        // the image still renders.
        // The chain read is allowed to fail too: without it there is no live
        // window, and the card carries the indexed summary.
        const [tail, markets, chain] = await Promise.all([
          loadPolarisPositionTail(d, market, id),
          loadPolarisMarketsFromChain(d).catch(() => null),
          loadPolarisPositionFromChain(d, market, id).catch(() => null),
        ]);
        const events = (tail.events ?? []).filter(isPolarisEvent);
        const liveWindow = chain && events.length > 0 ? polarisSinceLastTouch(chain, events) : null;
        return polarisShareCardModel(d, tail.position, markets, liveWindow);
      },
    });
  };
};
