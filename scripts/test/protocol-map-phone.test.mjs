// The shared protocol map's frame and drawer (lib/shared/protocol-map/types.ts):
// the scroll that centres the holder on a narrow screen (ui-jobs 883), the
// drawer times' in-place jump and tooltip on LinkedValue (ui-jobs 878), and
// which boxes a press may select.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { hotSets, MAP_HOLDER, mapAtFollow, mapAtTip, mapCentreScroll, mapSelectableNodes, usedNodes } = await import(
  "../../lib/shared/protocol-map/types.ts"
);

test("the frame centres the holder, held inside the scroll range", () => {
  // A 1040px map in a 343px frame: the holder in the middle of the map.
  assert.equal(mapCentreScroll({ scrollWidth: 1040, clientWidth: 343, boxLeft: 420, boxWidth: 200 }), 349);
  // A holder near either edge: the scroll stops at the range's ends.
  assert.equal(mapCentreScroll({ scrollWidth: 1040, clientWidth: 343, boxLeft: 10, boxWidth: 100 }), 0);
  assert.equal(mapCentreScroll({ scrollWidth: 1040, clientWidth: 343, boxLeft: 980, boxWidth: 60 }), 697);
  // A holder wider than the frame: its left edge at the frame's, so its title shows.
  assert.equal(mapCentreScroll({ scrollWidth: 1040, clientWidth: 303, boxLeft: 120, boxWidth: 800 }), 120);
  // ... held inside the range.
  assert.equal(mapCentreScroll({ scrollWidth: 1040, clientWidth: 303, boxLeft: 900, boxWidth: 400 }), 737);
  // The map fits: no scroll.
  assert.equal(mapCentreScroll({ scrollWidth: 1280, clientWidth: 1280, boxLeft: 500, boxWidth: 200 }), null);
  assert.equal(mapCentreScroll({ scrollWidth: 1000, clientWidth: 1200, boxLeft: 500, boxWidth: 200 }), null);
});

test("a drawer time's press jumps in place for the first read, and follows the href for a later row", () => {
  const landed = [];
  const onAt = (id) => landed.push(id);
  const follow = mapAtFollow({ id: "0xa" }, onAt);
  assert.equal(typeof follow, "function");
  // LinkedValue calls onFollow with the click; the landing runs once, on that event.
  follow({ button: 0 });
  assert.deepEqual(landed, ["0xa"]);
  // A later row opens its event page: no onFollow, so LinkedValue loads the href.
  assert.equal(mapAtFollow({ id: "0xb", later: true }, onAt), undefined);
  // A page with no in-place handler keeps the href too.
  assert.equal(mapAtFollow({ id: "0xa" }, undefined), undefined);
  assert.deepEqual(landed, ["0xa"]);
});

test("the drawer's times are LinkedValues wired to the jump, with no native title", () => {
  const src = readFileSync(new URL("../../components/shared/protocol-map/protocol-map.tsx", import.meta.url), "utf8");
  const at = src.slice(src.indexOf("const at = (x: MapWhenEnd)"), src.indexOf("return to ? ("));
  assert.match(at, /<LinkedValue\b/);
  assert.match(at, /href=\{x\.href\}/);
  assert.match(at, /onFollow=\{mapAtFollow\(x, links\.onAt\)\}/);
  assert.match(at, /tip=\{mapAtTip\(x, links\.rowLabel\?\.\(x\.id\)\)\}/);
  assert.doesNotMatch(at, /title=|sr-only/);
});

test("a drawer time's tooltip names the event and where it opens", () => {
  assert.equal(mapAtTip({}, "Bought on the curve"), "Bought on the curve on the timeline →");
  assert.equal(mapAtTip({ later: true }, "Bought on the curve"), "Bought on the curve on its event page →");
  assert.equal(mapAtTip({}, null), "This event on the timeline →");
});

test("a box selects only through a filled arrow: one used through a 'now' line or a count alone selects nothing", () => {
  const layout = {
    id: "t",
    columns: 3,
    nodes: [
      { id: MAP_HOLDER, band: "holder", col: 2, span: 1, row: 2, title: "You", blurb: "" },
      { id: "t:a", band: "source", col: 1, span: 1, row: 1, title: "A", blurb: "" },
      { id: "t:b", band: "mechanism", col: 2, span: 1, row: 3, title: "B", blurb: "" },
      { id: "t:c", band: "mechanism", col: 3, span: 1, row: 3, title: "C", blurb: "" },
      { id: "t:d", band: "source", col: 3, span: 1, row: 1, title: "D", blurb: "" },
    ],
    edges: [{ id: "a>h", protocol: "t", from: "t:a", to: MAP_HOLDER }],
  };
  const now = { label: "now", text: "", amounts: [] };
  const fill = {
    nodes: { "t:b": { lines: [now] }, "t:c": { lines: [now], rowCount: 2 } },
    edges: { "a>h": { amounts: [], rowCount: 1, timelineHref: "" } },
    rows: [{ id: "0x1", edgeIds: ["a>h"], at: 0 }],
    counted: { rows: 1, total: 1 },
  };
  assert.deepEqual([...usedNodes(layout, fill)].sort(), [MAP_HOLDER, "t:a", "t:b", "t:c"].sort());
  // B holds something now, with no arrow and no rows: used, not selectable.
  // C has rows counted at it and no filled arrow (a read of the newest rows
  // only): used, and not selectable either, since its selection would light
  // no row. Only a filled arrow's ends select, as hotSets lights rows.
  assert.deepEqual([...mapSelectableNodes(layout, fill)].sort(), [MAP_HOLDER, "t:a"].sort());
  for (const id of ["t:b", "t:c"]) assert.equal(hotSets(layout, fill, { type: "node", id }).rows.size, 0, id);
  assert.equal(hotSets(layout, fill, { type: "node", id: "t:a" }).rows.size, 1);
  // An arrow into C makes it selectable.
  const joined = {
    ...fill,
    edges: { ...fill.edges, "c>h": { amounts: [], rowCount: 1, timelineHref: "" } },
    rows: [...fill.rows, { id: "0x2", edgeIds: ["c>h"], at: 0 }],
  };
  const withC = { ...layout, edges: [...layout.edges, { id: "c>h", protocol: "t", from: "t:c", to: MAP_HOLDER }] };
  assert.ok(mapSelectableNodes(withC, joined).has("t:c"));
  // With the edges unknown, no box selects.
  assert.equal(mapSelectableNodes(layout, { ...fill, edgesUnknown: true }).size, 0);
});
