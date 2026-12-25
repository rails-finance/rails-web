import { NextRequest, NextResponse } from "next/server";
import { answerBlocks, readAtBlock, type AtBlockRead } from "@/lib/api/grouped-blocks";
import { proxyCacheControl } from "@/lib/api/proxy-cache";
import { BASE_CHAIN_ID, MAINNET_CHAIN_ID } from "@/lib/shared/chains";

// An Alchemist V3's collateralizationLowerBound at the end of one block, for
// the Lifetime flows chart's liquidation threshold line, one over it (lib/alchemix/flows-health.ts).
// Proxy to rails-server's `/api/at-block/alchemix/bound`, which answers from
// its at-block store and reads the chain once for a block it does not hold
// (server mig 412; rails-ops decisions/0056). The backend's Cache-Control is
// forwarded: a year at a finalized block, seconds above it.
//
// `?chain=1|8453&alchemist=<address>&block=<n>` answers
// `{ block, lowerBound, lowerBoundRaw }`, the bound as a fraction (1.0526 is 105.26 %).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RAILS_API_URL = process.env.RAILS_API_URL;
const ADDRESS = /^0x[0-9a-f]{40}$/;
const CHAINS: number[] = [MAINNET_CHAIN_ID, BASE_CHAIN_ID];

// A group's answer is out by 20 s (lib/api/grouped-blocks.ts).
export const maxDuration = 30;

/** The blocks of a group (`blocks=`, lib/api/grouped-blocks.ts) read together. */
const AT_ONCE = 3;

export async function GET(request: NextRequest) {
  return (await answerBlocks(request, AT_ONCE, atBlock, { whole: readOf })) ?? atBlock(request);
}

/** The Alchemist's read, null where the request names none. */
function readOf(q: URLSearchParams): AtBlockRead | null {
  const chain = Number(q.get("chain"));
  const alchemist = (q.get("alchemist") ?? "").toLowerCase();
  if (!CHAINS.includes(chain) || !ADDRESS.test(alchemist)) return null;
  return { path: "alchemix/bound", params: new URLSearchParams({ chain: String(chain), alchemist }) };
}

async function atBlock(request: NextRequest) {
  const read = readOf(request.nextUrl.searchParams);
  const block = Number(request.nextUrl.searchParams.get("block"));
  if (!read || !Number.isInteger(block) || block < 1)
    return NextResponse.json({ error: "chain, alchemist and block are required" }, { status: 400 });
  if (!RAILS_API_URL) {
    console.error("RAILS_API_URL environment variable is not set");
    return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  }
  try {
    const response = await readAtBlock(request, read, block);
    if (!response.ok) {
      console.error(`Backend API error: ${response.status} ${response.statusText}`);
      return NextResponse.json({ error: "Failed to read the lower bound at that block" }, { status: 502 });
    }
    return NextResponse.json(await response.json(), { headers: proxyCacheControl(response) });
  } catch (error) {
    console.error("Error fetching the Alchemist's lower bound at block from backend:", error);
    return NextResponse.json({ error: "Failed to read the lower bound at that block" }, { status: 502 });
  }
}
