import { NextRequest, NextResponse } from "next/server";
import { lidoLendBlockReached, loadLidoLendPriceAtBlock } from "@/lib/sources/chain/lido-lend-head";
import { lidoLendMarket } from "@/lib/lido-lend/deployment";
import { protocolForSession } from "@/lib/shared/protocols";

// The oracle price one Lido Lend event met: price() at the end of the block
// before the event's (lib/sources/chain/lido-lend-head.ts). One call; a past
// block's answer never changes, so it is cached hard. A block past the last
// head is refused, and while Lido Lend is unlaunched the production
// deployment answers 404. Node runtime.

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (protocolForSession("lido-lend")?.unlaunched && process.env.VERCEL_ENV === "production")
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sp = request.nextUrl.searchParams;
  const market = lidoLendMarket(sp.get("market"));
  const block = Number(sp.get("block"));
  if (!market) return NextResponse.json({ error: "market must be a Lido Lend market id" }, { status: 400 });
  if (!Number.isInteger(block) || block < market.deployBlock)
    return NextResponse.json({ error: "block must be a block of the market's life" }, { status: 400 });
  try {
    if (!(await lidoLendBlockReached(block)))
      return NextResponse.json({ error: "block is past the chain's head" }, { status: 400 });
    const data = await loadLidoLendPriceAtBlock(market, block);
    return NextResponse.json(data, {
      headers: { "Cache-Control": data.fixture ? "no-store" : "public, max-age=86400, s-maxage=604800" },
    });
  } catch (error) {
    console.error("Error reading the Lido Lend oracle at a block:", error);
    return NextResponse.json({ error: "Failed to read the oracle at that block" }, { status: 502 });
  }
}
