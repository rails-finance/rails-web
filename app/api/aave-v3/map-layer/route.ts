import { NextRequest, NextResponse } from "next/server";
import { loadAaveAccountLayer } from "@/lib/aave-v3/account-map-strip-load";
import { asV3Market } from "@/lib/aave-v3/asset-catalog";
import { positionMapsShown } from "@/lib/shared/position-maps";

// An Aave V3 account's map layer (ui-jobs 987): the one map's state cut to
// `market` with the other markets as stubs (ui-jobs 1027),
// the sheets' models with it, read when the position page's strip opens the
// layer, so the page's first payload carries only the strip's state. The
// rail read is the strip's, kept 60 s (lib/aave-v3/account-map-strip-load.ts);
// `fixture` names a fixture where fixtures are allowed.
// Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const FIXTURE = /^[a-z0-9-]{1,40}$/;

export async function GET(request: NextRequest) {
  if (!positionMapsShown("aave-v3"))
    return NextResponse.json({ error: "Not found", code: "not_found" }, { status: 404 });
  const params = request.nextUrl.searchParams;
  const wallet = params.get("wallet");
  const fixture = params.get("fixture");
  const market = params.get("market") ?? "core";
  if (!wallet || !ADDRESS.test(wallet) || (fixture != null && !FIXTURE.test(fixture))) {
    return NextResponse.json({ error: "wallet is required", code: "bad_request" }, { status: 400 });
  }
  if (asV3Market(market) !== market) {
    return NextResponse.json({ error: "market is not an Aave V3 market", code: "bad_request" }, { status: 400 });
  }
  const layer = await loadAaveAccountLayer(wallet.toLowerCase(), fixture, market);
  if (!layer) return NextResponse.json({ error: "The map did not load", code: "unread" }, { status: 502 });
  return NextResponse.json(layer, { headers: { "Cache-Control": "private, no-store" } });
}
