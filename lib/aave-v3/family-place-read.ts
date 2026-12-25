// An Aave V3 or SparkLend account's history read by place, between the box and
// the page: the rows as the family's timeline draws them, with what the page's
// first read takes beside them. SERVER-ONLY.

import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import {
  aaveFamilyLaneTokens,
  aaveFamilyPlaceOf,
  WHOLE_ROWS,
  type AaveFamilyPlaceFields,
  type UpstreamLane,
} from "@/lib/aave-v3/family-place";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { timelineCacheHeaders } from "@/lib/shared/decimals-unread";
import type { SsrHop } from "@/lib/shared/listing-ssr";
import { proxyOk, type ProxyAnswer } from "@/lib/shared/proxy-answer";
import { placeBody, placeEventRows, readUpstreamPlace, type UpstreamPlace } from "@/lib/shared/timeline-place-wire";
import { toTimelineWire } from "@/lib/shared/timeline-wire";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { folderLegAddresses, toServedFolder } from "@/lib/sources/api/timeline-folder-wire";
import type { Erc20Meta } from "@/lib/sources/chain/erc20-meta";

interface Family<R, M extends Erc20Meta> {
  /** The box's route. */
  path: string;
  /** What every read of it names besides the wallet. */
  key?: Record<string, string>;
  /** The addresses of the timeline's hidden assets. */
  hidden: (names: string) => string;
  rowTokens: (row: R) => string[];
  resolve: (addresses: string[]) => Promise<Map<string, M>>;
  /** `held`: the balances before the rows. Null where they are not known or
   *  rows are left out, so none can be counted up from them. */
  build: (
    rows: R[],
    wallet: string,
    metas: Map<string, M>,
    held: readonly UpstreamLane[] | null,
  ) => { wallet: string; events: BaseActivityEvent[] };
}

/** The grouped rows round one place in the history. `opening` is a page's first
 *  read, which also takes the lifetime interest, a closed account's last life
 *  and, where the history is short, all of it. */
export async function readAaveFamilyPlace<R, M extends Erc20Meta = Erc20Meta>(
  family: Family<R, M>,
  sp: URLSearchParams,
  hop: SsrHop,
  opening: boolean,
): Promise<ProxyAnswer<unknown>> {
  const filtered = ["hideActions", "hideAssets", "from", "to"].some((k) => sp.get(k));
  const got = await readUpstreamPlace<R>(family.path, sp, hop, family.hidden, {
    ...family.key,
    ...(filtered || sp.get("counts") ? {} : { held: "1" }),
    ...(opening ? { lanes: "1", life: "1", whole: String(WHOLE_ROWS) } : {}),
  });
  if ("refused" in got) return got.refused;
  const { response } = got;
  const upstream = got.upstream as UpstreamPlace<R> & AaveFamilyPlaceFields;
  const { earlier } = upstream;
  const wallet = sp.get("wallet")!;
  const rows = placeEventRows(upstream);
  const metas = await family.resolve([
    ...rows.flatMap(family.rowTokens),
    ...folderLegAddresses(upstream.rows),
    ...aaveFamilyLaneTokens(upstream),
    ...(upstream.counts ?? []).flatMap((c) => c.assets),
  ]);
  const built = family.build(
    rows,
    wallet,
    metas,
    filtered || (!earlier && upstream.before.events > 0) ? null : (earlier?.held ?? []),
  );
  const names = {
    symbol: (key: string) => metas.get(key)?.symbol,
    decimals: (key: string) => (metas.get(key)?.unresolved ? undefined : metas.get(key)?.decimals),
  };
  const body = {
    ...placeBody(upstream, built, {
      folder: (f) => toServedFolder(f, names),
      asset: (key) => metas.get(key.toLowerCase())?.symbol ?? key,
    }),
    ...aaveFamilyPlaceOf(upstream, wallet, metas),
  };
  return proxyOk(
    toTimelineWire(body, MAINNET_CHAIN_ID),
    [...metas.values()].some((m) => m.unresolved)
      ? { "Cache-Control": "no-store" }
      : timelineCacheHeaders(built.events, proxyCacheControl(response, LISTING_CACHE_CONTROL)),
  );
}
