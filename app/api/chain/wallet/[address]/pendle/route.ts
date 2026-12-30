import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { readPendleHeld } from "@/lib/sources/api/pendle";

// How many Pendle positions one wallet holds open, for the heading's panel
// (components/shared/elsewhere-rows.tsx). Apart from ../elsewhere, so a slow answer
// holds back none of its rows. An answer that failed is not kept.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!ADDRESS.test(address)) return NextResponse.json({ error: "address must be a 0x address" }, { status: 400 });
  const held = await readPendleHeld(address, readerIpFromRequest(request));
  return NextResponse.json(held, {
    headers: {
      "Cache-Control": held.failed ? "no-store" : "public, max-age=0, s-maxage=60, stale-while-revalidate=60",
    },
  });
}
