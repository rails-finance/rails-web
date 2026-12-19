// An Aave V3 account's map strip read (ui-jobs 987), on the server and apart
// from the position page's own reads: the address's rail answer
// (`loadAaveRail`), or on a preview or in local dev `?fixture=<name>`'s
// (lib/aave-v3/rail-map-fixture.ts), as the one map's state. Never rejects:
// a failed read is no strip.

import { loadAaveRail } from "@/lib/aave-v3/rail-map-load";
import { aaveV3FixturePath, readAaveV3FixtureOr } from "@/lib/aave-v3/rail-map-fixture";
import {
  aaveOneState,
  aaveOneWithFixture,
  aaveV3PositionHref,
  type AaveOneMapPageState,
} from "@/lib/aave-v3/rail-map-page";
import {
  aaveOneMapView,
  aaveOneMarketState,
  aaveOneStubs,
  type AaveOneMapState,
  type AaveOneStub,
} from "@/lib/aave-v3/rail-one-map";
import { aaveCollateralKeys, aaveShapeFacts, type AaveMarketDebt } from "@/lib/aave-v3/rail-shape-facts";
import { railStripView } from "@/lib/shared/rail-map/strip";
import type { RailOneMapView } from "@/lib/shared/rail-map/one-map";
import type { RailShapeFacts } from "@/lib/shared/rail-map/shapes/types";

/** What an account's strip draws from: the still's view of the market's
 *  map, that market alone with the others as stubs (ui-jobs 1027), the
 *  reserves the address used (those held now light once the position
 *  reads), the deployment's names, and the fixture the full map's link
 *  carries. No sheets' models: the layer reads them on open. `facts`: the
 *  address's every market on the pooled lending shape (`aaveShapeFacts`),
 *  the first view's window cut from it. */
export interface AaveAccountStrip {
  still: RailOneMapView;
  facts: RailShapeFacts;
  used: { key: string; market: string; address: string; symbol: string }[];
  /** The reserves the address's supply backs borrowing with now
   *  (`aaveCollateralKeys`): the first view's lines put their supply events
   *  on Borrow's Collateral rail. */
  collateral: { market: string; address: string }[];
  deployment: { id: string; name: string };
  fixture: string | null;
}

/** The rail read the strip and its layer share: a fixture's on a preview
 *  or in local dev, else the address's answer kept 60 s in Next's data
 *  cache (`RAIL_STRIP_REVALIDATE`), so the layer opened within that reads
 *  the strip's copy. */
async function readStripRail(wallet: string, fixtureName: string | null) {
  const file = aaveV3FixturePath(fixtureName, process.env, process.cwd());
  const read = await readAaveV3FixtureOr(file, () => loadAaveRail(wallet, "strip"));
  return { read, fixture: file ? fixtureName : null };
}

/** What the strip's layer draws (app/api/aave-v3/map-layer): the one map's
 *  state cut to the market, its sheets' models included, and the other
 *  markets' stubs. */
export type AaveAccountLayer = Extract<AaveOneMapPageState, { kind: "ok" }> & { stubs: AaveOneStub[] };

/** The one market's state and its stubs, their links carrying a fixture. */
function oneMarket(
  wallet: string,
  one: AaveOneMapState,
  market: string,
  fixture: string | null,
): { one: AaveOneMapState; stubs: AaveOneStub[] } {
  const href = (m: string) => {
    const h = aaveV3PositionHref(wallet, m);
    return fixture ? `${h}${h.includes("?") ? "&" : "?"}fixture=${encodeURIComponent(fixture)}` : h;
  };
  return { one: aaveOneMarketState(one, market), stubs: aaveOneStubs(one, market, href) };
}

export async function loadAaveAccountLayer(
  wallet: string,
  fixtureName: string | null,
  market: string,
): Promise<AaveAccountLayer | null> {
  try {
    const { read, fixture } = await readStripRail(wallet, fixtureName);
    const state = aaveOneWithFixture(aaveOneState(wallet, read), fixture);
    return state.kind === "ok" ? { ...state, ...oneMarket(wallet, state.one, market, fixture) } : null;
  } catch (err) {
    console.error("aave v3 account map layer read failed:", err);
    return null;
  }
}

export async function loadAaveAccountStrip(
  wallet: string,
  fixtureName: string | null,
  market: string,
  /** Each market's debt now where the page read its position
   *  (`aaveMarketOwes`): with none, a market's supply rides Supply. */
  owes?: AaveMarketDebt,
): Promise<AaveAccountStrip | null> {
  try {
    const { read, fixture } = await readStripRail(wallet, fixtureName);
    const state = aaveOneState(wallet, read);
    if (state.kind !== "ok") return null;
    const { one } = state;
    const used = one.reserves
      .filter((r) => one.used[r.key])
      .map((r) => ({ key: r.key, market: r.market, address: r.address, symbol: r.symbol }));
    const backing = new Set(aaveCollateralKeys(one, state.model, owes));
    const collateral = one.reserves
      .filter((r) => backing.has(r.key))
      .map((r) => ({ market: r.market, address: r.address.toLowerCase() }));
    const cut = oneMarket(wallet, one, market, fixture);
    return {
      still: railStripView(aaveOneMapView(cut.one, { stubs: cut.stubs })),
      facts: aaveShapeFacts(one, state.model, { protocol: one.deployment.id, owes }),
      used,
      collateral,
      deployment: { id: one.deployment.id, name: one.deployment.name },
      fixture,
    };
  } catch (err) {
    console.error("aave v3 account map strip read failed:", err);
    return null;
  }
}
