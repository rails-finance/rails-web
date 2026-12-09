// A Trove page's map strip read (ui-jobs 987), on the server and apart from
// the page's own reads: the owner's rail answer (`loadLiquityRail`), or on a
// preview or in local dev `?fixture=<name>`'s
// (lib/liquity-v2/rail-one-map-fixture.ts), as the strip draws it. Never
// rejects: a failed read is no strip.

import { loadLiquityRail } from "@/lib/liquity-v2/rail-map-load";
import { liquityOneFixturePath, readLiquityOneFixture } from "@/lib/liquity-v2/rail-one-map-fixture";
import { liquityMapState } from "@/lib/liquity-v2/rail-map-page";
import { liquityTroveMapHref, liquityTroveMarked, type LiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip";

export async function loadLiquityTroveStrip(
  owner: string | null,
  branch: string,
  troveId: string,
  fixtureName: string | null,
): Promise<LiquityTroveStrip | null> {
  try {
    const file = liquityOneFixturePath(fixtureName, process.env, process.cwd());
    const fixture = file ? await readLiquityOneFixture(file) : null;
    const address = (fixture ? fixture.address : owner)?.toLowerCase() ?? null;
    if (!address) return null;
    const answer = fixture ? fixture.answer : await loadLiquityRail(address, "strip");
    const state = liquityMapState(address, answer);
    if (state.kind !== "ok") return null;
    // The owner's wallet answer filtered to this Trove's rows: the stopgap
    // the head of lib/liquity-v2/trove-map-strip.ts names.
    const lit = liquityTroveMarked(answer, troveId, branch);
    if (!lit.branch) return null;
    return {
      model: state.model,
      unserved: fixture?.unserved ?? [],
      branch: lit.branch,
      marked: lit.marked,
      owner: address,
      href: liquityTroveMapHref(address, lit.branch, troveId, fixture ? fixtureName : null),
    };
  } catch (err) {
    console.error("liquity v2 trove map strip read failed:", err);
    return null;
  }
}
