import { NO_POLARIS_DEPLOYMENT, requestedPolarisDeployment } from "@/lib/polaris/reads";
import { NextRequest, NextResponse } from "next/server";
import { loadPolarisPositionFromChain } from "@/lib/sources/chain/polaris-position";
import { normalizeCdpId, normalizeMarket } from "@/lib/polaris/asset-catalog";
import { polarisChainAnswer } from "@/lib/sources/chain/polaris-answer";

// Chain arm of the Polaris position read — one CDP's live-head detail, keyed
// exactly as the protocol keys it: (market, cdpId). The overlay is the primary
// truth on the detail card; USD comes from the protocol's own price feed at
// head, never a price API. Node runtime, no edge caching.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const deployment = requestedPolarisDeployment(request.nextUrl.searchParams);
  if (!deployment) return NextResponse.json(NO_POLARIS_DEPLOYMENT, { status: 400 });
  const market = normalizeMarket(request.nextUrl.searchParams.get("market"));
  const id = normalizeCdpId(request.nextUrl.searchParams.get("id"));
  if (!market || !id) {
    return NextResponse.json({ error: "market (usdp|goldp) and id (a CDP number) are required" }, { status: 400 });
  }
  return polarisChainAnswer(() => loadPolarisPositionFromChain(deployment, market, id));
}
