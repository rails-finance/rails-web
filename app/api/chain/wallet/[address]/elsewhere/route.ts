import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { readCowWallet } from "@/lib/sources/api/cow";
import { walletElsewhere } from "@/lib/wallet/elsewhere";
import { readWalletLiquidity } from "@/lib/wallet/liquidity/read-liquidity";
import { walletUnreadExplorers } from "@/lib/wallet/read-wallet";

// One wallet's liquidity positions and CoW trades as rows for the heading's
// panel (lib/wallet/elsewhere.ts), which no wallet table lists. The browser asks
// once the page has drawn, or as the panel opens. An answer with a read missing
// is not kept.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const start = Date.now();
  const { address: raw } = await params;
  if (!ADDRESS.test(raw)) return NextResponse.json({ error: "address must be a 0x address" }, { status: 400 });
  const address = raw.toLowerCase();
  const ip = readerIpFromRequest(request);
  const [liquidity, cow] = await Promise.all([readWalletLiquidity(address, ip, start), readCowWallet(address, ip)]);
  const body = walletElsewhere(address, liquidity, cow, walletUnreadExplorers(address));
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": body.unread.length ? "no-store" : "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
    },
  });
}
