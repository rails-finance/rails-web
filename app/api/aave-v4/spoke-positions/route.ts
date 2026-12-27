import { NextRequest, NextResponse } from "next/server";
import { leaveOutContracts } from "@/lib/shared/listed-contracts";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import type { AaveV4SpokePositionsResponse } from "@/lib/api/fetch-aave-v4-spoke-positions";

const RAILS_API_URL = process.env.RAILS_API_URL;

/**
 * Proxy to rails-server-onboarding's `/api/aave-v4/spoke-positions` list endpoint.
 * Pass-through of the query params (spoke, wallet, hasDebt, noDebt,
 * healthBelow, activeWithin, sortBy, sortOrder, limit, offset). The Express
 * route handles validation and a 5s statement timeout.
 */
export async function GET(request: NextRequest) {
  const readerIp = readerIpFromRequest(request);
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }

  try {
    const params = new URLSearchParams(request.nextUrl.searchParams);

    // The listing resolves an ENS name to its address before it asks
    // (lib/aave-v4/list-fetch.ts, ui-jobs 906).
    params.delete("ownerEns");

    // A transaction or USD bound is forwarded only as a whole number.
    for (const k of ["minTx", "maxTx", "minDebtUsd", "maxDebtUsd", "minCollUsd", "maxCollUsd"]) {
      const v = params.get(k);
      if (v != null && !/^\d+$/.test(v)) params.delete(k);
    }

    leaveOutContracts(params);
    const search = params.toString();
    const url = `${RAILS_API_URL}/api/aave-v4/spoke-positions${search ? `?${search}` : ""}`;
    const response = await fetch(url, createAuthFetchOptions(undefined, readerIp));

    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return NextResponse.json({ error: `Backend error: ${response.statusText}` }, { status: response.status });
    }

    const data: AaveV4SpokePositionsResponse = await response.json();
    return NextResponse.json(data, { headers: proxyCacheControl(response, LISTING_CACHE_CONTROL) });
  } catch (error) {
    console.error("Error fetching aave-v4 spoke-positions from backend:", error);
    return NextResponse.json({ error: "Failed to fetch spoke positions" }, { status: 500 });
  }
}
