import { NextRequest, NextResponse } from "next/server";
import { compoundV2PricesAt } from "@/lib/sources/chain/compound-v2-prices-at";

// Compound V2's own oracle price at past blocks, for the flows panel: each
// deposit, withdrawal, borrow, repayment, transfer and seizure valued at the
// price of the block it happened in (lib/sources/chain/compound-v2-prices-at.ts).
//
// POST { pairs: ["<block>:<marketKey>", …], once?: true } → { prices: { "<block>:<marketKey>": usd }, none: [pair, …] }.
// `none` is the pairs the oracle gave no price; one in neither was not read.
// At most MAX_PAIRS pairs; a wallet with more is answered at today's prices by
// the page. Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PAIRS = 400;

export async function POST(request: NextRequest) {
  let pairs: unknown;
  let once = false;
  try {
    const body = (await request.json()) as { pairs?: unknown; once?: unknown };
    pairs = body.pairs;
    once = body.once === true;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }
  if (!Array.isArray(pairs) || pairs.some((p) => typeof p !== "string"))
    return NextResponse.json({ error: "pairs must be an array of strings" }, { status: 400 });
  if (pairs.length > MAX_PAIRS) return NextResponse.json({ error: "too many pairs" }, { status: 413 });
  try {
    return NextResponse.json(await compoundV2PricesAt(pairs as string[], once));
  } catch (error) {
    console.error("Error reading Compound V2 prices at blocks:", error);
    return NextResponse.json({ prices: {}, none: [] });
  }
}
