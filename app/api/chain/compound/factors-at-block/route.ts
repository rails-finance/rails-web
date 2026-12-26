import { NextRequest, NextResponse } from "next/server";
import { answerBlocks, readAtBlock, type AtBlockRead } from "@/lib/api/grouped-blocks";
import { proxyCacheControl } from "@/lib/api/proxy-cache";
import { cometDeploymentOf, compoundDeploymentParam } from "@/lib/compound/deployments";

// Each listed asset's collateral factors in a Comet's settings at the end of
// one block (getAssetInfoByAddress), for the Lifetime flows chart's health
// view (lib/compound/flows-health.ts). Governance changes them at the proxy's
// upgrades, so the chart reads them at each day's last event. Proxy to
// rails-server's `/api/at-block/compound/factors`, which answers from its
// at-block store and reads the chain once for a block it does not hold
// (server mig 412; rails-ops decisions/0056). The backend's Cache-Control is
// forwarded: a year at a finalized block, seconds above it.
//
// `?deployment=ethereum|base|arbitrum&market=<key>&block=<n>&assets=a,b,…`
// Answers `{ block, factors: { [asset]: { borrow, liquidate } } }` as
// fractions; an asset the Comet did not list at that block is absent.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;
const ADDRESS = /^0x[0-9a-f]{40}$/;
const MAX_ASSETS = 24;

// A group's answer is out by 20 s (lib/api/grouped-blocks.ts).
export const maxDuration = 30;

/** The blocks of a group (`blocks=`, lib/api/grouped-blocks.ts) read together. */
const AT_ONCE = 3;

export async function GET(request: NextRequest) {
  return (await answerBlocks(request, AT_ONCE, atBlock, { whole: readOf })) ?? atBlock(request);
}

/** The Comet's read, null where the request names none. */
function readOf(q: URLSearchParams): AtBlockRead | null {
  const deployment = cometDeploymentOf(compoundDeploymentParam(q.get("deployment")));
  const market = deployment.markets.find((m) => m.key === (q.get("market") ?? "").toLowerCase());
  const assets = [
    ...new Set(
      (q.get("assets") ?? "")
        .toLowerCase()
        .split(",")
        .map((a) => a.trim())
        .filter((a) => ADDRESS.test(a)),
    ),
  ].slice(0, MAX_ASSETS);
  if (!market || assets.length === 0) return null;
  return {
    path: "compound/factors",
    params: new URLSearchParams({
      chain: String(deployment.chainId),
      comet: market.comet.toLowerCase(),
      assets: assets.join(","),
    }),
  };
}

async function atBlock(request: NextRequest) {
  const read = readOf(request.nextUrl.searchParams);
  const block = Number(request.nextUrl.searchParams.get("block"));
  if (!read || !Number.isInteger(block) || block < 1)
    return NextResponse.json({ error: "deployment, market, block and assets are required" }, { status: 400 });
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }
  try {
    const response = await readAtBlock(request, read, block);
    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return NextResponse.json({ error: "No factor was read at that block" }, { status: 502 });
    }
    return NextResponse.json(await response.json(), { headers: proxyCacheControl(response) });
  } catch (error) {
    console.error("Error fetching the Comet factors at block from backend:", error);
    return NextResponse.json({ error: "Failed to read the factors at that block" }, { status: 502 });
  }
}
