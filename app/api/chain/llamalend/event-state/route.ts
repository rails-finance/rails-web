import { NextRequest, NextResponse } from "next/server";
import { answerBlocks } from "@/lib/api/grouped-blocks";
import { readLlamalendEventState } from "@/lib/sources/chain/llamalend-event-state";
import { UnknownLlamalendMarketError } from "@/lib/sources/chain/llamalend-position";
import { normalizeAddressParam } from "@/lib/llamalend/asset-catalog";
import { publicErrorMessage } from "@/lib/api/public-error";
import { readerIpFromRequest } from "@/lib/api/reader-ip";

// One LlamaLend position's state at the block before an event and at the
// event's block (lib/sources/chain/llamalend-event-state.ts): collateral,
// converted, debt, ticks, band prices, health and the stored discount, from
// rails-server's at-block store; with `start=1` (a liquidation row) the
// position at the start of the block, from the same route, or from the chain
// (one block-header read and one eth_call) where the server read none. A mined block never changes, so the answer is cached
// hard at the edge. Node runtime.

export const runtime = "nodejs";

// A group's answer is out by 20 s (lib/api/grouped-blocks.ts).
export const maxDuration = 30;

/** The blocks of a group (`blocks=`, lib/api/grouped-blocks.ts) read together. */
const AT_ONCE = 6;

export async function GET(request: NextRequest) {
  return (await answerBlocks(request, AT_ONCE, atBlock)) ?? atBlock(request);
}

async function atBlock(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const controller = normalizeAddressParam(sp.get("controller") ?? "");
  const user = normalizeAddressParam(sp.get("user") ?? "");
  const blockParam = sp.get("block") ?? "";
  if (!controller || !user || !/^\d{1,10}$/.test(blockParam)) {
    return NextResponse.json({ error: "controller, user and block are required" }, { status: 400 });
  }
  try {
    const data = await readLlamalendEventState(
      controller,
      user,
      Number(blockParam),
      sp.get("start") === "1",
      readerIpFromRequest(request),
    );
    return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } });
  } catch (error) {
    if (error instanceof UnknownLlamalendMarketError) {
      return NextResponse.json({ error: publicErrorMessage(error) }, { status: 404 });
    }
    console.error("Error reading the LlamaLend event state:", error);
    return NextResponse.json({ error: "Failed to read the position at that block" }, { status: 502 });
  }
}
