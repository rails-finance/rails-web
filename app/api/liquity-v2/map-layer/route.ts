import { NextRequest, NextResponse } from "next/server";
import { loadLiquityTroveLayer } from "@/lib/liquity-v2/trove-map-strip-load";
import { positionMapsShown } from "@/lib/shared/position-maps";

// A Trove's map layer (ui-jobs 987): the holder's rail model and the Trove's
// parts, read when the Trove page's strip opens the layer, so the page's
// first payload carries only the still. The rail read is the strip's, kept
// 60 s (lib/liquity-v2/trove-map-strip-load.ts); `fixture` names a fixture
// where fixtures are allowed.
// Node runtime.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const BRANCH = /^[a-z0-9-]{1,24}$/;
const TROVE = /^(?:[0-9]{1,80}|0x[0-9a-fA-F]{1,64})$/;
const FIXTURE = /^[a-z0-9-]{1,40}$/;

export async function GET(request: NextRequest) {
  if (!positionMapsShown("liquity-v2"))
    return NextResponse.json({ error: "Not found", code: "not_found" }, { status: 404 });
  const params = request.nextUrl.searchParams;
  const owner = params.get("owner");
  const branch = params.get("branch");
  const trove = params.get("trove");
  const fixture = params.get("fixture");
  if (
    !owner ||
    !ADDRESS.test(owner) ||
    !branch ||
    !BRANCH.test(branch) ||
    !trove ||
    !TROVE.test(trove) ||
    (fixture != null && !FIXTURE.test(fixture))
  ) {
    return NextResponse.json({ error: "owner, branch and trove are required", code: "bad_request" }, { status: 400 });
  }
  const layer = await loadLiquityTroveLayer(owner.toLowerCase(), branch, trove, fixture);
  if (!layer) return NextResponse.json({ error: "The map did not load", code: "unread" }, { status: 502 });
  return NextResponse.json(layer, { headers: { "Cache-Control": "private, no-store" } });
}
