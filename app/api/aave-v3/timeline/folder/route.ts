import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import { timelineCacheHeaders } from "@/lib/shared/decimals-unread";
import { buildAaveV3Timeline, type MvRow } from "@/lib/sources/api/aave-v3-timeline";
import { toTimelineWire } from "@/lib/shared/timeline-wire";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { resolveErc20Meta } from "@/lib/sources/chain/erc20-meta";
import { toServedFolder } from "@/lib/sources/api/timeline-folder-wire";
import {
  folderPagePlace,
  folderPageQuery,
  folderRefusal,
  type UpstreamFolderPage,
} from "@/lib/shared/timeline-place-wire";
import { respondWith, routeBoxHop } from "@/lib/shared/proxy-answer";
import { hiddenReserves } from "@/lib/aave-v3/proxy-reads";
import { publicErrorMessage } from "@/lib/api/public-error";

// Opening one Aave V3 folder — the members behind a header on
// `/timeline?group=1`. The SparkLend twin of this route carries the argument in
// full (app/api/spark/timeline/folder/route.ts); only the market axis differs,
// and it differs the same way it does on `/timeline`: a position is per
// (wallet, market), so the market rides every hop.
//
// A folder row carries its members' aggregate and never its members
// (decision 0019, evening amendment, rule 2). The read may be genuinely slow
// and that is by design (rule 3) — folders are computed on demand and cached
// on the position's tip, never materialised — because the header has already
// answered the question, so an open is an audit.
//
// TWO KEYS, ONE DURABLE: `?event=` is an event key, a chain coordinate, and is
// what a permalink carries; `?folder=` is the response-scoped convenience form.
// A refusal comes back as a stated code and sentence, never an empty list.
//
// A folder on a segment carries the segment's `?from=`/`?to=`, and one from a
// place read `?life=1`, which comes in pages (`cursor`, `newer`) and takes the
// timeline's filters.
// Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;

export async function GET(request: NextRequest) {
  const readerIp = readerIpFromRequest(request);
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }

  const sp = request.nextUrl.searchParams;
  const wallet = sp.get("wallet");
  if (!wallet) return NextResponse.json({ error: "wallet is required" }, { status: 400 });

  try {
    const hidden = await hiddenReserves(sp, routeBoxHop(RAILS_API_URL, readerIp));
    if (typeof hidden !== "string") return respondWith(hidden.refused);
    const qs = folderPageQuery(sp, wallet, () => hidden);
    // `swaps=1` and `fees=1` as on /timeline, so the folder is cut from the same
    // grouping and counts alike.
    qs.set("swaps", "1");
    qs.set("fees", "1");
    const market = sp.get("market");
    if (market) qs.set("market", market);
    const url = `${RAILS_API_URL}/api/aave-v3/timeline/folder?${qs.toString()}`;
    const response = await fetch(url, createAuthFetchOptions(undefined, readerIp));
    if (!response.ok) return respondWith(await folderRefusal(response));
    const upstream = (await response.json()) as UpstreamFolderPage<MvRow>;
    const legAddresses = (upstream.folder?.legs ?? [])
      .filter((leg) => leg.assetKeyKind === "tokenAddress" && leg.asset)
      .map((leg) => leg.asset.toLowerCase());
    const [data, legMetas] = await Promise.all([
      buildAaveV3Timeline(upstream.rows, wallet),
      resolveErc20Meta(legAddresses),
    ]);
    const names = {
      symbol: (key: string) => legMetas.get(key)?.symbol,
      decimals: (key: string) => (legMetas.get(key)?.unresolved ? undefined : legMetas.get(key)?.decimals),
    };
    const body = {
      ...data,
      ...(upstream.folder ? { folder: toServedFolder(upstream.folder, names) } : {}),
      ...folderPagePlace(upstream),
    };
    return NextResponse.json(toTimelineWire(body, MAINNET_CHAIN_ID), {
      headers: [...legMetas.values()].some((m) => m.unresolved)
        ? { "Cache-Control": "no-store" }
        : timelineCacheHeaders(data.events, proxyCacheControl(response, LISTING_CACHE_CONTROL)),
    });
  } catch (error) {
    console.error("Error opening aave-v3 timeline folder:", error);
    const message = publicErrorMessage(error, "Failed to open folder");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
