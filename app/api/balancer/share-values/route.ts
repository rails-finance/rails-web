import { NextRequest, NextResponse } from "next/server";
import { createAuthFetchOptions } from "@/lib/api/fetch-with-auth";
import { proxyCacheControl } from "@/lib/api/proxy-cache";
import { readerIpFromRequest } from "@/lib/api/reader-ip";

// A Balancer V3 pool's value per BPT at each of one wallet's events, on
// Ethereum: what the position page asks for once it is open. rails-server keeps
// each reading for good and sends an answer with a failed one as `no-store`,
// which is forwarded, so the next page load asks again.

export const runtime = "nodejs";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(request: NextRequest) {
  const base = process.env.RAILS_API_URL;
  if (!base) return NextResponse.json({ error: "Server configuration error" }, { status: 500 });
  const pool = request.nextUrl.searchParams.get("pool") ?? "";
  const wallet = request.nextUrl.searchParams.get("wallet") ?? "";
  if (!ADDRESS.test(pool) || !ADDRESS.test(wallet))
    return NextResponse.json({ error: "pool and wallet are required" }, { status: 400 });
  const qs = new URLSearchParams({ chainId: "1", pool: pool.toLowerCase(), wallet: wallet.toLowerCase() });
  try {
    const res = await fetch(
      `${base}/api/at-block/balancer/share-values?${qs}`,
      createAuthFetchOptions({ cache: "no-store", signal: request.signal }, readerIpFromRequest(request)),
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "unanswered" }));
      return NextResponse.json(body, { status: res.status, headers: { "Cache-Control": "no-store" } });
    }
    const kept = proxyCacheControl(res)["Cache-Control"] ?? "no-store";
    return NextResponse.json(await res.json(), { headers: { "Cache-Control": kept } });
  } catch (error) {
    console.error("balancer share values did not answer:", error);
    return NextResponse.json({ error: "unanswered" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
