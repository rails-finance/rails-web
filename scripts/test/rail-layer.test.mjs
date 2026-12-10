// The position map strip's layer (ui-jobs 987, lib/shared/rail-map/layer.ts):
// `?map` holds it open, and a sheet's timeline link to the same position page
// applies in place. The layer's code loads only through a dynamic import,
// read as source.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const L = await import("../../lib/shared/rail-map/layer.ts");
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("layer: ?map holds it open, with or without a value", () => {
  assert.equal(L.railLayerOpen("?map"), true);
  assert.equal(L.railLayerOpen("fixture=one-map&map"), true);
  assert.equal(L.railLayerOpen("?map=1"), true);
  assert.equal(L.railLayerOpen("?box=route%3Aborrow&by=0xab"), false);
  assert.equal(L.railLayerOpen(""), false);
  assert.equal(L.railLayerOpen("?mapx"), false);
});

test("layer: opening adds a bare map, closing drops it and keeps the rest", () => {
  assert.equal(L.railLayerSearch("", true), "?map");
  assert.equal(L.railLayerSearch("?fixture=one-map", true), "?fixture=one-map&map");
  assert.equal(L.railLayerSearch("?fixture=one-map&map", true), "?fixture=one-map&map");
  assert.equal(L.railLayerSearch("?fixture=one-map&map", false), "?fixture=one-map");
  assert.equal(L.railLayerSearch("?map", false), "");
});

test("layer: a timeline link to this page applies in place, its filter over the page's", () => {
  const trove = "/ethereum/liquity-v2/trove/WETH/583";
  const here = { pathname: trove, search: "?fixture=one-map&map" };
  assert.equal(
    L.railLayerInPlace("/ethereum/liquity-v2/trove/weth/583?box=route%3Aborrow%3Aweth&by=0xaf", here),
    `${trove}?fixture=one-map&box=route%3Aborrow%3Aweth&by=0xaf`,
  );
  // A filter already set is replaced, the layer's parameter dropped.
  const aave = "/ethereum/aave-v3/0x9A3c";
  assert.equal(
    L.railLayerInPlace("/ethereum/aave-v3/0x9a3c?box=b2&by=0x9a3c&fixture=sample", {
      pathname: aave,
      search: "?box=b1&by=0x9a3c&fixture=sample&map",
    }),
    `${aave}?box=b2&by=0x9a3c&fixture=sample`,
  );
});

test("layer: a link to another position, market or site navigates", () => {
  const here = { pathname: "/ethereum/liquity-v2/trove/WETH/583", search: "?map" };
  assert.equal(L.railLayerInPlace("/ethereum/liquity-v2/trove/WETH/584?box=x", here), null);
  assert.equal(L.railLayerInPlace("/ethereum/liquity-v2/earn/WETH?box=x", here), null);
  assert.equal(L.railLayerInPlace("https://etherscan.io/tx/0x1", here), null);
  assert.equal(L.railLayerInPlace("#top", here), null);
  assert.equal(L.railLayerInPlace("", here), null);
});

test("layer: the full map loads lazily; the strip and the position pages import none of it", () => {
  const lazy = [
    ["components/protocol/liquity/liquity-trove-map-strip.tsx", "liquity-trove-map-layer", "liquity-one-map"],
    ["components/protocol/aave-v3/aave-account-map-strip.tsx", "aave-account-map-layer", "aave-v3-one-map"],
  ];
  for (const [p, layer, map] of lazy) {
    const s = src(p);
    assert.match(s, new RegExp(`import\\("@/components/protocol/[a-z0-9-]+/${layer}"\\)`), p);
    assert.match(s, /dynamic\(loadLayer, \{ ssr: false/, p);
    assert.doesNotMatch(s, new RegExp(`^import [^;]*/${layer}"`, "m"), p);
    assert.doesNotMatch(s, new RegExp(`^import [^;]*/${map}"`, "m"), p);
  }
  for (const p of [
    "components/shared/rail-map/position-map-strip.tsx",
    "components/shared/rail-map/position-map-layer.tsx",
    "app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/trove-view.tsx",
    "app/(app)/ethereum/aave-v3/[wallet]/position-view.tsx",
  ]) {
    assert.doesNotMatch(
      src(p),
      /^import [^;]*\/(liquity-one-map|aave-v3-one-map|liquity-trove-map-layer|aave-account-map-layer)"/m,
      p,
    );
  }
});

test("strip: its heading pill collapses it under one key, outside the map's link, on a named ground", () => {
  const s = src("components/shared/rail-map/position-map-strip.tsx");
  assert.match(s, /const TITLE = "Position map";/);
  assert.match(s, /const COLLAPSE_KEY = "position-map";/);
  assert.match(s, /export const RAIL_STRIP_SURFACE: RailStripSurface = "(raised|page)";/);
  // The pill's toggle comes before the link opens, so it is no part of it;
  // the body it controls is inert while put away.
  const toggle = s.indexOf("data-flows-toggle");
  const link = s.indexOf("<a\n");
  assert.ok(toggle > 0 && link > toggle);
  assert.ok(s.indexOf("</a>") > link);
  assert.match(s, /aria-controls=\{bodyId\}/);
  assert.match(s, /inert=\{collapsed\}/);
});
