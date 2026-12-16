// The search's assets (rails-ops ui-jobs 1045): `GET /api/search/assets`, read
// beside /api/search/index and merged in the browser, so the index never
// waits on the asset cards' build (lib/search/asset-index-build.ts). Cached
// for an hour, as the index is.

import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";
import { buildSearchAssets } from "@/lib/search/asset-index-build";

const REVALIDATE_SECONDS = 3600;

const cachedAssets = unstable_cache(buildSearchAssets, ["search-assets-v2"], { revalidate: REVALIDATE_SECONDS });

export async function GET() {
  try {
    const assets = await cachedAssets();
    return NextResponse.json(assets, {
      headers: {
        "Cache-Control": `public, max-age=300, s-maxage=${REVALIDATE_SECONDS}, stale-while-revalidate=86400`,
      },
    });
  } catch (error) {
    console.error("The search's asset list was not built:", error);
    // Kept a minute at the edge, so an api outage does not start a build on every visitor's focus.
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } },
    );
  }
}
