import { NextRequest, NextResponse } from "next/server";
import { leaveOutContracts } from "@/lib/shared/listed-contracts";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import { buildFxPositionRows, type RawFxPositionRow } from "@/lib/sources/api/fx-positions";
import { publicErrorMessage } from "@/lib/api/public-error";

// api arm of the f(x) V2 position listing — the LIVE rails-server index.
// rails-server does the structural filter/sort/paginate over mv_fx_positions ⋈
// fx_position_chain ⋈ fx_pool_state and returns the page slice as raw
// per-position rows; we shape the card (buildFxPositionRows). Current
// collateral/debt/owner in those rows are the SETTLED sweep values — the only
// valid source for f(x) current state. Returns the same { success, data,
// pagination } envelope as the sibling listings.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;

interface PositionsRawResponse {
  positions: RawFxPositionRow[];
  total: number;
  limit: number;
  offset: number;
}

export async function GET(request: NextRequest) {
  const readerIp = readerIpFromRequest(request);
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ success: false, error: "Server configuration error" }, { status: 500 });
  }

  const sp = request.nextUrl.searchParams;
  try {
    const qs = new URLSearchParams();
    if (sp.get("positionId")) qs.set("positionId", sp.get("positionId")!);
    if (sp.get("owner")) qs.set("owner", sp.get("owner")!);
    if (sp.get("pools")) qs.set("pools", sp.get("pools")!);
    if (sp.get("status")) qs.set("status", sp.get("status")!);
    // Forwarded only as its one value: rails-server answers an empty `ended` with a 400.
    if (sp.get("ended") === "liquidated") qs.set("ended", "liquidated");
    // A debt, collateral or transaction-count bound is forwarded only as a
    // whole number.
    for (const k of ["minDebt", "maxDebt", "minCollUsd", "maxCollUsd", "minTx", "maxTx"]) {
      const v = sp.get(k);
      if (v != null && /^\d+$/.test(v)) qs.set(k, v);
    }
    if (sp.get("sortBy")) qs.set("sortBy", sp.get("sortBy")!);
    qs.set("sortOrder", sp.get("sortOrder") === "asc" ? "asc" : "desc");
    if (sp.get("limit") != null) qs.set("limit", sp.get("limit")!);
    if (sp.get("offset") != null) qs.set("offset", sp.get("offset")!);

    leaveOutContracts(qs);
    const url = `${RAILS_API_URL}/api/fx/positions?${qs.toString()}`;
    const response = await fetch(url, createAuthFetchOptions({ signal: request.signal }, readerIp));
    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return NextResponse.json(
        { success: false, error: `Backend error: ${response.statusText}` },
        { status: response.status },
      );
    }
    const raw = (await response.json()) as PositionsRawResponse;
    const data = buildFxPositionRows(raw.positions);
    return NextResponse.json(
      {
        success: true,
        data,
        pagination: { total: raw.total, limit: raw.limit, offset: raw.offset },
      },
      { headers: proxyCacheControl(response, LISTING_CACHE_CONTROL) },
    );
  } catch (error) {
    console.error("Error fetching fx positions from backend:", error);
    const message = publicErrorMessage(error, "Failed to fetch positions");
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
