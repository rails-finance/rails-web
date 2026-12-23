import { NextResponse } from "next/server";
import { HEAD_READ_CACHE_CONTROL } from "@/lib/api/proxy-cache";
import { loadLiquityV2BranchCcr } from "@/lib/sources/chain/liquity-v2-branch-ccr";

// Liquity V2's three branches against their critical ratio at the head block
// (rails-ops TO-DO-ui-jobs 747): each branch's collateral, debt, price, CCR,
// SCR, MCR and shutdown flag as raw integers, with the block they were read at
// (lib/sources/chain/liquity-v2-branch-ccr.ts). Node runtime. Every
// reader's answer is the same, so one with every branch read is kept 30 s at the
// edge; one with a failed read is not kept.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const data = await loadLiquityV2BranchCcr();
  const whole = data.blockNumber > 0 && Object.values(data.branches).every((b) => b != null);
  return NextResponse.json(data, { headers: { "Cache-Control": whole ? HEAD_READ_CACHE_CONTROL : "no-store" } });
}
