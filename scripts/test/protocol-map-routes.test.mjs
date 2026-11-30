// The protocol map's used routes (ui-jobs 882): which boxes the address used
// (`usedNodes`), the places the drawing shows by default and with
// `?routes=all` (`mapPlaces`, ui-jobs 927), and the param. Fixtures: the two Polaris answers of
// polaris-peth-map-fill.test.mjs, with each row's place added by hand.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { buildPethMapFill } = await import("../../lib/polaris/peth-map-fill.ts");
const { POLARIS_MAP_LAYOUT, PM } = await import("../../lib/polaris/peth-map-layout.ts");
const { MAP_HOLDER, MAP_ROUTES_PARAM, mapRoutesFromParam, mapRoutesHref, usedNodes } = await import(
  "../../lib/shared/protocol-map/types.ts"
);
const { mapPlaces, mapStarNothingUnused } = await import("../../lib/shared/protocol-map/star.ts");

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));

const T = (symbol, address) => ({ symbol, address });
const R = (summary) => () => ({ kind: "chain-derived", summary });
const CTX = {
  chain: "sepolia",
  peth: T("pETH", "0x07ea2ff889e6228cded329a09f66e370f12c705e"),
  fpeth: T("fpETH", "0x94220c1c340336527c719bcf06067ca7769ac185"),
  vpeth: T("vpETH", "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e"),
  svpeth: T("svpETH", "0x7b118bd63bbe9023a2a509cecd48bc283d150539"),
  weth: T("WETH", "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89"),
  others: {
    "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6": T("USDp", "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6"),
    "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99": T("GOLDp", "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99"),
    "0x5543ca71ed8c88daf217488b1808994e080d925b": T("POLAR", "0x5543ca71ed8c88daf217488b1808994e080d925b"),
  },
  marketSymbol: { usdp: "USDp", goldp: "GOLDp" },
  venueLabel: {
    venue_curve_tripool: "Curve pETH/fpETH/vpETH pool",
    venue_univ2_polar_peth: "Uniswap V2 pETH/POLAR pair",
  },
  timelineHref: (id) => `/sepolia/polaris/peth/x?map=${encodeURIComponent(id)}`,
  receipts: {
    held: R("held"),
    cdpTotal: R("cdpTotal"),
    cdp: R("cdp"),
    spTotal: R("spTotal"),
    sp: R("sp"),
    loanTotal: R("loanTotal"),
    loan: R("loan"),
    lpTotal: R("lpTotal"),
    lp: R("lp"),
  },
};

test("the used set: the holder, each box a filled arrow touches, each box with a now line or a count", () => {
  const f = buildPethMapFill(fx("map-38d7"), CTX);
  const used = usedNodes(POLARIS_MAP_LAYOUT, f);
  assert.deepEqual([...used].sort(), [MAP_HOLDER, PM.eth, PM.fee, PM.zap, PM.curve, PM.cdp, PM.loan].sort());
  // A box with a "now" line of its own is used, with no arrow to it.
  const lone = { ...f, edges: {}, rows: [], nodes: { [PM.morpho]: { lines: [{ label: "now", amounts: [] }] } } };
  assert.deepEqual([...usedNodes(POLARIS_MAP_LAYOUT, lone)].sort(), [MAP_HOLDER, PM.morpho].sort());
  // An "in" line or a note alone does not make a box used; a row count does.
  const noted = {
    ...lone,
    nodes: {
      [PM.morpho]: {
        lines: [
          { label: "in", amounts: [] },
          { label: "note", amounts: [], text: "x" },
        ],
      },
      [PM.splitter]: { lines: [], rowCount: 3 },
      [PM.sp]: { lines: [], rowCount: 0 },
    },
  };
  assert.deepEqual([...usedNodes(POLARIS_MAP_LAYOUT, noted)].sort(), [MAP_HOLDER, PM.splitter].sort());
});

test("the drawing's places, CDPs and a loan: the zap, the CDPs and the loan; with all routes, every place", () => {
  const f = buildPethMapFill(fx("map-38d7"), CTX);
  const ids = (all) => mapPlaces(POLARIS_MAP_LAYOUT, f, all).map((p) => p.id);
  // The curve, which the zaps traded through, sits under the zap.
  assert.deepEqual(ids(false), [PM.zap, PM.curve, PM.cdp, PM.loan]);
  // ETH and WETH, and the fee router, are never boxes: no edge counts at them.
  assert.deepEqual(ids(true), [
    PM.zap,
    PM.curve,
    PM.outside,
    PM.cdp,
    PM.sp,
    PM.loan,
    PM.splitter,
    PM.pools,
    PM.svpeth,
    PM.morpho,
  ]);
  assert.ok(
    mapPlaces(POLARIS_MAP_LAYOUT, f, true)
      .filter((p) => !ids(false).includes(p.id))
      .every((p) => !p.used),
  );
});

test("nothing unused: only where every place is used", () => {
  for (const name of ["map-38d7", "map-c513"])
    assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, buildPethMapFill(fx(name), CTX)), false);
  const f = buildPethMapFill(fx("map-38d7"), CTX);
  const one = f.edges[Object.keys(f.edges)[0]];
  const edges = Object.fromEntries(POLARIS_MAP_LAYOUT.edges.map((e) => [e.id, one]));
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, { ...f, edges }), true);
  // One direction of each pair is enough.
  const toward = Object.fromEntries(
    POLARIS_MAP_LAYOUT.edges.filter((e) => e.to === MAP_HOLDER).map((e) => [e.id, one]),
  );
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, { ...f, edges: toward }), true);
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, { ...f, edges: {}, edgesUnknown: true }), true);
});

test("arrows unknown: every box is used, and the drawing shows the places with a now line", () => {
  const d = fx("map-38d7");
  d.status = "incomplete";
  d.rows = null;
  d.place_counts = null;
  const f = buildPethMapFill(d, CTX);
  assert.equal(f.edgesUnknown, true);
  assert.equal(usedNodes(POLARIS_MAP_LAYOUT, f).size, POLARIS_MAP_LAYOUT.nodes.length);
  assert.deepEqual(
    mapPlaces(POLARIS_MAP_LAYOUT, f, true).map((p) => p.id),
    [PM.cdp, PM.loan],
  );
});

test("a partial read: a box for each place the newest rows reached, with its rows on them", () => {
  const d = fx("map-c513");
  d.total_rows = 40000;
  d.place_counts = d.place_counts.map((c) => ({ ...c, rows: c.rows * 1000 }));
  const f = buildPethMapFill(d, CTX);
  assert.ok(f.counted.rows < f.counted.total);
  const places = mapPlaces(POLARIS_MAP_LAYOUT, f, false);
  assert.deepEqual(
    places.map((p) => p.id),
    [PM.zap, PM.curve, PM.outside, PM.pools, PM.svpeth],
  );
  // The edges state counts and no amounts: a box gives none, and sits by its rows.
  for (const p of places) assert.equal(p.toHolder.length + p.fromHolder.length, 0, p.id);
  assert.equal(places.find((p) => p.id === PM.zap).rows, 4);
  // The curve has no count: place_counts counts the zaps through
  // it under the zap router, and its line says so.
  assert.deepEqual(
    f.nodes[PM.curve].lines.filter((l) => !l.via).map((l) => l.text),
    ["The zaps through it are counted in the zap router's transactions"],
  );
  assert.equal(f.nodes[PM.curve].rowCount, undefined);
  // With direct trades counted too, the line names what its count covers.
  const direct = fx("map-c513");
  direct.total_rows = 40000;
  direct.place_counts = [...direct.place_counts, { place: { kind: "curve", address: "0xc" }, rows: 3 }];
  const g = buildPethMapFill(direct, CTX);
  assert.deepEqual(
    g.nodes[PM.curve].lines.filter((l) => !l.via).map((l) => l.text),
    ["3 direct trades in all; the zaps through it are counted in the zap router's transactions"],
  );
  assert.equal(g.nodes[PM.curve].rowCount, 3);
});

test("?routes=: all draws the whole layout; anything else, or none, the used routes", () => {
  assert.equal(mapRoutesFromParam("all"), "all");
  assert.equal(mapRoutesFromParam(new URLSearchParams("?map=a->b&routes=all").get("routes")), "all");
  assert.equal(mapRoutesFromParam("used"), "used");
  assert.equal(mapRoutesFromParam("ALL"), "used");
  assert.equal(mapRoutesFromParam(""), "used");
  assert.equal(mapRoutesFromParam(null), "used");
  const base = "https://x.test/sepolia/polaris/peth/0xab?map=polaris%3Azap-%3Eholder#peth-timeline";
  const on = mapRoutesHref(base, "all");
  assert.equal(new URL(on).searchParams.get("routes"), "all");
  assert.equal(new URL(on).searchParams.get("map"), "polaris:zap->holder");
  assert.equal(new URL(on).hash, "#peth-timeline");
  const off = mapRoutesHref(on, "used");
  assert.equal(new URL(off).searchParams.has("routes"), false);
  assert.equal(new URL(off).searchParams.get("map"), "polaris:zap->holder");
  assert.equal(mapRoutesFromParam(new URL(on).searchParams.get(MAP_ROUTES_PARAM)), "all");
  assert.equal(mapRoutesFromParam(new URL(off).searchParams.get(MAP_ROUTES_PARAM)), "used");
});
