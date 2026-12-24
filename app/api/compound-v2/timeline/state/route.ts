import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { respondWith, routeBoxHop } from "@/lib/shared/proxy-answer";
import { readCompoundV2State } from "@/lib/compound-v2/proxy-reads";
import { publicErrorMessage } from "@/lib/api/public-error";

// Where a Compound V2 account stands before a stretch of its events, and what
// each of them was priced at: `?first=` and `?last=` are event keys. The read
// lives in lib/compound-v2/proxy-reads.ts.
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
    return respondWith(await readCompoundV2State(request.nextUrl.searchParams, routeBoxHop(RAILS_API_URL, readerIp)));
  } catch (error) {
    console.error("Error fetching compound-v2 state from backend:", error);
    const message = publicErrorMessage(error, "Failed to fetch the state");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
