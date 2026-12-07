import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { publicErrorMessage } from "@/lib/api/public-error";
import { CowReadError, cowNoStore, readCowRail } from "@/lib/sources/api/cow";
import { cowProxyCacheControl } from "@/lib/cow/cache";

// The CoW wallet page's months for its Date control, with the chosen tokens
// (?token=), and a trade's place (?trade=): rails-server's
// /api/cow/rail/:address, read with the bearer token.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!ADDRESS.test(address)) return NextResponse.json({ success: false, error: "Invalid address" }, { status: 400 });
  const sp = request.nextUrl.searchParams;
  try {
    const rail = await readCowRail(
      address.toLowerCase(),
      {
        tokens: (sp.get("token") ?? "")
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        trade: sp.get("trade") ?? undefined,
      },
      readerIpFromRequest(request),
      request.signal,
    );
    // A failure is never cached: an answer the server sent no-store, or one with a part unread.
    return NextResponse.json(
      { success: true, ...rail },
      {
        headers: {
          "Cache-Control": cowProxyCacheControl(cowNoStore(rail), rail as unknown as Record<string, unknown>, 60),
        },
      },
    );
  } catch (error) {
    const status = error instanceof CowReadError ? error.status : 500;
    const message = publicErrorMessage(error, "Failed to fetch the CoW rail");
    console.error("cow rail proxy:", message);
    return NextResponse.json({ success: false, error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
