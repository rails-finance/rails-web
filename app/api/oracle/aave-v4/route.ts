import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { HEAD_READ_CACHE_CONTROL } from "@/lib/api/proxy-cache";
import { readerIpFromRequest } from "@/lib/api/reader-ip";

const RAILS_API_URL = process.env.RAILS_API_URL;

// Proxy to rails-server's /api/oracle/aave-v4 — the on-chain oracle price map
// (asset address → USD) read from the same Chainlink feeds Aave's risk engine
// uses. Lets On-chain-values value collateral/debt as chain-derived instead of
// DefiLlama. Sibling of the liquity-v2 oracle proxy.
//
// `?block=N` asks for the same read PINNED to a past block — the feeds' own
// state then, which the market note's earlier end is read from. That answer
// cannot change, so the backend's immutable Cache-Control is passed straight
// through. The head map is the same for every reader and kept 30 s at the edge.
export async function GET(request: NextRequest) {
  const readerIp = readerIpFromRequest(request);
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ success: false, error: "Server configuration error" }, { status: 500 });
  }

  const block = request.nextUrl.searchParams.get("block");
  if (block !== null && !/^\d+$/.test(block)) {
    return NextResponse.json({ success: false, error: "block must be a whole block number" }, { status: 400 });
  }

  try {
    const url = `${RAILS_API_URL}/api/oracle/aave-v4${block !== null ? `?block=${block}` : ""}`;
    const response = await fetch(url, createAuthFetchOptions(undefined, readerIp));

    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return NextResponse.json(
        { success: false, error: `Backend error: ${response.statusText}` },
        { status: response.status },
      );
    }

    const data = await response.json();
    const cacheControl = response.headers.get("cache-control");
    return NextResponse.json(data, {
      ...(data?.pinned === true && cacheControl
        ? { headers: { "Cache-Control": cacheControl } }
        : block === null && data?.success === true
          ? { headers: { "Cache-Control": HEAD_READ_CACHE_CONTROL } }
          : {}),
    });
  } catch (error) {
    console.error("Error fetching aave-v4 oracle prices from backend:", error);
    return NextResponse.json({ success: false, error: "Failed to fetch aave-v4 oracle prices" }, { status: 500 });
  }
}
