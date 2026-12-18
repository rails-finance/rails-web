// A Trove page's map strip read (ui-jobs 987), on the server and apart from
// the page's own reads: the holder's rail answer (`loadLiquityRail`, kept 60 s
// as the strip's), or on a preview or in local dev `?fixture=<name>`'s
// (lib/liquity-v2/rail-one-map-fixture.ts). The strip gets the still's view
// cut to its crop; the layer reads the model on open from the same answer.
// Never rejects: a failed read is no strip.

import { loadLiquityRail } from "@/lib/liquity-v2/rail-map-load";
import { loadTroveWalletOthers } from "@/lib/liquity-v2/trove-wallet-others";
import { liquityOneFixturePath, readLiquityOneFixture } from "@/lib/liquity-v2/rail-one-map-fixture";
import { liquityMapState } from "@/lib/liquity-v2/rail-map-page";
import { LIQUITY_V2_RAIL, LIQUITY_V2_RAIL_CONFIG } from "@/lib/liquity-v2/rail-map";
import { liquityOneMapState, liquityOneMapView } from "@/lib/liquity-v2/rail-one-map";
import { railStripCull, railStripView } from "@/lib/shared/rail-map/strip";
import {
  liquityTroveMapHref,
  liquityTroveMarked,
  type LiquityTroveLayer,
  type LiquityTroveOne,
  type LiquityTroveStrip,
} from "@/lib/liquity-v2/trove-map-strip";

/** The holder's rail model and the Trove's parts, from the fixture where
 *  one is named and allowed, else the holder's answer. */
async function readTrove(owner: string | null, branch: string, troveId: string, fixtureName: string | null) {
  const file = liquityOneFixturePath(fixtureName, process.env, process.cwd());
  const fixture = file ? await readLiquityOneFixture(file) : null;
  // A named fixture that cannot be read is no strip: never the live read.
  if (file && !fixture) return null;
  const address = (fixture ? fixture.address : owner)?.toLowerCase() ?? null;
  if (!address) return null;
  const answer = fixture ? fixture.answer : await loadLiquityRail(address, "strip");
  const state = liquityMapState(address, answer);
  if (state.kind !== "ok") return null;
  // The holder's wallet answer filtered to this Trove's rows: the stopgap
  // the head of lib/liquity-v2/trove-map-strip.ts names.
  const lit = liquityTroveMarked(answer, troveId, branch);
  if (!lit.branch) return null;
  return {
    address,
    model: state.model,
    unserved: fixture?.unserved ?? [],
    notCounted: answer?.notCounted ?? [],
    branch: lit.branch,
    marked: lit.marked,
    fixture: fixture ? fixtureName : null,
  };
}

export async function loadLiquityTroveStrip(
  owner: string | null,
  branch: string,
  troveId: string,
  fixtureName: string | null,
): Promise<LiquityTroveStrip | null> {
  try {
    const t = await readTrove(owner, branch, troveId, fixtureName);
    if (!t) return null;
    const cfg = LIQUITY_V2_RAIL_CONFIG;
    const view = liquityOneMapView(cfg, liquityOneMapState(cfg, t.model, t.unserved));
    return {
      still: railStripCull(railStripView(view), t.marked, [t.branch]),
      branch: t.branch,
      marked: t.marked,
      owner: t.address,
      troveId,
      fixture: t.fixture,
      href: liquityTroveMapHref(t.address, t.branch, troveId, t.fixture),
      label: LIQUITY_V2_RAIL.words.mapLabel,
      protocolName: cfg.protocol,
    };
  } catch (err) {
    console.error("liquity v2 trove map strip read failed:", err);
    return null;
  }
}

export async function loadLiquityTroveLayer(
  owner: string,
  branch: string,
  troveId: string,
  fixtureName: string | null,
): Promise<LiquityTroveLayer | null> {
  try {
    const t = await readTrove(owner, branch, troveId, fixtureName);
    return t
      ? { model: t.model, unserved: t.unserved, notCounted: t.notCounted, branch: t.branch, marked: t.marked }
      : null;
  } catch (err) {
    console.error("liquity v2 trove map layer read failed:", err);
    return null;
  }
}

/** What the Trove page's first view draws: the Trove's own
 *  map, its branch alone, from the holder's rail model with the Trove's
 *  parts lit, and the full map's link. */
export async function loadLiquityTroveOne(
  owner: string | null,
  branch: string,
  troveId: string,
  fixtureName: string | null,
): Promise<LiquityTroveOne | null> {
  try {
    const t = await readTrove(owner, branch, troveId, fixtureName);
    if (!t) return null;
    const others = await loadTroveWalletOthers(t.address, t.fixture != null);
    return {
      others,
      model: t.model,
      unserved: t.unserved,
      notCounted: t.notCounted,
      branch: t.branch,
      marked: t.marked,
      owner: t.address,
      href: liquityTroveMapHref(t.address, t.branch, troveId, t.fixture),
    };
  } catch (err) {
    console.error("liquity v2 trove one map read failed:", err);
    return null;
  }
}
