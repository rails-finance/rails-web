import "server-only";

// Clients for rails-server's Slipstream routes (rails-ops ui-jobs 566): one
// position at the head and 30 days back, and a wallet's positions, staked and
// unstaked, on a site (lib/aerodrome/sites.ts): Aerodrome on Base at
// /api/at-block/aerodrome. Raw values; lib/aerodrome/position.ts does the math. Cached
// as the routes cache, a minute.
//
// SERVER-ONLY: reads RAILS_API_URL and the bearer token.

import { readAtBlock, type UniAnswer } from "@/lib/api/fetch-uniswap";
import { AERODROME, type SlipstreamSite } from "@/lib/aerodrome/sites";
import type { AeroPositionRead, AeroPositionsRead, SlipstreamDeployment } from "@/lib/aerodrome/types";

/** GET /api/at-block/<site>/position */
export function fetchAerodromePosition(
  deployment: SlipstreamDeployment,
  id: string,
  site: SlipstreamSite = AERODROME,
): Promise<UniAnswer<AeroPositionRead>> {
  return readAtBlock(`/api/at-block/${site.id}/position?${new URLSearchParams({ deployment, id })}`, 60, site.id);
}

/** GET /api/at-block/<site>/positions */
export function fetchAerodromePositions(
  owner: string,
  site: SlipstreamSite = AERODROME,
): Promise<UniAnswer<AeroPositionsRead>> {
  return readAtBlock(
    `/api/at-block/${site.id}/positions?${new URLSearchParams({ owner: owner.toLowerCase() })}`,
    60,
    site.id,
  );
}
