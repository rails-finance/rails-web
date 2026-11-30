// The Polaris map's fixed three-column drawing (ui-jobs 927,
// lib/shared/protocol-map/star.ts): a box for each place the address
// transacted with directly, its amounts in the box, one plain line per pair
// run in the gutters, the phone's list and the address's face. Fixture:
// 0xc513…acc2's saved answer (scripts/fixtures/polaris-peth/map-c513.json).
// The geometry runs in a browser (dom-harness.mjs): skipped without a
// launchable Chromium, a failure with REQUIRE_BROWSER=1.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { bundle, launch, openPage, REPO } from "./dom-harness.mjs";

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
const { POLARIS_MAP_LAYOUT, PM, pmEdge, pethMapHolderName } = await import("../../lib/polaris/peth-map-layout.ts");
const { MAP_HOLDER, mapExact } = await import("../../lib/shared/protocol-map/types.ts");
const {
  mapEdgeBox,
  mapKeepSides,
  mapLineHot,
  mapSideKey,
  mapLineCrosses,
  mapLinesToHolder,
  mapPhoneOrder,
  mapPlaces,
  mapStarLines,
  mapStarNothingUnused,
  mapTxLink,
} = await import("../../lib/shared/protocol-map/star.ts");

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
  others: {},
  marketSymbol: { usdp: "USDp", goldp: "GOLDp" },
  venueLabel: {},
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

const fillOf = (name) => buildPethMapFill(fx(name), CTX);
const amounts = (xs) => Object.fromEntries(xs.map((a) => [a.asset, mapExact(a)]));

for (const name of ["map-c513", "map-c513.shape2-synthetic"])
  test(`c513's boxes (${name}): the places it dealt with, the curve under the zap, no ETH or fee-router box`, () => {
    const places = mapPlaces(POLARIS_MAP_LAYOUT, fillOf(name), false);
    assert.deepEqual(
      places.map((p) => p.id),
      [PM.zap, PM.curve, PM.outside, PM.pools, PM.svpeth],
    );
    for (const id of [PM.eth, PM.fee]) assert.ok(!places.some((p) => p.id === id), id);
    // The curve: used, through the zap, on the zap's side, with no line to
    // the address; its line to the zap has a head at each end (WETH into
    // the curve, pETH back to the zap router).
    const curve = places.find((p) => p.id === PM.curve);
    assert.equal(curve.used, true);
    assert.equal(curve.side, "right");
    assert.deepEqual(curve.through, {
      host: PM.zap,
      edges: [pmEdge(PM.zap, PM.curve)],
      toPlace: true,
      toHost: true,
    });
    assert.equal(mapLinesToHolder(curve), false);
    // Shape 2 carries the zap router's curve trades, its zap into vpETH's
    // (0x27f53feb) among them.
    assert.equal(curve.rows, name === "map-c513" ? 2 : 3);
    const zap = places.find((p) => p.id === PM.zap);
    // The WETH paid into the zap is "from this address" in the zap's box.
    assert.equal(amounts(zap.fromHolder).WETH, "70");
    assert.equal(amounts(zap.toHolder).pETH, "31.786698396948795008");
    assert.equal(zap.rows, 4);
    // Every ETH and WETH edge counts at the zap.
    assert.deepEqual(mapEdgeBox(POLARIS_MAP_LAYOUT.edges.find((e) => e.id === pmEdge(PM.eth, PM.zap))), {
      node: PM.zap,
      toHolder: false,
    });
    // The zap's trade through the curve and the curve's fee count at no box.
    for (const id of [pmEdge(PM.zap, PM.curve), pmEdge(PM.curve, PM.fee)])
      assert.equal(mapEdgeBox(POLARIS_MAP_LAYOUT.edges.find((e) => e.id === id)), null, id);
  });

const BOUGHT = "takes the zap router’s WETH into its reserve and mints pETH back";
const SOLD = "burns the zap router’s pETH and pays WETH out of its reserve";
const BOTH = `${BOUGHT}, or burns pETH and pays out of its reserve`;

for (const name of ["map-c513", "map-c513.shape2-synthetic"])
  test(`the curve's box (${name}): what it does both ways, and the fee to the fee router; the zap's box has none`, () => {
    const f = fillOf(name);
    const via = f.nodes[PM.curve].lines.filter((l) => l.via);
    assert.equal(via.length, 1);
    // c513's zaps bought through the curve and sold nothing.
    assert.equal(via[0].text, `${BOUGHT};`);
    assert.equal(via[0].after, "in fees went to the fee router");
    const fee = f.edges[pmEdge(PM.curve, PM.fee)];
    // The curve fees paid are unchanged: zaps with a pETH or fpETH side.
    assert.deepEqual(amounts(fee.amounts), { pETH: "0.363701755726164583" });
    if (name === "map-c513") {
      // No trades sent: the fee and its receipt are the curve → fee router edge's.
      assert.deepEqual(amounts(via[0].amounts), amounts(fee.amounts));
      assert.equal(via[0].receipt, fee.receipt);
    } else {
      // The fee on the zap router's curve trades in c513's zaps into or out
      // of pETH, fpETH, vpETH or svpETH, the vpETH zap's included, with its
      // receipt.
      assert.deepEqual(amounts(via[0].amounts), { pETH: "0.404597971038760642" });
      const r = via[0].amounts[0].receipt;
      assert.equal(
        r.summary,
        "Bonding curve → Fee router — the fees on the zap router’s curve trades in this address’s zaps into or out of pETH, fpETH, vpETH or svpETH, summed over 3 transactions.",
      );
      assert.equal(r.via, "GET /api/polaris/peth/<address> · BcTokensBought.feeAmount or BcTokensSold.feeAmount");
      assert.equal(r.rows, 3);
    }
    assert.match((via[0].receipt ?? via[0].amounts[0].receipt).summary, /^Bonding curve → Fee router — /);
    assert.equal(f.nodes[PM.zap]?.lines.some((l) => l.via) ?? false, false);
  });

const flows = (f) => f.nodes[PM.curve].lines.filter((l) => l.flow);

test("the curve's box: the zap router's trades each way where the answer carries them, each figure with its field's receipt", () => {
  const f = fillOf("map-c513.shape2-synthetic");
  const ls = flows(f);
  assert.deepEqual(
    ls.map((l) => [l.text, amounts(l.amounts)]),
    [
      ["from the zap router", { WETH: "66.767501831054258266" }],
      ["to the zap router", { pETH: "40.055199132837303791" }],
    ],
  );
  const [weth] = ls[0].amounts;
  const [peth] = ls[1].amounts;
  assert.equal(weth.receipt.via, "GET /api/polaris/peth/<address> · BcTokensBought · reserveIn");
  assert.equal(peth.receipt.via, "GET /api/polaris/peth/<address> · BcTokensBought · bcTokenOut");
  assert.equal(weth.receipt.rows, 3);
  assert.equal(
    weth.receipt.summary,
    "Bonding curve, from the zap router — the WETH paid into the curve’s reserve, on the zap router’s curve trades in this address’s zaps into or out of pETH, fpETH, vpETH or svpETH, summed over 3 transactions.",
  );
  // The zap's box still shows the 70 WETH this address paid in, and the ETH
  // figures stay as they were.
  const zap = mapPlaces(POLARIS_MAP_LAYOUT, f, false).find((p) => p.id === PM.zap);
  assert.equal(amounts(zap.fromHolder).WETH, "70");
  const d = fx("map-c513.shape2-synthetic");
  assert.deepEqual(
    [d.figures.eth_in.raw, d.figures.curve_fees_paid.raw],
    ["60000000000000000000", "363701755726164583"],
  );
  assert.equal(weth.receipt.formula, "Σ BcTokensBought.reserveIn over these transactions");
  // The via line comes after them.
  const lines = f.nodes[PM.curve].lines;
  assert.ok(lines.indexOf(ls[1]) < lines.findIndex((l) => l.via));
});

test("the curve's box: no figure each way where the answer carries no trades, or the page read only the newest rows", () => {
  // The older shape carries none.
  assert.deepEqual(flows(fillOf("map-c513")), []);
  // A shape-2 answer from a server before the fields.
  const d = fx("map-c513.shape2-synthetic");
  const bare = {
    ...d,
    rows: d.rows.map((r) => {
      const {
        zap_curve_reserve_in_raw,
        zap_curve_bc_token_out_raw,
        zap_curve_bc_token_in_raw,
        zap_curve_reserve_out_raw,
        zap_curve_fee_raw,
        ...rest
      } = r;
      return rest;
    }),
  };
  const f = buildPethMapFill(bare, CTX);
  assert.deepEqual(flows(f), []);
  assert.equal(f.nodes[PM.curve].lines.find((l) => l.via).text, `${BOUGHT};`);
  // The newest rows of a longer ledger, no moves: the box states no figure.
  assert.deepEqual(flows(buildPethMapFill({ ...d, total_rows: 400 }, CTX)), []);
});

test("the curve's box: zaps that sold through the curve add the burn and the payout, on the matching sides", () => {
  const d = fx("map-c513.shape2-synthetic");
  const E = (n) => `${n}000000000000000000`;
  const sale = d.rows.find((r) => r.tx_hash.startsWith("0x9184b990"));
  const rows = d.rows.map((r) =>
    r === sale ? { ...r, zap_curve_bc_token_in_raw: E(3), zap_curve_reserve_out_raw: E(2) } : r,
  );
  const f = buildPethMapFill({ ...d, rows }, CTX);
  assert.deepEqual(
    flows(f).map((l) => [l.text, amounts(l.amounts)]),
    [
      ["from the zap router", { WETH: "66.767501831054258266", pETH: "3" }],
      ["to the zap router", { pETH: "40.055199132837303791", WETH: "2" }],
    ],
  );
  const vias = flows(f).flatMap((l) => l.amounts.map((a) => a.receipt.via.split(" · ").slice(1).join(".")));
  assert.deepEqual(vias, [
    "BcTokensBought.reserveIn",
    "BcTokensSold.bcTokenIn",
    "BcTokensBought.bcTokenOut",
    "BcTokensSold.reserveOut",
  ]);
  assert.equal(f.nodes[PM.curve].lines.find((l) => l.via).text, `${BOTH};`);
});

/** The curve box's via sentence on c513's shape-2 answer, its rows' trades
 *  changed by `edit`. */
const curveSentence = (edit, more = {}) => {
  const d = fx("map-c513.shape2-synthetic");
  const f = buildPethMapFill({ ...d, rows: d.rows.map(edit), ...more }, CTX);
  return f.nodes[PM.curve].lines.find((l) => l.via).text;
};
const ETHER = (n) => `${n}000000000000000000`;
const isSale = (r) => r.tx_hash.startsWith("0x9184b990");

test("the curve's sentence says what the zaps did: buys only, sales only, or both", () => {
  // Buys only: c513 as it is.
  assert.equal(
    curveSentence((r) => r),
    `${BOUGHT};`,
  );
  // Sales only: no reserveIn on any row, a bcTokenIn on one.
  const salesOnly = (r) => ({
    ...r,
    zap_curve_reserve_in_raw: "0",
    zap_curve_bc_token_out_raw: "0",
    ...(isSale(r) ? { zap_curve_bc_token_in_raw: ETHER(3), zap_curve_reserve_out_raw: ETHER(2) } : {}),
  });
  assert.equal(curveSentence(salesOnly), `${SOLD};`);
  // Both: a sale beside the buys.
  assert.equal(
    curveSentence((r) => (isSale(r) ? { ...r, zap_curve_bc_token_in_raw: ETHER(3) } : r)),
    `${BOTH};`,
  );
});

test("the curve's sentence on a read of the newest rows only: buys assumed, a sale only from counted ETH back", () => {
  const strip = (r) => {
    const {
      zap_curve_reserve_in_raw,
      zap_curve_bc_token_out_raw,
      zap_curve_bc_token_in_raw,
      zap_curve_reserve_out_raw,
      zap_curve_fee_raw,
      ...rest
    } = r;
    return rest;
  };
  // A sales-only shape-2 page of a longer ledger: the trades read decide.
  const salesOnly = (r) => ({
    ...r,
    zap_curve_reserve_in_raw: "0",
    zap_curve_bc_token_out_raw: "0",
    ...(isSale(r) ? { zap_curve_bc_token_in_raw: ETHER(3) } : {}),
  });
  // The arrows state no amount on such a read, so the sentence names no fee.
  assert.equal(curveSentence(salesOnly, { total_rows: 400 }), BOTH);
  // No trades sent: c513's zaps paid it no ETH back, so buys only.
  assert.equal(curveSentence(strip), `${BOUGHT};`);
});

test("a direct trade with the curve: its box takes a line to the address", () => {
  const f = fillOf("map-c513");
  const one = f.edges[pmEdge(PM.zap, MAP_HOLDER)];
  const direct = { ...f, edges: { ...f.edges, [pmEdge(PM.curve, MAP_HOLDER)]: one } };
  const curve = mapPlaces(POLARIS_MAP_LAYOUT, direct, false).find((p) => p.id === PM.curve);
  assert.equal(curve.inward, true);
  assert.equal(mapLinesToHolder(curve), true);
  // Still under the zap, joined to it too.
  assert.equal(curve.through.host, PM.zap);
  // With no route through it, the curve is a dashed box only with all routes.
  const none = Object.fromEntries(
    Object.entries(f.edges).filter(([id]) => id !== pmEdge(PM.zap, PM.curve) && id !== pmEdge(PM.curve, PM.fee)),
  );
  const unused = { ...f, edges: none };
  assert.ok(!mapPlaces(POLARIS_MAP_LAYOUT, unused, false).some((p) => p.id === PM.curve));
  const dashed = mapPlaces(POLARIS_MAP_LAYOUT, unused, true).find((p) => p.id === PM.curve);
  assert.equal(dashed.used, false);
  assert.equal(dashed.through.edges.length, 0);
  assert.equal(mapLinesToHolder(dashed), false);
});

test("a two-way place sits on the side of its larger flow", () => {
  const [c513, d38] = ["map-c513", "map-38d7"].map((n) => mapPlaces(POLARIS_MAP_LAYOUT, fillOf(n), false));
  const side = (ps, id) => ps.find((p) => p.id === id).side;
  // c513 received 31.79 pETH + 6.77 fpETH (+ 45.17 vpETH, left out of the
  // sum) from the zap and sent it 70 WETH + 2.11 fpETH: 38.56 against 72.11,
  // so "Sent to" on the right. The curve sits under it there.
  assert.equal(side(c513, PM.zap), "right");
  assert.equal(side(c513, PM.curve), "right");
  const zap = c513.find((p) => p.id === PM.zap);
  assert.ok(zap.inward && zap.outward, "both arrowheads");
  // 38d7 received about 20.2 and sent 30 WETH: right.
  assert.equal(side(d38, PM.zap), "right");
  assert.equal(side(d38, PM.curve), "right");
  // One-way places: received from on the left, sent to on the right.
  assert.equal(side(c513, PM.outside), "left");
  assert.equal(side(c513, PM.pools), "right");
  assert.equal(side(c513, PM.svpeth), "right");
});

test("the side sum leaves vpETH and svpETH out: a pure split ties to its band", () => {
  // A synthetic split on c513's fill: 3 pETH to the splitter, 3 fpETH and
  // 3 vpETH back. Counted, 3 each way: a tie, so the splitter (a mechanism)
  // sits on the right. With vpETH counted it would read 6 against 3, left.
  const f = fillOf("map-c513");
  const one = f.edges[pmEdge(PM.zap, MAP_HOLDER)];
  const E3 = (asset) => ({ asset, raw: (BigInt(3) * BigInt(10) ** BigInt(18)).toString(), decimals: 18 });
  const split = {
    ...f,
    edges: {
      ...f.edges,
      [pmEdge(MAP_HOLDER, PM.splitter)]: { ...one, amounts: [E3("pETH")], rowCount: 1 },
      [pmEdge(PM.splitter, MAP_HOLDER)]: { ...one, amounts: [E3("fpETH"), E3("vpETH")], rowCount: 1 },
    },
  };
  const splitter = mapPlaces(POLARIS_MAP_LAYOUT, split, false).find((p) => p.id === PM.splitter);
  assert.equal(splitter.side, "right");
  assert.deepEqual(POLARIS_MAP_LAYOUT.sideUncounted, ["vpETH", "svpETH"]);
});

test("a box keeps the side it was first placed on; a place under its host follows it", () => {
  // As if an earlier, partial read had placed the zap on the left.
  const kept = new Map([[PM.zap, "left"]]);
  const places = mapPlaces(POLARIS_MAP_LAYOUT, fillOf("map-c513"), false);
  assert.equal(places.find((p) => p.id === PM.zap).side, "right", "the whole read alone says right");
  const held = mapKeepSides(places, kept);
  const side = (id) => held.find((p) => p.id === id).side;
  assert.equal(side(PM.zap), "left");
  assert.equal(side(PM.curve), "left", "the curve stays under the zap");
  assert.equal(side(PM.pools), "right");
  // Every place is now kept, and the drawing's order stands.
  assert.deepEqual([...kept.keys()].sort(), places.map((p) => p.id).sort());
  assert.deepEqual(
    held.map((p) => p.id),
    places.map((p) => p.id),
  );
  assert.deepEqual(
    mapKeepSides(places, kept).map((p) => p.side),
    held.map((p) => p.side),
    "the same again",
  );
});

test("kept sides hold while a partial read loads and settle once when it turns whole", () => {
  const f = fillOf("map-c513");
  const partial = { ...f, counted: { rows: 5, total: 900 } };
  const more = { ...f, counted: { rows: 400, total: 900 } };
  const whole = { ...f, counted: { rows: 900, total: 900 } };
  assert.equal(mapSideKey(POLARIS_MAP_LAYOUT, partial), mapSideKey(POLARIS_MAP_LAYOUT, more), "older rows load: kept");
  assert.notEqual(mapSideKey(POLARIS_MAP_LAYOUT, more), mapSideKey(POLARIS_MAP_LAYOUT, whole), "turns whole: afresh");
  // Under server totals the read is whole from the first page.
  assert.equal(mapSideKey(POLARIS_MAP_LAYOUT, { ...partial, totals: "ledger" }), mapSideKey(POLARIS_MAP_LAYOUT, whole));
  assert.notEqual(
    mapSideKey(POLARIS_MAP_LAYOUT, whole),
    mapSideKey(POLARIS_MAP_LAYOUT, { ...whole, subject: { ...whole.subject, address: "0x1" } }),
  );
  // The component's use: a side kept under the partial key is dropped with
  // the key, so the whole read's side stands (the zap: right).
  let key = mapSideKey(POLARIS_MAP_LAYOUT, partial);
  let kept = new Map([[PM.zap, "left"]]);
  const side = (fill) => {
    const k = mapSideKey(POLARIS_MAP_LAYOUT, fill);
    if (k !== key) [key, kept] = [k, new Map()];
    return mapKeepSides(mapPlaces(POLARIS_MAP_LAYOUT, fill, false), kept).find((p) => p.id === PM.zap).side;
  };
  assert.equal(side(more), "left");
  assert.equal(side(whole), "right");
});

test("a zap-only row lights the curve's line to the zap, never its line to the address", () => {
  const f = fillOf("map-c513");
  const one = f.edges[pmEdge(PM.zap, MAP_HOLDER)];
  // The curve traded direct as well, so it has both lines.
  const both = { ...f, edges: { ...f.edges, [pmEdge(PM.curve, MAP_HOLDER)]: one } };
  const curve = mapPlaces(POLARIS_MAP_LAYOUT, both, false).find((p) => p.id === PM.curve);
  assert.deepEqual(curve.holderEdges, [pmEdge(PM.curve, MAP_HOLDER)]);
  // A zap buy through the curve: ETH into the zap, the curve's fee, tokens back.
  const zapRow = new Set([
    pmEdge(PM.eth, PM.zap),
    pmEdge(PM.zap, PM.curve),
    pmEdge(PM.curve, PM.fee),
    pmEdge(PM.zap, MAP_HOLDER),
  ]);
  assert.equal(mapLineHot(curve, zapRow, false), false);
  assert.equal(mapLineHot(curve, zapRow, true), true);
  // A direct sale to the curve lights its line to the address only.
  const direct = new Set([pmEdge(PM.curve, MAP_HOLDER)]);
  assert.equal(mapLineHot(curve, direct, false), true);
  assert.equal(mapLineHot(curve, direct, true), false);
});

test("the phone's list: the places sent to first, then those received from", () => {
  const places = mapPlaces(POLARIS_MAP_LAYOUT, fillOf("map-c513"), false);
  assert.deepEqual(
    mapPhoneOrder(places).map((p) => p.id),
    [PM.zap, PM.curve, PM.pools, PM.svpeth, PM.outside],
  );
});

test("show unused routes: every place an edge can count at, the unused ones marked", () => {
  const f = fillOf("map-c513");
  const all = mapPlaces(POLARIS_MAP_LAYOUT, f, true);
  assert.ok(!all.some((p) => [PM.eth, PM.fee, MAP_HOLDER].includes(p.id)));
  assert.ok(all.find((p) => p.id === PM.cdp).used === false);
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, f), false);
  assert.equal(mapStarNothingUnused(POLARIS_MAP_LAYOUT, { ...f, edgesUnknown: true }), true);
});

test("lines run in the gutters: none crosses a box, however the boxes stack", () => {
  const holder = { x: 340, y: 120, w: 240, h: 200 };
  // Tall and short boxes, above, beside and below the address.
  const col = (x, hs) => {
    let y = 0;
    return hs.map((h) => {
      const r = { x, y, w: 260, h };
      y += h + 16;
      return r;
    });
  };
  const L = col(16, [220, 80, 140]);
  const Rt = col(644, [60, 60, 60, 300, 40]);
  const boxes = [
    ...L.map((r, i) => ({ id: `l${i}`, side: "left", r, atHolder: true, atBox: i === 0 })),
    ...Rt.map((r, i) => ({ id: `r${i}`, side: "right", r, atHolder: false, atBox: true })),
  ];
  const lines = mapStarLines(holder, boxes);
  assert.equal(lines.length, boxes.length);
  const rects = [holder, ...L, ...Rt];
  for (const ln of lines) for (const r of rects) assert.ok(!mapLineCrosses(ln, r), `${ln.id} crosses a box`);
  // Every line meets its box and the address at their facing edges.
  for (const ln of lines) {
    const b = boxes.find((x) => x.id === ln.id);
    const [x0] = ln.points[0];
    const [x1] = ln.points[ln.points.length - 1];
    assert.equal(x0, b.side === "left" ? b.r.x + b.r.w : b.r.x);
    assert.equal(x1, b.side === "left" ? holder.x : holder.x + holder.w);
  }
  // A line through a box is caught.
  assert.ok(
    mapLineCrosses(
      {
        points: [
          [0, 50],
          [700, 50],
        ],
      },
      Rt[0],
    ),
  );
});

// ── A small layout: one place, both ways ─────────────────────────────────────

const ONE = {
  id: "t",
  nodes: [
    { id: MAP_HOLDER, band: "holder", title: "This address", blurb: "" },
    { id: "t:a", band: "mechanism", title: "Pool A", blurb: "" },
  ],
  edges: [
    { id: "h>a", protocol: "t", from: MAP_HOLDER, to: "t:a", places: ["a"] },
    { id: "a>h", protocol: "t", from: "t:a", to: MAP_HOLDER, places: ["a"] },
    { id: "w>a", protocol: "t", from: "t:w", to: "t:a", places: ["a"], box: { node: "t:a", toHolder: false } },
  ],
};
const E18 = BigInt(10) ** BigInt(18);
const amt = (asset, units) => ({ asset, raw: (BigInt(units) * E18).toString(), decimals: 18 });
const edge = (amounts, rowCount, summary) => ({
  amounts,
  rowCount,
  timelineHref: "",
  receipt: { kind: "chain-derived", summary, via: `GET x · ${summary}`, rows: rowCount, source: { block: "9" } },
});
const fillWith = (edges, rows, counted = { rows: rows.length, total: rows.length }) => ({
  subject: { address: "0x", chain: "t", asOf: { block: null, time: null } },
  nodes: {},
  edges,
  rows,
  counted,
});

test("the side rule: a tie goes by the band; with no amounts, rows decide; a count-only edge does not lose for its empty amounts", () => {
  const side = (fill) => mapPlaces(ONE, fill, false)[0].side;
  // A tie in units: the band (a mechanism, on the right).
  const tie = fillWith({ "h>a": edge([amt("pETH", 5)], 1, "out"), "a>h": edge([amt("pETH", 5)], 1, "in") }, []);
  assert.equal(side(tie), "right");
  // Units decide where every edge states amounts.
  const more = fillWith({ "h>a": edge([amt("pETH", 2)], 3, "out"), "a>h": edge([amt("WETH", 6)], 1, "in") }, []);
  assert.equal(side(more), "left");
  // A partial read: no amounts, the rows each way decide.
  const partial = fillWith({ "h>a": edge([], 1, "out"), "a>h": edge([], 4, "in") }, [], { rows: 5, total: 900 });
  assert.equal(side(partial), "left");
  // One edge with amounts, one with a count only: rows decide, so the
  // count-only side (4 rows) wins over 50 units on 1 row.
  const mixed = fillWith({ "h>a": edge([amt("pETH", 50)], 1, "out"), "a>h": edge([], 4, "in") }, []);
  assert.equal(side(mixed), "left");
});

test("the side rule with uncounted assets: none counted, a whole read ties to the band and a partial read goes by rows", () => {
  const UNC = { ...ONE, sideUncounted: ["vpETH", "svpETH"] };
  const side = (fill) => mapPlaces(UNC, fill, false)[0].side;
  // 20 vpETH sent on 1 row, 19 svpETH back on 3: nothing counted.
  const edges = { "h>a": edge([amt("vpETH", 20)], 1, "out"), "a>h": edge([amt("svpETH", 19)], 3, "in") };
  assert.equal(side(fillWith(edges, [])), "right", "a whole read: a tie, the band");
  assert.equal(side(fillWith(edges, [], { rows: 4, total: 900 })), "left", "a partial read: 3 rows in against 1 out");
  // Under server totals the read is whole: the band.
  assert.equal(side({ ...fillWith(edges, [], { rows: 4, total: 900 }), totals: "ledger", groups: [] }), "right");
  // Counted amounts beside uncounted ones: the counted decide.
  const mixed = { "h>a": edge([amt("pETH", 2), amt("vpETH", 40)], 1, "out"), "a>h": edge([amt("fpETH", 3)], 1, "in") };
  assert.equal(side(fillWith(mixed, [])), "left");
});

test("an asset summed over two edges at one box carries one receipt naming both, its rows counted once", () => {
  const rows = [
    { id: "0x1", edgeIds: ["h>a", "w>a"] },
    { id: "0x2", edgeIds: ["w>a"] },
  ];
  const f = fillWith(
    { "h>a": edge([amt("WETH", 2)], 1, "A"), "w>a": edge([amt("WETH", 3), amt("pETH", 1)], 2, "B") },
    rows,
  );
  const [p] = mapPlaces(ONE, f, false);
  const weth = p.fromHolder.find((a) => a.asset === "WETH");
  assert.equal(weth.raw, (BigInt(5) * E18).toString());
  assert.equal(
    weth.receipt.summary,
    "Pool A, from this address — the WETH summed over this address → Pool A and t:w → Pool A, over 2 transactions.",
  );
  assert.equal(weth.receipt.rows, 2);
  assert.equal(weth.receipt.via, "GET x · A; GET x · B");
  assert.deepEqual(weth.receipt.source, { block: "9" });
  // An asset on one edge keeps that edge's receipt.
  assert.equal(p.fromHolder.find((a) => a.asset === "pETH").receipt.summary, "B");
  // Every figure in every c513 box carries a receipt.
  for (const pl of mapPlaces(POLARIS_MAP_LAYOUT, fillOf("map-c513"), false))
    for (const a of [...pl.toHolder, ...pl.fromHolder]) assert.ok(a.receipt?.summary, `${pl.id} ${a.asset}`);
});

test("a box's tx link: its words lead its accessible name; past the first read it says newest", () => {
  const place = { id: "t:a", rows: 4 };
  const whole = mapTxLink(place, "Zap router", fillWith({}, [], { rows: 11, total: 11 }));
  assert.deepEqual(whole, { text: "4 tx →", label: "4 tx: show the 4 transactions with Zap router in the timeline" });
  const one = mapTxLink({ id: "t:a", rows: 1 }, "Pools", fillWith({}, [], { rows: 11, total: 11 }));
  assert.equal(one.label, "1 tx: show 1 transaction with Pools in the timeline");
  const partial = mapTxLink({ id: "t:a", rows: 12 }, "Pools", fillWith({}, [], { rows: 500, total: 4000 }));
  assert.deepEqual(partial, {
    text: "12 newest tx →",
    label: "12 newest tx: show 12 of the newest 500 transactions with Pools in the timeline",
  });
  // Under server totals the count is the whole history's.
  const ledger = mapTxLink(place, "Pools", { ...fillWith({}, [], { rows: 500, total: 4000 }), totals: "ledger" });
  assert.equal(ledger.text, "4 tx →");
  assert.equal(mapTxLink({ id: "t:a", rows: 0 }, "Pools", fillWith({}, [])), null);
  for (const l of [whole, one, partial]) assert.ok(l.label.startsWith(l.text.replace(/ →$/, "")), l.label);
});

// ── The rendered map ────────────────────────────────────────────────────────

const R2 = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-map.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const ssr = R2.html;

test("rendered: the phone list's rows, the address first, in the drawing's order", () => {
  const order = [...ssr.matchAll(/data-map-phone-place="([^"]+)"/g)].map((m) => m[1]);
  // The list's copies of the face and the box links take phone hooks, so a
  // query for the drawing's finds the drawing's first.
  assert.equal((ssr.match(/data-map-face=""/g) ?? []).length, 1);
  assert.equal((ssr.match(/data-map-phone-face=""/g) ?? []).length, 1);
  for (const id of [PM.zap, PM.curve]) {
    assert.equal((ssr.match(new RegExp(`data-map-box-link="${id}"`, "g")) ?? []).length, 1, id);
    assert.equal((ssr.match(new RegExp(`data-map-phone-box-link="${id}"`, "g")) ?? []).length, 1, id);
  }
  assert.deepEqual(order, [MAP_HOLDER, PM.zap, PM.curve, PM.pools, PM.svpeth, PM.outside]);
  const curveRow = ssr.slice(ssr.indexOf(`data-map-phone-place="${PM.curve}"`));
  assert.match(curveRow.slice(0, curveRow.indexOf("</li>")), /data-map-phone-through="">through the zap router</);
  assert.match(ssr, />Show map<\/button>/);
  // The toggle's label says what a press shows, with no pressed state, and it
  // names only mounted elements.
  const toggle = ssr.match(/<button[^>]*data-map-phone-toggle=""[^>]*>/)[0];
  assert.doesNotMatch(toggle, /aria-pressed/);
  for (const id of toggle.match(/aria-controls="([^"]+)"/)[1].split(" "))
    assert.match(ssr, new RegExp(`id="${id}"`), id);
});

test("rendered: every 'now' figure carries its receipt, a CDP's collateral and the pools' shares among them", () => {
  const flow = (html, node, words) => {
    const box = html.slice(html.indexOf(`data-map-node="${node}"`));
    const at = box.indexOf(`data-map-flow="${words.replace(/'/g, "&#x27;")}"`);
    assert.ok(at > 0, `${node}: ${words}`);
    return box.slice(at, box.indexOf("</div>", at));
  };
  assert.match(flow(R2.cdp, PM.cdp, "collateral now"), /class="prov-locate-box"/);
  assert.match(flow(R2.cdp, PM.loan, "collateral now"), /class="prov-locate-box"/);
  assert.match(flow(ssr, PM.pools, "its share of the pools' pETH"), /class="prov-locate-box"/);
  assert.match(flow(ssr, PM.svpeth, "held now"), /class="prov-locate-box"/);
  assert.match(flow(ssr, PM.zap, "from this address"), /class="prov-locate-box"/);
});

test("rendered: the address's box is its face, named for a screen reader, with no address text", () => {
  const name = pethMapHolderName("0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2");
  assert.equal(name, "This address, 0xc513…acc2");
  const box = ssr.slice(ssr.indexOf(`data-map-node="${MAP_HOLDER}"`));
  assert.match(
    box,
    new RegExp(`^[^>]*>\\s*<span role="img" aria-label="${name}"[^>]*data-map-face=""><svg width="44"`),
  );
  const holderBox = box.slice(0, box.indexOf("data-map-column"));
  assert.doesNotMatch(holderBox.replace(/<[^>]+>/g, " "), /0xc513/);
  assert.match(holderBox, /holds now/);
  assert.match(holderBox, /All 11 transactions →/);
});

test("rendered: the drawing's boxes, the fee line in the curve's, and no amount on a line", () => {
  const nodes = [...ssr.matchAll(/data-map-node="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nodes, [PM.outside, MAP_HOLDER, PM.zap, PM.curve, PM.pools, PM.svpeth]);
  assert.doesNotMatch(ssr, /data-map-receipt/);
  const box = (id, next) => ssr.slice(ssr.indexOf(`data-map-node="${id}"`), ssr.indexOf(`data-map-node="${next}"`));
  const zap = box(PM.zap, PM.curve);
  assert.doesNotMatch(zap, /data-map-via/);
  assert.match(zap, /data-map-box-link="polaris:zap"[^>]*>4 tx →/);
  assert.match(zap, /from this address/);
  assert.match(zap, /to this address/);
  const curve = box(PM.curve, PM.pools);
  assert.match(curve, /data-map-through="polaris:zap"/);
  assert.match(curve, /data-map-through-words="">through the zap router</);
  const svpeth = ssr.slice(ssr.indexOf(`data-map-node="${PM.svpeth}"`));
  assert.match(svpeth.replace(/<[^>]+>/g, ""), /The vault supplies its vpETH to Morpho Blue\./);
  const pools = box(PM.pools, PM.svpeth);
  assert.match(pools, /Liquidity pools<\/button>/);
  assert.match(
    curve.replace(/<[^>]+>/g, ""),
    /takes the zap router’s WETH into its reserve and mints pETH back; 0\.36pETH in fees went to the fee router/,
  );
  // The older answer carries no trades each way.
  assert.doesNotMatch(curve, /zap router" /);
  assert.doesNotMatch(curve, /data-map-flow="from the zap router"/);
  // The fee carries its receipt.
  const via = curve.slice(curve.indexOf("data-map-via"));
  assert.match(via, /class="prov-locate-box"/);
  assert.match(curve, /data-map-box-link="polaris:curve"[^>]*>2 tx →/);
});

test("rendered: the curve's box states the zap router's trades each way, each figure with its receipt", () => {
  const html = R2.shape2;
  const curve = html.slice(html.indexOf(`data-map-node="${PM.curve}"`), html.indexOf(`data-map-node="${PM.pools}"`));
  for (const words of ["from the zap router", "to the zap router"]) {
    const at = curve.indexOf(`data-map-flow="${words}"`);
    assert.ok(at > 0, words);
    assert.match(curve.slice(at, curve.indexOf("</div>", at)), /class="prov-locate-box"/, words);
  }
  assert.ok(curve.indexOf('data-map-flow="from the zap router"') < curve.indexOf("data-map-via"));
  // The phone list says them too, capitalised.
  const phone = html.slice(html.indexOf(`data-map-phone-place="${PM.curve}"`));
  assert.match(phone, /data-map-flow="from the zap router"[^>]*><span class="text-rb-500">From the zap router</);
});

test("in a browser: no line crosses a box, amounts sit in boxes, the zap's line and the curve's each have a head at each end", async (t) => {
  const browser = await launch();
  if (!browser) return t.skip("no Chromium to launch");
  try {
    const js = await bundle("polaris-peth-map.dom.tsx");
    const html = `<!doctype html><html><head><style>body{margin:0;font:14px sans-serif}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>`;
    for (const [width, shape2] of [
      [760, false],
      [1100, false],
      [760, true],
      [1100, true],
    ]) {
      const { ctx, page } = await openPage(browser, { html, js });
      await page.setViewportSize({ width: width + 40, height: 1200 });
      await page.evaluate(([w, s]) => window.probe.render(w, s), [width, shape2]);
      await page.waitForSelector("[data-map-edge] polyline", { state: "attached" });
      await page.waitForTimeout(50);
      const got = await page.evaluate(() => {
        const frame = document.querySelector("[data-map-scroller] > div").getBoundingClientRect();
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left - frame.left, y: r.top - frame.top, w: r.width, h: r.height };
        };
        const drawing = document.querySelector("[data-map-scroller]");
        return {
          boxes: [...drawing.querySelectorAll("[data-map-node]")].map((el) => ({
            id: el.getAttribute("data-map-node"),
            r: rect(el),
          })),
          lines: [...document.querySelectorAll("[data-map-edge]")].map((g) => ({
            id: g.getAttribute("data-map-edge"),
            through: g.getAttribute("data-map-through"),
            heads: g.querySelectorAll("polygon").length,
            points: g
              .querySelector("polyline")
              .getAttribute("points")
              .split(" ")
              .map((p) => p.split(",").map(Number)),
          })),
          loose: [...drawing.querySelectorAll("[data-map-amount]")].filter((a) => !a.closest("[data-map-node]")).length,
          svgText: drawing.querySelectorAll("svg text, svg foreignObject").length,
          receipts: window.probe.registry.getEntries().map((e) => ({
            echo: e.echo === true,
            phone: e.el != null && e.el.closest("[data-map-phone-list]") != null,
            rewards: e.el != null && e.el.closest("[data-map-sentence]") != null,
          })),
        };
      });
      const toHolder = got.lines.filter((l) => !l.through);
      assert.deepEqual(
        toHolder.map((l) => l.id).sort(),
        [PM.zap, PM.outside, PM.pools, PM.svpeth].sort(),
        "one line per place to the address, none from the curve",
      );
      // The curve's line runs to the zap's box, a head at each end.
      const through = got.lines.filter((l) => l.through);
      assert.deepEqual(
        through.map((l) => [l.id, l.through, l.heads]),
        [[PM.curve, PM.zap, 2]],
      );
      const zapBox = got.boxes.find((b) => b.id === PM.zap).r;
      const curveBox = got.boxes.find((b) => b.id === PM.curve).r;
      const [[, y0], [, y1]] = through[0].points;
      assert.equal(Math.round(y0), Math.round(curveBox.y));
      assert.equal(Math.round(y1), Math.round(zapBox.y + zapBox.h));
      for (const ln of got.lines)
        for (const b of got.boxes)
          assert.ok(!mapLineCrosses(ln, b.r), `${width}px${shape2 ? ", shape 2" : ""}: ${ln.id} crosses ${b.id}`);
      assert.equal(got.loose, 0, "every amount sits in a box");
      assert.equal(got.svgText, 0, "no words on a line");
      assert.equal(got.lines.find((l) => l.id === PM.zap).heads, 2, "the zap's line: a head at each end");
      assert.equal(got.lines.find((l) => l.id === PM.pools).heads, 1);
      // The phone list repeats the drawing's figures as echoes: one receipt row each.
      assert.ok(
        got.receipts.some((r) => r.phone),
        "the list's figures register",
      );
      for (const r of got.receipts) assert.equal(r.echo, r.phone, JSON.stringify(r));
      // The svpETH rewards figure: once in the drawing, once as the list's echo.
      assert.deepEqual(
        got.receipts
          .filter((r) => r.rewards)
          .map((r) => [r.phone, r.echo])
          .sort(),
        [
          [false, false],
          [true, true],
        ],
      );
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

// ── svpETH rewards the fee router has not forwarded (ui-jobs 928) ────────────
// c513's fixture: 19.9997 svpETH, the router's claimable for the vault
// 328.94 pETH and a supply of 66,916.18 (read on Sepolia at block 12,244,837).

const REWARDS = "pETH rewards not forwarded since 16 Nov: about";
const OWED = "0.098313553633890726";
const text = (html) => html.replace(/<[^>]+>/g, "");

test("svpETH rewards: the fill's line in the svpETH box, its estimate and its receipt", async () => {
  const { svpethRewardsOwed, SVPETH_REWARDS_MIN_CLAIMABLE } = await import("../../lib/polaris/svpeth-rewards.ts");
  const f = fillOf("map-c513");
  const line = f.nodes[PM.svpeth].lines.find((l) => l.sentence);
  assert.equal(line.text, REWARDS);
  assert.equal(line.after, "owed to this address");
  assert.equal(amounts(line.amounts).pETH, OWED);
  assert.equal(line.receipt.summary, "held");
  // claimable × shares ÷ supply; no figure at 0, on a failed read or with no shares.
  const sv = fx("map-c513").rollup.wallet_svpeth;
  assert.equal(svpethRewardsOwed(sv.raw, sv.total_supply_raw, sv.router_claimable_raw), BigInt("98313553633890726"));
  assert.equal(svpethRewardsOwed(sv.raw, sv.total_supply_raw, "0"), null);
  // Under 1 pETH claimable, the pace of a working keeper: no line.
  assert.equal(SVPETH_REWARDS_MIN_CLAIMABLE, BigInt("1000000000000000000"));
  assert.equal(svpethRewardsOwed(sv.raw, sv.total_supply_raw, "500000000000000000"), null);
  assert.ok(svpethRewardsOwed(sv.raw, sv.total_supply_raw, "1000000000000000000") > BigInt(0), "1 pETH shows it");
  assert.equal(svpethRewardsOwed(sv.raw, null, sv.router_claimable_raw), null);
  assert.equal(svpethRewardsOwed(sv.raw, sv.total_supply_raw, null), null);
  assert.equal(svpethRewardsOwed(sv.raw, sv.total_supply_raw, undefined), null, "a server before the fields");
  assert.equal(svpethRewardsOwed("0", sv.total_supply_raw, sv.router_claimable_raw), null);
  // 38d7 holds no svpETH: no line.
  assert.ok(!fillOf("map-38d7").nodes[PM.svpeth]?.lines.some((l) => l.sentence));
});

test("rendered: the svpETH rewards line in the map's box, the phone list and the places section, each with its receipt", () => {
  const box = ssr.slice(ssr.indexOf(`data-map-node="${PM.svpeth}"`));
  const drawn = box.slice(box.indexOf("data-map-sentence"));
  assert.ok(box.includes("data-map-sentence"), "drawn in the box");
  assert.match(text(drawn), /^[^<]*pETH rewards not forwarded since 16 Nov: about 0\.10pETH owed to this address/);
  assert.match(drawn.slice(0, drawn.indexOf("owed to this address")), /class="prov-locate-box"/);
  // The phone list's copy (its receipt an echo: the browser test above).
  const phone = ssr.slice(ssr.indexOf(`data-map-phone-place="${PM.svpeth}"`));
  assert.ok(phone.slice(0, phone.indexOf("</li>")).includes("data-map-sentence"), "in the phone list");
  // The places section's svpETH row.
  const row = R2.places.slice(R2.places.indexOf('data-peth-place="svpeth"'));
  const line = row.slice(row.indexOf("data-peth-svpeth-rewards"));
  assert.ok(row.includes("data-peth-svpeth-rewards"), "in the places section");
  // The figure's tip carries the exact amount after the compact one.
  assert.match(
    text(line),
    /^[^<]*pETH rewards not forwarded since 16 Nov: about 0\.10(0\.098313553633890726 pETH)? pETH owed to this address/,
  );
  assert.match(line.slice(0, line.indexOf("owed to this address")), /class="prov-locate-box"/);
  // No line at 0, at 0.5 pETH claimable, on a failed read, or with no shares.
  for (const [k, r] of Object.entries(R2.rewards)) {
    assert.doesNotMatch(r.map, /data-map-sentence|not forwarded/, `map: ${k}`);
    assert.doesNotMatch(r.places, /data-peth-svpeth-rewards|not forwarded/, `places: ${k}`);
  }
});

test("the svpETH rewards receipt names the estimate, its reads at the head block, and why it is an estimate", () => {
  const r = R2.rewardsReceipt;
  assert.equal(r.kind, "chain-derived");
  assert.equal(r.formula, "getClaimableRewards(svpETH) × balanceOf(address) ÷ totalSupply()");
  assert.equal(
    r.summary,
    "pETH rewards owed, not forwarded. The fee router's claimable rewards for the svpETH vault, times this address's svpETH shares, over the vault's total supply, all at the head block. An estimate, because the vault's per-share reward accumulator moves only when its rewards are poked.",
  );
  assert.deepEqual(r.contract, { name: "Polaris Fee Router", address: "0x133e695512bf7b11ad5f7c2739971e99ea5b0965" });
  assert.deepEqual(r.source, { block: "12229142" });
  assert.match(r.via, /getClaimableRewards\(svpETH\), balanceOf\(address\) and totalSupply\(\) @ head$/);
});
