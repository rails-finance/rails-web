import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import {
  buildMorphoTimeline,
  resolveMarketMeta,
  type RawMorphoTimelineResponse,
} from "@/lib/sources/api/morpho-timeline";
import { toTimelineWire } from "@/lib/shared/timeline-wire";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { UpstreamFolder } from "@/lib/sources/api/timeline-folder-wire";
import { morphoServedFolder } from "@/lib/sources/api/lender-folder-wire";
import { SHAPE_RUNS_PARAM } from "@/lib/shared/timeline-folder";
import { publicErrorMessage } from "@/lib/api/public-error";

// Opening one Morpho folder — the members behind a header on
// `/timeline?group=1`. The SparkLend twin (app/api/spark/timeline/folder)
// carries the argument: a folder row holds its members' aggregate and never
// its members (decision 0019, evening amendment), an open is an audit and may
// be slow, `?event=` is the durable key and `?folder=` the response-scoped
// one, and a refusal is passed through as its own sentence and code. A folder
// on a segment carries the segment's `?from=`/`?to=`. Members come back in the
// `/timeline` row shape with the market params beside them, so
// `buildMorphoTimeline` is reused as it is. Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;

export async function GET(request: NextRequest, context: { params: Promise<{ positionId: string }> }) {
  const readerIp = readerIpFromRequest(request);
  const { positionId } = await context.params;
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }
  const sp = request.nextUrl.searchParams;
  try {
    const qs = new URLSearchParams();
    for (const k of ["event", "folder", "from", "to"]) {
      const v = sp.get(k);
      if (v) qs.set(k, v);
    }
    qs.set(SHAPE_RUNS_PARAM, "1");
    qs.set("inputs", "1");
    const response = await fetch(
      `${RAILS_API_URL}/api/morpho/position/${encodeURIComponent(positionId)}/timeline/folder?${qs.toString()}`,
      createAuthFetchOptions(undefined, readerIp),
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
      return NextResponse.json(
        { error: "Not found", code: body?.code ?? "UNKNOWN_FOLDER", message: body?.message ?? response.statusText },
        { status: response.status },
      );
    }
    const upstream = (await response.json()) as Omit<RawMorphoTimelineResponse, "totalEvents"> & {
      folder: UpstreamFolder;
    };
    const [data, meta] = await Promise.all([
      buildMorphoTimeline({ ...upstream, totalEvents: upstream.rows.length, cutoffBlock: null }),
      resolveMarketMeta(upstream.marketId, upstream.marketParams),
    ]);
    const folder = morphoServedFolder(upstream.folder, meta);
    return NextResponse.json(toTimelineWire({ ...data, folder }, MAINNET_CHAIN_ID), {
      headers: proxyCacheControl(response, LISTING_CACHE_CONTROL),
    });
  } catch (error) {
    console.error("Error opening morpho timeline folder:", error);
    const message = publicErrorMessage(error, "Failed to open folder");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
