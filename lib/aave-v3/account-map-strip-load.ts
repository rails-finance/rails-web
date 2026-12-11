// An Aave V3 account's map strip read (ui-jobs 987), on the server and apart
// from the position page's own reads: the address's rail answer
// (`loadAaveRail`), or on a preview or in local dev `?fixture=<name>`'s
// (lib/aave-v3/rail-map-fixture.ts), as the one map's state. Never rejects:
// a failed read is no strip.

import { loadAaveRail } from "@/lib/aave-v3/rail-map-load";
import { aaveV3FixturePath, readAaveV3Fixture } from "@/lib/aave-v3/rail-map-fixture";
import { aaveOneState, aaveOneWithFixture, type AaveOneMapPageState } from "@/lib/aave-v3/rail-map-page";
import { aaveOneMapView } from "@/lib/aave-v3/rail-one-map";
import { railStripCull, railStripGroupParts, railStripView } from "@/lib/shared/rail-map/strip";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";

/** What an account's strip draws from: the still's view of the market map,
 *  cut to what the crop can show with every part of a reserve the address
 *  used kept (the reserves held now light once the position reads), those
 *  reserves, the deployment's names, and the fixture the full map's link
 *  carries. No sheets' models: the layer reads them on open. */
export interface AaveAccountStrip {
  still: RailOneMapView;
  used: { key: string; market: string; address: string }[];
  deployment: { id: string; name: string };
  fixture: string | null;
}

/** The rail read the strip and its layer share: a fixture's on a preview
 *  or in local dev, else the address's answer kept 60 s in Next's data
 *  cache (`RAIL_STRIP_REVALIDATE`), so the layer opened within that reads
 *  the strip's copy. */
async function readStripRail(wallet: string, fixtureName: string | null) {
  const file = aaveV3FixturePath(fixtureName, process.env, process.cwd());
  const fixture = file ? await readAaveV3Fixture(file) : null;
  return { read: fixture ?? (await loadAaveRail(wallet, "strip")), fixture: fixture ? fixtureName : null };
}

/** What the strip's layer draws (app/api/aave-v3/map-layer): the one map's
 *  full state, its sheets' models included, as the map page reads it. */
export type AaveAccountLayer = Extract<AaveOneMapPageState, { kind: "ok" }>;

export async function loadAaveAccountLayer(
  wallet: string,
  fixtureName: string | null,
): Promise<AaveAccountLayer | null> {
  try {
    const { read, fixture } = await readStripRail(wallet, fixtureName);
    const state = aaveOneWithFixture(aaveOneState(wallet, read), fixture);
    return state.kind === "ok" ? state : null;
  } catch (err) {
    console.error("aave v3 account map layer read failed:", err);
    return null;
  }
}

export async function loadAaveAccountStrip(
  wallet: string,
  fixtureName: string | null,
): Promise<AaveAccountStrip | null> {
  try {
    const { read, fixture } = await readStripRail(wallet, fixtureName);
    const state = aaveOneState(wallet, read);
    if (state.kind !== "ok") return null;
    const { one } = state;
    const used = one.reserves
      .filter((r) => one.used[r.key])
      .map((r) => ({ key: r.key, market: r.market, address: r.address }));
    const view = railStripView(aaveOneMapView(one));
    // The bands the strip may count and brighten: the reserves used, and
    // each market's band of reserves never used (a market the address held
    // nothing in), and each market's station around them.
    const keys = [
      ...used.map((r) => r.key),
      ...view.bands.filter((b) => b.key.startsWith("other-")).map((b) => b.key),
      ...one.deployment.markets.map((m) => m.key),
    ];
    return {
      still: railStripCull(
        view,
        railStripGroupParts(
          view,
          used.map((r) => r.key),
        ),
        keys,
      ),
      used,
      deployment: { id: one.deployment.id, name: one.deployment.name },
      fixture,
    };
  } catch (err) {
    console.error("aave v3 account map strip read failed:", err);
    return null;
  }
}
