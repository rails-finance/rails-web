import { NextRequest, NextResponse } from "next/server";
import { lookUpEnsNames } from "@/lib/ens/resolve-ens";

/**
 * Batch reverse ENS resolution: `GET /api/ens/reverse?addresses=0xabc…,0xdef…`.
 * Returns `{ names: { <lower-addr>: <name|null> } }` — the primary `.eth` name
 * per address, or null where there is none; an address whose lookup did not
 * answer is absent, and that answer is not cached. Used by the owner pills (the fork
 * cards batch a page of owners into one call via the client `useEnsNames` hook).
 *
 * Capped so a crafted request can't fan out into unbounded RPC; the caller only
 * ever sends the addresses on one rendered page (well under the cap).
 */
export const runtime = "nodejs";

const MAX_ADDRESSES = 100;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("addresses");
  if (!raw) {
    return NextResponse.json({ error: "Missing addresses parameter" }, { status: 400 });
  }

  const addresses = raw
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, MAX_ADDRESSES);

  if (addresses.length === 0) {
    return NextResponse.json({ names: {} });
  }

  const found = await lookUpEnsNames(addresses);
  const whole = addresses.every((a) => !ADDRESS.test(a) || found.has(a.toLowerCase()));
  return NextResponse.json(
    { names: Object.fromEntries(found) },
    // Names change rarely; a short shared-cache TTL absorbs repeat pages while
    // the in-process cache absorbs the rest.
    { headers: { "Cache-Control": whole ? "public, max-age=300, s-maxage=300" : "no-store" } },
  );
}
