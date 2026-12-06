import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { loadLidoLendHead } from "@/lib/sources/chain/lido-lend-head";
import { lidoLendMarket } from "@/lib/lido-lend/deployment";
import { publicErrorMessage } from "@/lib/api/public-error";

// Lido Lend at the head block (lib/sources/chain/lido-lend-head.ts): the
// market, and with `user` that account's position in it, the core's and the
// controller's view. Two calls a read, kept 15 seconds. Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const market = lidoLendMarket(sp.get("market"));
  const user = sp.get("user");
  if (!market) return NextResponse.json({ error: "market must be a Lido Lend market id" }, { status: 400 });
  if (user != null && !isAddress(user)) return NextResponse.json({ error: "user must be an address" }, { status: 400 });
  try {
    return NextResponse.json(await loadLidoLendHead(market, user));
  } catch (error) {
    console.error("Error reading Lido Lend at the head:", error);
    return NextResponse.json({ error: publicErrorMessage(error, "Failed to read the chain") }, { status: 502 });
  }
}
