import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL, proxyCacheControl } from "@/lib/api/proxy-cache";
import { publicErrorMessage } from "@/lib/api/public-error";
import { redeemerFixture, redeemerRowsFixture } from "@/lib/liquity-v2/redeemer-fixture";
import { normalizeRedeemer } from "@/lib/liquity-v2/redeemer-routes";
import { liquityV2RedeemerQuery } from "@/lib/sources/api/liquity-v2-redeemer";

// A wallet's Liquity V2 redemptions, Trove by Trove: a proxy to rails-server's
// GET /api/liquity-v2/redeemer/:address, answered unchanged. The address is
// checked here first; the box answers 400 to a malformed one too. `?fixture=`
// answers from the made-up sample (lib/liquity-v2/redeemer-fixture.ts).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const address = normalizeRedeemer((await params).address);
  if (!address)
    return NextResponse.json({ error: "address must be 0x followed by 40 hex characters" }, { status: 400 });
  const sp = request.nextUrl.searchParams;
  if (redeemerFixture(sp.get("fixture"))) {
    const saved = await redeemerRowsFixture(address, {
      limit: Number(sp.get("limit") ?? 500) || 500,
      offset: Number(sp.get("offset") ?? 0) || 0,
      order: sp.get("order"),
    });
    return saved
      ? NextResponse.json({ ...saved, fixture: true })
      : NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const base = process.env.RAILS_API_URL;
  if (!base) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }
  try {
    const qs = liquityV2RedeemerQuery(sp);
    const res = await fetch(`${base}/api/liquity-v2/redeemer/${address}?${qs}`, {
      ...createAuthFetchOptions(undefined, readerIpFromRequest(request)),
      signal: request.signal,
    });
    if (!res.ok) {
      console.error(`Backend API error: ${res.status} ${res.statusText} (liquity-v2 redeemer)`);
      const body = await res.json().catch(() => ({ error: res.statusText }));
      return NextResponse.json(body, { status: res.status });
    }
    return NextResponse.json(await res.json(), { headers: proxyCacheControl(res, LISTING_CACHE_CONTROL) });
  } catch (error) {
    console.error("Error fetching liquity-v2 redeemer from backend:", error);
    return NextResponse.json({ error: publicErrorMessage(error, "Failed to fetch") }, { status: 500 });
  }
}
