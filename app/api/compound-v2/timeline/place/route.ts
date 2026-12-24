import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { respondWith, routeBoxHop } from "@/lib/shared/proxy-answer";
import { readCompoundV2Place } from "@/lib/compound-v2/proxy-reads";
import { publicErrorMessage } from "@/lib/api/public-error";

// The grouped rows of a Compound V2 wallet's history round one place in it:
// `?at=` (unix seconds), `?event=` or `?ordinal=`, with `?older=` and `?newer=`
// rows each side. The read and the shaping live in
// lib/compound-v2/proxy-reads.ts, which the position page's loader calls too.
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

  try {
    return respondWith(await readCompoundV2Place(request.nextUrl.searchParams, routeBoxHop(RAILS_API_URL, readerIp)));
  } catch (error) {
    console.error("Error fetching compound-v2 timeline place from backend:", error);
    const message = publicErrorMessage(error, "Failed to fetch timeline");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
