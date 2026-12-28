import { NextRequest } from "next/server";
import { proxyRedemptionPace } from "@/lib/api/redemption-pace-proxy";
import { paceBranch } from "@/lib/liquity-v2/redemption-pace";
import { RATES_WAIT_MS } from "@/lib/liquity-v2/redemption-reach";

// Proxy to rails-server's `/api/liquity-v2/redemption-rates?branch=&from=&to=`:
// the highest interest rate redeemed on a branch per UTC day
// (lib/liquity-v2/redemption-reach.ts), forwarded as the pace is. A 404 passes
// through: the server has no such route yet.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyRedemptionPace(
    request,
    "/api/liquity-v2/redemption-rates",
    paceBranch(request.nextUrl.searchParams.get("branch")),
    "WETH, rETH, wstETH",
    RATES_WAIT_MS,
  );
}
