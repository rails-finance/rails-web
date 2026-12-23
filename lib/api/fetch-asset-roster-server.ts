// The asset roster for an asset page's server render: GET /api/prices/assets
// on the box, the same answer app/api/prices/assets/route.ts proxies
// (rails-ops reference/asset-key-map.md).
//
// SERVER-ONLY. Reads `RAILS_API_URL` + `API_BEARER_TOKEN`; imported only from
// the asset page's Server Component.

import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import { ApiReadError, sharedApiRead } from "@/lib/api/shared-read";
import type { AssetRosterAnswer } from "@/lib/shared/asset-roster";

const SSR_FETCH_TIMEOUT_MS = 8000;

/** One token's roster entries on every chain and the entries they link to;
 *  null where the roster does not hold the token. Shared by all readers for an
 *  hour; a 404 is not kept. */
export async function fetchAssetRosterServer(token: string): Promise<AssetRosterAnswer | null> {
  try {
    return await sharedApiRead<AssetRosterAnswer>(`/api/prices/assets?token=${encodeURIComponent(token)}`, {
      revalidate: 3600,
      timeoutMs: SSR_FETCH_TIMEOUT_MS,
      readerIp: await readerIpFromHeaders(),
    });
  } catch (e) {
    if (e instanceof ApiReadError && e.status === 404) return null;
    throw e;
  }
}
