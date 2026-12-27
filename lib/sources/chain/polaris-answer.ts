// How the four /api/chain/polaris routes answer. SERVER-ONLY.
//
// RULE: a read that failed answers 502 with its reason and no figure. A stub
// of zeros at 200 is a failed read stated as a value. The Sepolia endpoint
// serving another chain (chain-guard.ts) is a failed read too.

import { NextResponse } from "next/server";
import { publicErrorMessage } from "@/lib/api/public-error";

/** The reason where the endpoint answered and the contracts did not. */
export const POLARIS_CALLS_FAILED = "Polaris's contracts did not answer every call of this read";

export async function polarisChainAnswer<T>(read: () => Promise<T>, cache?: string): Promise<NextResponse> {
  try {
    return NextResponse.json(await read(), cache ? { headers: { "Cache-Control": cache } } : undefined);
  } catch (error) {
    const reason = publicErrorMessage(error, "The Sepolia read failed");
    console.error("Polaris chain read failed:", reason);
    return NextResponse.json({ error: reason }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
