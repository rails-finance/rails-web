import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import { buildCompoundV2Timeline, type CompoundV2MvRow } from "@/lib/sources/api/compound-v2-timeline";
import { toTimelineWire } from "@/lib/shared/timeline-wire";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { UpstreamFolder, UpstreamFolderMembers } from "@/lib/sources/api/timeline-folder-wire";
import { compoundV2ServedFolder } from "@/lib/sources/api/compound-folder-wire";
import { SHAPE_RUNS_PARAM } from "@/lib/shared/timeline-folder";
import { symbolsToMarketKeys } from "@/lib/compound-v2/proxy-reads";
import { retryAfterOf } from "@/lib/shared/proxy-answer";
import { publicErrorMessage } from "@/lib/api/public-error";

// Opening one Compound V2 folder — the members behind a header on
// `/timeline?group=1`. The SparkLend twin (app/api/spark/timeline/folder)
// carries the argument: a folder row holds its members' aggregate and never
// its members (decision 0019, evening amendment), an open is an audit and may
// be slow, `?event=` is the durable key and `?folder=` the response-scoped
// one, and a refusal is passed through as its own sentence and code. A folder
// on a segment carries the segment's `?from=`/`?to=`, and one from a place
// read `?life=1`, which comes in pages (`cursor`, `newer`) and takes the
// timeline's filters. Members come back in the
// `/timeline` row shape, so `buildCompoundV2Timeline` is reused as it is.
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
    const qs = new URLSearchParams({ wallet });
    for (const k of ["event", "folder", "from", "to", "life", "hideActions", "cursor", "newer"]) {
      const v = sp.get(k);
      if (v) qs.set(k, v);
    }
    const hidden = sp.get("hideAssets");
    if (hidden) qs.set("hideAssets", symbolsToMarketKeys(hidden));
    qs.set(SHAPE_RUNS_PARAM, "1");
    const response = await fetch(
      `${RAILS_API_URL}/api/compound-v2/timeline/folder?${qs.toString()}`,
      createAuthFetchOptions(undefined, readerIp),
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { code?: string; message?: string } | null;
      // Asked to wait: no statement about the folder.
      const wait = retryAfterOf(response);
      if (wait) return NextResponse.json({ error: "Busy" }, { status: response.status, headers: wait });
      return NextResponse.json(
        { error: "Not found", code: body?.code ?? "UNKNOWN_FOLDER", message: body?.message ?? response.statusText },
        { status: response.status },
      );
    }
    const upstream = (await response.json()) as Omit<UpstreamFolderMembers<CompoundV2MvRow>, "folder"> & {
      // Absent on a page read by cursor.
      folder?: UpstreamFolder;
    };
    const data = buildCompoundV2Timeline(upstream.rows, wallet, upstream.rows.length);
    const { ordinals, total, matched, olderCursor, newerCursor } = upstream;
    const body = {
      ...data,
      ...(upstream.folder ? { folder: compoundV2ServedFolder(upstream.folder) } : {}),
      ...(ordinals ? { ordinals, total, matched, olderCursor, newerCursor } : {}),
    };
    return NextResponse.json(toTimelineWire(body, MAINNET_CHAIN_ID), {
      headers: proxyCacheControl(response, LISTING_CACHE_CONTROL),
    });
  } catch (error) {
    console.error("Error opening compound-v2 timeline folder:", error);
    const message = publicErrorMessage(error, "Failed to open folder");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
