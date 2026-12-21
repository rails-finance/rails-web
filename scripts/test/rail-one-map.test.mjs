// The shared one map's placing rules (ui-jobs 997, 998;
// lib/shared/rail-map/one-map.ts): where the map may sit at a zoom, the
// zoom's bounds on a phone and from md up, and the point a selection centres.

import test from "node:test";
import assert from "node:assert/strict";

// one-map.ts imports types alone, so it needs no resolve hook.
const O = await import("../../lib/shared/rail-map/one-map.ts");

test("range: a map wider than the surface keeps its edges within the margin; a smaller one centres", () => {
  const r = O.railOneRange({ w: 1200, h: 2000 }, { w: 400, h: 800 }, 1);
  assert.deepEqual(r, { minX: 400 - 1200 - 24, maxX: 24, minY: 800 - 2000 - 24, maxY: 24 });
  const small = O.railOneRange({ w: 1200, h: 2000 }, { w: 400, h: 800 }, 0.1);
  assert.deepEqual(small, { minX: 140, maxX: 140, minY: 300, maxY: 300 });
});

test("zoom bounds: from md up the whole map fits; on a phone it stays wider than the screen", () => {
  const map = { w: 1210, h: 2000 };
  const wide = O.railOneZoomBounds(map, { w: 1000, h: 600 }, true, 1.6, 2.4);
  assert.equal(wide.min, 0.3);
  assert.equal(wide.max, 2.4);
  const phone = O.railOneZoomBounds(map, { w: 390, h: 844 }, false, 1.6, 2.4);
  assert.equal(phone.min, (1.6 * 390) / 1210);
  assert.ok(map.w * phone.min > 390);
  // The largest zoom is at least twice the smallest.
  assert.equal(O.railOneZoomBounds(map, { w: 3025, h: 5000 }, false, 1.6, 2.4).max, 8);
});

test("a selection's point: a station, a route's pill, a count, a flow's middle, a party, the address's hub", () => {
  const view = {
    size: { w: 100, h: 100 },
    zones: [],
    bands: [{ key: "a", symbol: "A", used: true, box: { x: 10, y: 20, w: 40, h: 60 }, head: [10, 20] }],
    hub: { at: [5, 150], circles: [], stem: [0, 150], label: [5, 150] },
    stations: [{ id: "s", select: "station:s", group: null, at: [1, 2] }],
    tracks: [{ route: "r", select: "route:r", group: null, look: "own", points: [[3, 4]], pill: [5, 6] }],
    lanes: [
      {
        id: "l",
        select: "lane:l",
        group: null,
        look: "lane",
        points: [
          [0, 0],
          [7, 8],
          [9, 9],
        ],
      },
    ],
    parties: [{ id: "p", group: "a", role: "R", sub: "", counted: true, words: "", points: [], at: [11, 12] }],
    rates: [],
    counts: [{ select: "count:c", at: [13, 14], n: 1, tone: "own", group: null }],
    texts: [],
  };
  assert.deepEqual(O.railOnePointOf(view, "station:s"), [1, 2]);
  assert.deepEqual(O.railOnePointOf(view, "route:r"), [5, 6]);
  assert.deepEqual(O.railOnePointOf(view, "count:c"), [13, 14]);
  assert.deepEqual(O.railOnePointOf(view, "lane:l"), [7, 8]);
  assert.deepEqual(O.railOnePointOf(view, "party:p"), [11, 12]);
  assert.deepEqual(O.railOnePointOf(view, "holder"), [5, 150]);
  assert.equal(O.railOnePointOf(view, "nothing"), null);
  assert.deepEqual(O.railOneBandCentre(view.bands[0]), [30, 50]);
});

test("the address's ink: its Facehash colour, stepped to 3:1 on each canvas (ui-jobs 1000)", async () => {
  const F = await import("../../lib/shared/facehash-colour.ts");
  const a = "0xdc481bf016b6f2ecd64c950abc06329c34f6be84";
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const light = [250, 250, 250];
  const dark = [20, 22, 30];
  assert.equal(F.facehashInk(a, light), "#799C19");
  assert.equal(F.facehashInk(a, dark), "#AFDE30");
  assert.ok(F.contrastRatio(rgb(F.facehashInk(a, light)), light) >= 3);
  assert.ok(F.contrastRatio(rgb(F.facehashInk(a, dark)), dark) >= 3);
  // The face's own colour where it already reads.
  const { hue, sat, lum } = F.facehashHsl(a);
  assert.deepEqual([Math.round(hue), sat, lum], [76, 72.5, 53]);
});

test("a hover's unit: a split route rims its rails, strands and icons; a rail its own strand; a station itself", () => {
  const strands = [
    { side: "collateral", offset: -2 },
    { side: "debt", offset: 2 },
  ];
  const view = {
    size: { w: 200, h: 100 },
    zones: [],
    bands: [],
    hub: { at: [0, 50], circles: [], stem: [0, 50], label: [0, 50] },
    stations: [{ id: "troves", select: "station:troves", group: null, at: [190, 50] }],
    tracks: [
      {
        route: "b:joined",
        select: "route:b",
        group: null,
        look: "own",
        points: [
          [0, 50],
          [40, 50],
        ],
        strands,
        sided: true,
      },
      {
        route: "b",
        select: "route:b",
        group: null,
        look: "own",
        points: [
          [160, 50],
          [190, 50],
        ],
        strands,
        sided: true,
      },
      {
        route: "b:c",
        select: "route:b:collateral",
        of: "route:b",
        group: null,
        look: "own",
        points: [
          [40, 50],
          [60, 30],
          [140, 30],
          [160, 50],
        ],
        strands: [strands[0]],
      },
      {
        route: "b:d",
        select: "route:b:debt",
        of: "route:b",
        group: null,
        look: "own",
        points: [
          [40, 50],
          [60, 70],
          [140, 70],
          [160, 50],
        ],
        strands: [strands[1]],
      },
    ],
    lanes: [],
    parties: [],
    rates: [],
    counts: [],
    texts: [],
    icons: [
      { select: "icon:b:weth", line: "route:b:collateral", at: [80, 30], words: "WETH" },
      { select: "icon:b:bold", line: "route:b:debt", at: [80, 70], words: "BOLD" },
    ],
  };
  assert.deepEqual([...O.railOneUnit(view, "route:b")].sort(), [
    "icon:b:bold",
    "icon:b:weth",
    "route:b",
    "route:b#collateral",
    "route:b#debt",
    "route:b:collateral",
    "route:b:debt",
  ]);
  assert.deepEqual([...O.railOneUnit(view, "route:b:collateral")].sort(), [
    "icon:b:weth",
    "route:b#collateral",
    "route:b:collateral",
  ]);
  assert.deepEqual([...O.railOneUnit(view, "route:b:debt")].sort(), ["icon:b:bold", "route:b#debt", "route:b:debt"]);
  assert.deepEqual([...O.railOneUnit(view, "station:troves")], ["station:troves"]);
});
