import { NextRequest, NextResponse } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { LISTING_CACHE_CONTROL } from "@/lib/api/proxy-cache";
import { publicErrorMessage } from "@/lib/api/public-error";
import {
  LidoLendReadError,
  lidoLendFixtures,
  parseLidoLendPositionsQuery,
  readLidoLendPositions,
} from "@/lib/sources/api/lido-lend";
import { LIDO_LEND_INCOMPLETE, LidoLendHistoryLoading } from "@/lib/lido-lend/loading";
import { lidoLendSummary, type LidoLendPositionSummary } from "@/lib/lido-lend/rows";

// The Lido Lend listing's JSON face: one page of rails-server's
// /api/lido-lend/positions, each row presented as the card's summary.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const page = await readLidoLendPositions(
      { ...parseLidoLendPositionsQuery(request.nextUrl.searchParams), leaveOutContracts: true },
      readerIpFromRequest(request),
      request.signal,
    );
    const data = page.rows.map((r) => lidoLendSummary([r])).filter((r): r is LidoLendPositionSummary => r != null);
    // Under LIDO_LEND_FIXTURES the page is the fixtures', and says so as the
    // at-block route does.
    const fixture = lidoLendFixtures();
    return NextResponse.json(
      { success: true, data, total: page.total, ...(fixture ? { fixture: true } : {}) },
      { headers: { "Cache-Control": fixture || page.everyRow ? "no-store" : LISTING_CACHE_CONTROL } },
    );
  } catch (error) {
    if (error instanceof LidoLendHistoryLoading)
      return NextResponse.json({ success: false, code: LIDO_LEND_INCOMPLETE }, { status: 503 });
    const status = error instanceof LidoLendReadError ? error.status : 500;
    const message = publicErrorMessage(error, "Failed to fetch positions");
    console.error("lido-lend positions proxy:", message);
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
