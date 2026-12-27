import { NO_POLARIS_DEPLOYMENT, requestedPolarisDeployment } from "@/lib/polaris/reads";
import { NextResponse, type NextRequest } from "next/server";
import { loadPolarisMarketsFromChain } from "@/lib/sources/chain/polaris-position";
import { CHAIN_MARKET_CACHE_CONTROL } from "@/lib/api/proxy-cache";
import { publicErrorMessage } from "@/lib/api/public-error";

// Chain arm of the Polaris market board — both markets' own state at one head
// block (totals, the rate in force, mode, reserve ratio, the two MCRs, the
// stability pool's depth and P, the price legs). The markets page reads the
// same loader directly; this route is the JSON face of that read.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const deployment = requestedPolarisDeployment(request.nextUrl.searchParams);
  if (!deployment) return NextResponse.json(NO_POLARIS_DEPLOYMENT, { status: 400 });
  try {
    const data = await loadPolarisMarketsFromChain(deployment);
    return NextResponse.json(data, {
      headers: { "Cache-Control": data.chainStale ? "no-store" : CHAIN_MARKET_CACHE_CONTROL },
    });
  } catch (error) {
    console.error("Error loading Polaris markets from chain:", error);
    const message = publicErrorMessage(error, "Failed to load chain markets");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
