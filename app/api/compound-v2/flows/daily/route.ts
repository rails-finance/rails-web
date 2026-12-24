import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { routeBoxHop } from "@/lib/shared/proxy-answer";
import { respondZipped } from "@/lib/shared/zipped-answer";
import { readCompoundV2FlowsPart } from "@/lib/compound-v2/proxy-reads";
import { publicErrorMessage } from "@/lib/api/public-error";

// A Compound V2 wallet's life as the server adds it up: `?part=totals`, each
// line over the life; `?part=values`, by day. The read lives in lib/compound-v2/proxy-reads.ts, beside
// the days (`part=strip`), which the position page's loader reads.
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
    const asked = request.nextUrl.searchParams;
    return await respondZipped(asked, await readCompoundV2FlowsPart(asked, routeBoxHop(RAILS_API_URL, readerIp)));
  } catch (error) {
    console.error("Error fetching compound-v2 flows from backend:", error);
    const message = publicErrorMessage(error, "Failed to fetch flows");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
