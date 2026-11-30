// lib/polaris/peth-map-fill.ts — the Polaris map's fill for one address
// (ui-jobs 873): the route's rows summed by place into the layout's edges, and
// each box's "in" and "now". Fixtures: two production answers of
// GET /api/polaris/peth/:address read on 28 Nov 2026 (a CDP-and-loan address
// and a zaps-pools-svpETH one), with each row's `place` ADDED BY HAND, since
// the route does not send it before ui-jobs 872.
// Run: npm test
//
// The modules import their siblings by extensionless relative specifier, so
// this file registers a resolver that adds the `.ts`.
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

const { buildPethMapFill, pethMapFillRow, pethMapLedgerBlock, pethMapNewEdge, pethMapPlaces, pethMapRowEdges } =
  await import("../../lib/polaris/peth-map-fill.ts");
const { POLARIS_MAP_LAYOUT, POLARIS_POOL_NAME, PM, pmEdge } = await import("../../lib/polaris/peth-map-layout.ts");
const { pethRowId, pethRowShapes } = await import("../../lib/polaris/peth-ledger.ts");
const {
  hotSets,
  MAP_HOLDER,
  mapEdgesFromParam,
  mapEdgesWaiting,
  mapExact,
  mapSettleWaiting,
  mapUnusedWords,
  mergeFillRows,
  usedNodes,
} = await import("../../lib/shared/protocol-map/types.ts");

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));

const T = (symbol, address) => ({ symbol, address });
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
  // Stand-ins for lib/polaris/peth-provenance.ts: each names its helper.
  receipts: {
    held: (what, block) => ({ kind: "chain", summary: `held ${what}`, source: { block } }),
    cdpTotal: (stored, block) => ({ kind: "chain-derived", summary: "cdpTotal", source: { block } }),
    cdp: (market, id, block) => ({ kind: "chain", summary: `cdp ${market} ${id}`, source: { block } }),
    spTotal: (stored, block) => ({ kind: "chain-derived", summary: "spTotal", source: { block } }),
    sp: (market, id, block) => ({ kind: "chain", summary: `sp ${market} ${id}`, source: { block } }),
    loanTotal: () => ({ kind: "chain-derived", summary: "loanTotal" }),
    loan: (id) => ({ kind: "chain-derived", summary: `loan ${id}` }),
    lpTotal: (block) => ({ kind: "chain-derived", summary: "lpTotal", source: { block } }),
    lp: (venue, block) => ({ kind: "chain-derived", summary: `lp ${venue}`, source: { block } }),
  },
};

/** An edge's amounts as { symbol: raw }. */
const sums = (fill, from, to) => {
  const e = fill.edges[pmEdge(from, to)];
  return e ? Object.fromEntries(e.amounts.map((a) => [a.asset, a.raw])) : null;
};
const rowsOn = (fill, from, to) => fill.edges[pmEdge(from, to)]?.rowCount ?? 0;
const add = (...xs) => xs.reduce((s, x) => s + BigInt(x), BigInt(0)).toString();

test("every edge joins two nodes of the layout, and every id is namespaced", () => {
  const ids = new Set(POLARIS_MAP_LAYOUT.nodes.map((n) => n.id));
  for (const e of POLARIS_MAP_LAYOUT.edges) {
    assert.ok(ids.has(e.from) && ids.has(e.to), e.id);
    assert.equal(e.protocol, "polaris");
  }
  for (const id of ids) assert.ok(id === MAP_HOLDER || id.startsWith("polaris:"), id);
  assert.equal(new Set(POLARIS_MAP_LAYOUT.edges.map((e) => e.id)).size, POLARIS_MAP_LAYOUT.edges.length);
});

test("CDPs and a loan: the zaps, the curve fees, the CDP and loan arrows, and the boxes' now", () => {
  const d = fx("map-38d7");
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: "30000000000000000000" });
  assert.equal(sums(f, PM.eth, PM.zap).WETH, d.figures.eth_in.raw);
  assert.deepEqual(sums(f, PM.zap, MAP_HOLDER), { pETH: "11457336014283415572", fpETH: "8778050067873262182" });
  assert.equal(rowsOn(f, PM.zap, PM.curve), 2);
  assert.deepEqual(f.edges[pmEdge(PM.zap, PM.curve)].amounts, []);
  assert.deepEqual(sums(f, PM.curve, PM.fee), { pETH: d.figures.curve_fees_paid.raw });
  assert.deepEqual(sums(f, MAP_HOLDER, PM.cdp), { pETH: "11000000000000000000" });
  assert.equal(rowsOn(f, MAP_HOLDER, PM.cdp), 2);
  assert.deepEqual(sums(f, MAP_HOLDER, PM.loan), { fpETH: "5000000000000000000" });
  assert.equal(f.edges[pmEdge(MAP_HOLDER, PM.cdp)].timelineHref, CTX.timelineHref(pmEdge(MAP_HOLDER, PM.cdp)));
  // Nothing else is drawn: the rest of the layout stays dashed.
  assert.deepEqual(
    Object.keys(f.edges).sort(),
    [
      pmEdge(PM.eth, PM.zap),
      pmEdge(PM.zap, PM.curve),
      pmEdge(PM.curve, PM.fee),
      pmEdge(PM.zap, MAP_HOLDER),
      pmEdge(MAP_HOLDER, PM.cdp),
      pmEdge(MAP_HOLDER, PM.loan),
    ].sort(),
  );
  assert.ok(!usedNodes(POLARIS_MAP_LAYOUT, f).has(PM.svpeth));

  const cdp = f.nodes[PM.cdp].lines;
  assert.deepEqual(
    { label: cdp[0].label, amounts: cdp[0].amounts },
    {
      label: "in",
      amounts: [{ asset: "pETH", address: CTX.peth.address, raw: "11000000000000000000", decimals: 18 }],
    },
  );
  assert.equal(cdp[1].label, "now");
  assert.equal(cdp[1].amounts[0].raw, "10925000000000000000");
  assert.deepEqual(
    cdp.slice(2, 4).map((l) => l.text),
    ["GOLDp CDP #22", "USDp CDP #36"],
  );
  const loan = f.nodes[PM.loan].lines;
  assert.equal(loan.find((l) => l.label === "now").amounts[0].raw, "5000000000000000000");
  const holder = f.nodes[MAP_HOLDER].lines[0];
  assert.deepEqual(
    holder.amounts.map((a) => [a.asset, a.raw]),
    [
      ["pETH", "457336014283415572"],
      ["fpETH", "3778050067873262182"],
    ],
  );
  assert.deepEqual(f.counted, { rows: 5, total: 5 });
  assert.equal(f.subject.asOf.block, "12229142");
});

test("zaps, pools and svpETH: the ETH arrow carries ETH in and the vpETH zap's ETH, and no zap to another token draws", () => {
  const d = fx("map-c513");
  const f = buildPethMapFill(d, CTX);
  // ETH in counts only pETH and fpETH trades; the vpETH zap's 10 WETH is on
  // the arrow too (Miles, 29 Nov 2026), outside ETH in; the USDp, GOLDp and
  // POLAR zaps put no ETH on it.
  assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: add(d.figures.eth_in.raw, "10000000000000000000") });
  assert.equal(rowsOn(f, PM.eth, PM.zap), 3);
  assert.match(
    f.edges[pmEdge(PM.eth, PM.zap)].receipt.summary,
    /zaps into vpETH or svpETH, which ETH in does not count\.$/,
  );
  // The older shape still lists the zaps between WETH and USDp, GOLDp or
  // POLAR; with the other tokens' box gone (ui-jobs 881) they draw no arrow.
  const others = d.rows.filter((r) => r.zap && [r.zap.token_in, r.zap.token_out].some((t) => CTX.others[t]));
  assert.equal(others.length, 3);
  for (const r of others) assert.deepEqual(pethMapRowEdges(r, CTX), [], r.tx_hash);
  const ids = new Set(POLARIS_MAP_LAYOUT.edges.map((e) => e.id));
  for (const id of Object.keys(f.edges)) assert.ok(ids.has(id), id);
  for (const r of f.rows) for (const id of r.edgeIds) assert.ok(ids.has(id), id);
  assert.deepEqual(sums(f, PM.zap, MAP_HOLDER), {
    pETH: add("30022958098542002368", "1763740298406792640"),
    fpETH: add("6751486196227623066", "17815558569765583"),
    vpETH: add("45152302212963898885", "17824851655933580"),
  });
  assert.equal(rowsOn(f, PM.zap, MAP_HOLDER), 4);
  assert.deepEqual(sums(f, MAP_HOLDER, PM.zap), { fpETH: "2107623962359256268" });
  assert.deepEqual(sums(f, PM.curve, PM.fee), { pETH: d.figures.curve_fees_paid.raw });
  // The contract receipt has no place (872): it counts on "Other addresses".
  assert.deepEqual(sums(f, PM.outside, MAP_HOLDER), { pETH: "20753615371910740758" });
  // Pool shares minted to the address are not an arrow amount.
  assert.deepEqual(sums(f, MAP_HOLDER, PM.pools), {
    pETH: add("3792612591202789368", "5776573470452743126"),
    fpETH: "4643862233868366798",
    vpETH: "25152302212963898885",
  });
  assert.deepEqual(sums(f, MAP_HOLDER, PM.svpeth), { vpETH: "20000000000000000000" });

  const pools = f.nodes[PM.pools].lines;
  assert.equal(pools[1].label, "now");
  assert.equal(pools[1].amounts[0].raw, add("4743676835997797599", "39472805181981179296"));
  assert.equal(pools.filter((l) => l.label === "note").length, 2);
  const sv = f.nodes[PM.svpeth].lines;
  assert.equal(sv.find((l) => l.label === "now").amounts[0].raw, "19999713948939849029");
  assert.equal(sv.find((l) => l.text === "Converts to").amounts[0].raw, "20053398120281420363");
  assert.deepEqual(
    f.nodes[MAP_HOLDER].lines[0].amounts.map((a) => a.asset),
    ["pETH", "fpETH", "vpETH", "svpETH"],
  );
  assert.match(f.nodes[PM.fee].lines[0].text, /not read yet/);
});

test("the fill carries no gain, and the browser gets a few dozen figures", () => {
  for (const name of ["map-38d7", "map-c513"]) {
    const f = buildPethMapFill(fx(name), CTX);
    const json = JSON.stringify(f);
    assert.ok(!/gain|pnl|profit/i.test(json), name);
    const figures = Object.values(f.edges).reduce((s, e) => s + e.amounts.length, 0);
    assert.ok(figures < 40, `${name}: ${figures}`);
  }
});

test("past the first read, arrows count rows and carry no amount; boxes give the whole ledger's count", () => {
  const d = fx("map-c513");
  d.total_rows = 40000;
  d.place_counts = d.place_counts.map((c) => ({ ...c, rows: c.rows * 1000 }));
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(f.counted, { rows: 11, total: 40000 });
  for (const e of Object.values(f.edges)) assert.deepEqual(e.amounts, []);
  assert.equal(rowsOn(f, PM.zap, MAP_HOLDER), 4);
  assert.equal(f.nodes[PM.zap].rowCount, 7000);
  assert.equal(f.nodes[PM.pools].rowCount, 2000);
  assert.ok(f.nodes[PM.zap].lines.some((l) => l.text === "7,000 transactions in all"));
});

for (const status of ["incomplete", "too_heavy"]) {
  test(`a ledger ${status}: no arrows, no box marked unused, the boxes' now kept`, () => {
    const d = fx("map-38d7");
    d.status = status;
    d.rows = null;
    d.place_counts = null;
    const f = buildPethMapFill(d, CTX);
    assert.equal(f.edgesUnknown, true);
    assert.deepEqual(f.edges, {});
    assert.deepEqual(f.counted, { rows: 0, total: 0 });
    assert.equal(f.nodes[PM.cdp].lines[0].label, "now");
    assert.equal(usedNodes(POLARIS_MAP_LAYOUT, f).size, POLARIS_MAP_LAYOUT.nodes.length);
  });
}

test("the adapter splits a row's `places` among its lines", () => {
  const d = fx("map-c513");
  const zap = d.rows[0];
  const lp = d.rows[1];
  // A zap and a pool deposit in one transaction, as 872 may send it.
  const both = {
    ...zap,
    lines: [...zap.lines, ...lp.lines],
    place: zap.place,
    places: [...zap.places, ...lp.places],
  };
  const groups = pethMapPlaces(both);
  assert.deepEqual(
    groups.map((g) => [g.kind, g.lines.length]),
    [
      ["zap", 4],
      ["venue", 4],
    ],
  );
  const edges = pethMapRowEdges(both, CTX).sort();
  assert.ok(edges.includes(pmEdge(MAP_HOLDER, PM.pools)));
  assert.ok(edges.includes(pmEdge(PM.zap, MAP_HOLDER)));
});

test("a selection lights its edges, nodes and rows", () => {
  const d = fx("map-38d7");
  const f = buildPethMapFill(d, CTX);
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  const e = hotSets(POLARIS_MAP_LAYOUT, f, { type: "edge", id: cdpIn });
  assert.deepEqual([...e.edges], [cdpIn]);
  assert.equal(e.rows.size, 2);
  const zapRow = d.rows.find((r) => r.kind === "zap_in").tx_hash.toLowerCase();
  const r = hotSets(POLARIS_MAP_LAYOUT, f, { type: "row", id: zapRow });
  assert.ok(r.edges.has(pmEdge(PM.eth, PM.zap)) && r.edges.has(pmEdge(PM.curve, PM.fee)));
  assert.deepEqual([...r.rows], [zapRow]);
  const n = hotSets(POLARIS_MAP_LAYOUT, f, { type: "node", id: PM.zap });
  assert.equal(n.rows.size, 2);
  assert.ok(n.nodes.has(PM.eth) && n.nodes.has(MAP_HOLDER));
  assert.equal(mapExact({ asset: "pETH", raw: "10925000000000000000", decimals: 18 }), "10.925");
});

test("fpETH and vpETH transfers sum on the Other addresses box", () => {
  const d = fx("map-c513");
  const r = d.rows.find((x) => x.kind === "contract_receive");
  const line = r.lines[0];
  d.rows = [
    {
      ...r,
      tx_hash: "0x" + "1".repeat(64),
      kind: "wallet_receive",
      lines: [
        { ...line, token: "fpeth", amount_raw: "3" },
        { ...line, token: "vpeth", amount_raw: "4" },
      ],
    },
    {
      ...r,
      tx_hash: "0x" + "2".repeat(64),
      kind: "wallet_send",
      lines: [{ ...line, token: "vpeth", direction: "out", amount_raw: "5" }],
    },
  ];
  d.total_rows = 2;
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(sums(f, PM.outside, MAP_HOLDER), { fpETH: "3", vpETH: "4" });
  assert.deepEqual(sums(f, MAP_HOLDER, PM.outside), { vpETH: "5" });
});

test("places not served: no arrows, no untouched boxes, the boxes' now kept", () => {
  for (const name of ["map-38d7", "map-c513"]) {
    const d = fx(name);
    for (const r of d.rows) {
      delete r.place;
      delete r.places;
    }
    delete d.place_counts;
    const f = buildPethMapFill(d, CTX);
    assert.equal(f.edgesUnknown, true, name);
    assert.deepEqual(f.edges, {}, name);
    // No row's arrows go to the browser while the arrows are unknown.
    assert.deepEqual(f.rows, []);
    assert.ok(f.nodes[MAP_HOLDER].lines[0].label === "now");
    // Every box reads as known-unknown: none is marked untouched.
    assert.equal(usedNodes(POLARIS_MAP_LAYOUT, f).size, POLARIS_MAP_LAYOUT.nodes.length);
    // A contract receipt is not drawn as a transfer.
    assert.equal(f.edges[pmEdge(PM.outside, MAP_HOLDER)], undefined);
  }
});

test("a served row with place null is still a transfer", () => {
  const d = fx("map-c513");
  delete d.place_counts;
  const f = buildPethMapFill(d, CTX);
  assert.equal(f.edgesUnknown, undefined);
  assert.deepEqual(sums(f, PM.outside, MAP_HOLDER), { pETH: "20753615371910740758" });
});

test("a row with several places gives its ETH to the curve, else the splitter", () => {
  const d = fx("map-38d7");
  const cdpRow = d.rows.find((r) => r.kind === "cdp_deposit");
  const curve = { kind: "curve", address: "0x07ea2ff889e6228cded329a09f66e370f12c705e" };
  const venue = { kind: "venue", market: "venue_curve_tripool", address: "0x28b6f412904834dee78a4fa464f2089f5264770c" };
  const splitter = { kind: "splitter", address: "0x94220c1c340336527c719bcf06067ca7769ac185" };
  const row = (places, n) => ({
    ...cdpRow,
    tx_hash: "0x" + String(n).repeat(64),
    eth_in_raw: "7",
    curve_fee_raw: "2",
    place: places[0],
    places,
  });
  d.rows = [row([cdpRow.place, curve], 1), row([venue, curve], 2), row([venue, splitter], 3)];
  d.total_rows = 3;
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(sums(f, MAP_HOLDER, PM.curve), { WETH: "14" });
  assert.deepEqual(sums(f, MAP_HOLDER, PM.splitter), { WETH: "7" });
  // The fee sits on a curve row only.
  assert.deepEqual(sums(f, PM.curve, PM.fee), { pETH: "4" });
  assert.equal(sums(f, MAP_HOLDER, PM.cdp).WETH, undefined);
  assert.equal(sums(f, MAP_HOLDER, PM.pools).WETH, undefined);
});

test("native ETH into a zap carries the ETH icon by symbol", () => {
  const d = fx("map-38d7");
  for (const r of d.rows) if (r.zap) r.zap.token_in = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  const f = buildPethMapFill(d, CTX);
  const a = f.edges[pmEdge(PM.eth, PM.zap)].amounts;
  assert.deepEqual(a, [{ asset: "ETH", raw: "30000000000000000000", decimals: 18 }]);
});

test("every summed figure carries its receipt: the rows and the block", () => {
  const f = buildPethMapFill(fx("map-c513"), CTX);
  const e = f.edges[pmEdge(PM.zap, MAP_HOLDER)];
  assert.equal(e.receipt.rows, 4);
  assert.equal(e.receipt.pclass, "indexed");
  assert.deepEqual(e.receipt.source, { block: "12229120" });
  assert.equal(
    e.receipt.summary,
    "Zap router → This address — the amounts Zap router sent this address, summed over 4 transactions.",
  );
  assert.equal(e.receipt.formula, "Σ amount over these transactions");
  const pools = f.nodes[PM.pools].lines;
  assert.match(pools[0].receipt.summary, /^Liquidity pools, in — the amounts this address put into it, summed over 2 /);
  // A box's "now" takes the places section's receipt.
  assert.deepEqual(pools[1].receipt, { kind: "chain-derived", summary: "lpTotal", source: { block: "12229142" } });
  assert.deepEqual(
    f.nodes[MAP_HOLDER].lines[0].amounts.map((a) => a.receipt.summary),
    ["held peth", "held fpeth", "held vpeth", "held svpeth"],
  );
  assert.equal(f.nodes[PM.svpeth].lines.find((l) => l.text === "Converts to").receipt.summary, "held svpethVpeth");
  for (const n of Object.values(f.nodes))
    for (const l of n.lines) for (const a of l.amounts) assert.ok(a.receipt ?? l.receipt, JSON.stringify(l));
});

test("every arrow's via line names the logs its amounts come from, after the custody segment (ui-jobs 888)", () => {
  const T = "Transfer · value";
  const fee = "BcTokensBought.feeAmount or BcTokensSold.feeAmount";
  const origin = new Map([
    [pmEdge(PM.eth, PM.zap), "MultiSwap · amountIn"],
    [pmEdge(PM.zap, PM.eth), "MultiSwap · amountOut"],
    [pmEdge(MAP_HOLDER, PM.zap), "Transfer.value or MultiSwap.amountIn"],
    [pmEdge(PM.zap, MAP_HOLDER), "Transfer.value or MultiSwap.amountOut"],
    [pmEdge(PM.zap, PM.curve), fee],
    [pmEdge(PM.curve, PM.fee), fee],
    [pmEdge(MAP_HOLDER, PM.curve), "Transfer.value and BcTokensBought.reserveIn"],
    [pmEdge(PM.curve, MAP_HOLDER), "Transfer.value and BcTokensSold.reserveOut"],
    [pmEdge(MAP_HOLDER, PM.splitter), "Transfer.value and BuyFpToken.reserveAmount"],
    [pmEdge(PM.splitter, MAP_HOLDER), "Transfer.value and Redeem.reserveAmount"],
  ]);
  const via = (id) => `GET /api/polaris/peth/<address> · ${origin.get(id) ?? T}`;
  // Every edge of the layout, through the count receipt of rows merged later.
  const count = pethMapNewEdge(CTX, "1");
  for (const e of POLARIS_MAP_LAYOUT.edges) {
    const v = count(e.id, 1, { rows: 1, total: 1 }).receipt.via;
    assert.equal(v, via(e.id));
    // What the receipt shows: the via less its first " · " segment
    // (components/shared/provenance.tsx), the whole origin.
    assert.equal(v.split(" · ").slice(1).join(" · "), origin.get(e.id) ?? T);
  }
  // The amount receipts of two addresses' arrows and their boxes' "in" lines.
  for (const name of ["map-c513", "map-38d7"]) {
    const f = buildPethMapFill(fx(name), CTX);
    for (const [id, e] of Object.entries(f.edges)) assert.equal(e.receipt.via, via(id), id);
    for (const [id, n] of Object.entries(f.nodes)) {
      const l = n.lines.find((x) => x.label === "in");
      if (l) assert.equal(l.receipt.via, via(pmEdge(MAP_HOLDER, id)), id);
    }
  }
});

test("a box counts each row once; past the first read, several places count visits", () => {
  const d = fx("map-c513");
  const f = buildPethMapFill(d, CTX);
  assert.equal(f.nodes[PM.pools].rowCount, 2);
  // Seven zap rows, three of them zaps to other tokens that draw nothing.
  assert.equal(f.nodes[PM.zap].rowCount, 4);
  const two = fx("map-c513");
  const lp = two.rows.find((r) => r.kind === "lp_add");
  const other = two.rows.filter((r) => r.kind === "lp_add")[1];
  lp.places = [...lp.places, ...other.places];
  assert.equal(buildPethMapFill(two, CTX).nodes[PM.pools].rowCount, 2);
  two.total_rows = 900;
  const partial = buildPethMapFill(two, CTX);
  assert.ok(partial.nodes[PM.pools].lines.some((l) => l.text === "2 transactions in all, across 2 pools"));
  // place_counts is the server's: on the older shape it still counts them.
  assert.ok(partial.nodes[PM.zap].lines.some((l) => l.text === "7 transactions in all"));
});

test("the CDP, deposit and loan boxes take the places section's receipts", () => {
  const f = buildPethMapFill(fx("map-38d7"), CTX);
  const cdp = f.nodes[PM.cdp].lines;
  assert.deepEqual(cdp[1].receipt, { kind: "chain-derived", summary: "cdpTotal", source: { block: "11514797" } });
  assert.deepEqual(
    cdp.filter((l) => l.text?.includes("CDP #")).map((l) => l.receipt.summary),
    ["cdp goldp 22", "cdp usdp 36"],
  );
  const loan = f.nodes[PM.loan].lines;
  assert.equal(loan.find((l) => l.label === "now").receipt.summary, "loanTotal");
  assert.equal(loan.find((l) => l.text === "Floor Loan #28").receipt.summary, "loan 28");
  const d = fx("map-38d7");
  d.rollup.sp_peth = {
    raw: "3",
    source: "x",
    items: [
      { market: "usdp", token_id: "3", peth_raw: "1", deposit_raw: "0", as_of_block: "10", as_of_tx: "0xa" },
      { market: "goldp", token_id: "4", peth_raw: "2", deposit_raw: "0", as_of_block: "12", as_of_tx: "0xb" },
    ],
  };
  const sp = buildPethMapFill(d, CTX).nodes[PM.sp].lines;
  // The total stands at the latest deposit's block.
  assert.deepEqual(sp[0].receipt, { kind: "chain-derived", summary: "spTotal", source: { block: "12" } });
  assert.deepEqual(
    sp.slice(1).map((l) => l.receipt.summary),
    ["sp usdp 3", "sp goldp 4"],
  );
});

test("past the first read, a dashed arrow reads as unused in the newest rows", () => {
  const d = fx("map-c513");
  assert.equal(mapUnusedWords(buildPethMapFill(d, CTX)), "Not used by this address");
  d.total_rows = 600;
  const f = buildPethMapFill(d, CTX);
  assert.equal(mapUnusedWords(f), "Not used in the newest 11 transactions");
  // Only the rows read fill an arrow.
  for (const id of Object.keys(f.edges))
    assert.ok(
      f.rows.some((r) => r.edgeIds.includes(id)),
      id,
    );
});

test("older rows merged in recount the rows and each arrow's count", () => {
  const d = fx("map-38d7");
  d.total_rows = 7;
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(f.counted, { rows: 5, total: 7 });
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  assert.equal(f.edges[cdpIn].rowCount, 2);
  const m = mergeFillRows(
    f,
    [
      { id: "0x" + "a".repeat(64), edgeIds: [cdpIn] },
      { id: "0x" + "b".repeat(64), edgeIds: [] },
      { id: f.rows[0].id, edgeIds: [cdpIn] },
    ],
    pethMapNewEdge(CTX, "12229120"),
  );
  assert.deepEqual(m.counted, { rows: 7, total: 7 });
  assert.equal(m.edges[cdpIn].rowCount, 3);
  assert.equal(m.edges[pmEdge(PM.eth, PM.zap)].rowCount, 2);
  assert.equal(m.rows.length, 7);
});

test("a count-only arrow's receipt states its count among the rows loaded, with no amounts", () => {
  const d = fx("map-38d7");
  d.total_rows = 7;
  const f = buildPethMapFill(d, CTX);
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  // A read of the newest rows only: the arrow is a count, and so is its receipt.
  assert.deepEqual(f.edges[cdpIn].amounts, []);
  assert.equal(f.edges[cdpIn].receipt.summary, "This address → CDPs — 2 of the newest 5 transactions went this way.");
  assert.equal(f.edges[cdpIn].receipt.rows, 2);
  assert.doesNotMatch(f.edges[cdpIn].receipt.formula, /Σ/);
  const spIn = pmEdge(MAP_HOLDER, PM.sp);
  const m = mergeFillRows(
    f,
    [
      { id: "0x" + "a".repeat(64), edgeIds: [cdpIn] },
      { id: "0x" + "b".repeat(64), edgeIds: [spIn] },
    ],
    pethMapNewEdge(CTX, "12229120"),
  );
  // An arrow the fill had takes the recounted rows.
  assert.equal(m.edges[cdpIn].rowCount, 3);
  assert.equal(m.edges[cdpIn].receipt.rows, 3);
  assert.equal(m.edges[cdpIn].receipt.summary, "This address → CDPs — 3 of the 7 transactions went this way.");
  // An arrow only the older rows use.
  assert.equal(m.edges[spIn].receipt.rows, 1);
  assert.doesNotMatch(m.edges[spIn].receipt.summary, /summed/);
  assert.deepEqual(m.edges[spIn].receipt.source, { block: "12229120" });
  // Every arrow's receipt counts the rows it states.
  for (const e of Object.values(m.edges)) assert.equal(e.receipt.rows, e.rowCount);
});

test("a count receipt reads at one transaction, and where the arrow carries every row", () => {
  const c = pethMapNewEdge(CTX, "1");
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  assert.equal(
    c(cdpIn, 1, { rows: 5, total: 7 }).receipt.summary,
    "This address → CDPs — 1 of the newest 5 transactions went this way.",
  );
  assert.equal(
    c(cdpIn, 1, { rows: 7, total: 7 }).receipt.summary,
    "This address → CDPs — 1 of the 7 transactions went this way.",
  );
  assert.equal(
    c(cdpIn, 7, { rows: 7, total: 7 }).receipt.summary,
    "This address → CDPs — 7 transactions went this way.",
  );
  assert.equal(
    c(cdpIn, 1, { rows: 1, total: 1 }).receipt.summary,
    "This address → CDPs — 1 transaction went this way.",
  );
  // Rows left to read: never "every row", even where the arrow carries all those loaded.
  assert.equal(
    c(cdpIn, 5, { rows: 5, total: 7 }).receipt.summary,
    "This address → CDPs — 5 of the newest 5 transactions went this way.",
  );
});

test("waiting ?map= arrows join the filter once merged, and are stated unused once every row is read", () => {
  const d = fx("map-38d7");
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  const spIn = pmEdge(MAP_HOLDER, PM.sp);
  const f = buildPethMapFill(d, CTX);
  assert.ok(f.edges[cdpIn]);
  assert.equal(f.edges[spIn], undefined);
  // Every row counted: the arrow no row uses is unused.
  assert.deepEqual(mapSettleWaiting([spIn, cdpIn], f), { join: [cdpIn], wait: [], unused: [spIn] });
  assert.deepEqual(mapSettleWaiting([spIn], f), { join: [], wait: [], unused: [spIn] });
  // The older read landed but rows are missing (counted 5 of 7): it waits.
  const short = { ...f, counted: { rows: 5, total: 7 } };
  assert.deepEqual(mapSettleWaiting([spIn, cdpIn], short), { join: [cdpIn], wait: [spIn], unused: [] });
  assert.deepEqual(mapSettleWaiting([spIn], short), { join: [], wait: [spIn], unused: [] });
});

test("a new arrow's receipt names the ledger's block, else the answer's", () => {
  assert.equal(pethMapLedgerBlock({ ledger: { scanned_to_block: "10" }, scanned_to_block: "9" }), "10");
  assert.equal(pethMapLedgerBlock({ ledger: { scanned_to_block: null }, scanned_to_block: "9" }), "9");
  assert.equal(pethMapLedgerBlock({ scanned_to_block: "9" }), "9");
  assert.equal(pethMapLedgerBlock(null), null);
  const d = fx("map-38d7");
  const block = pethMapLedgerBlock(d);
  assert.ok(block);
  const e = Object.values(buildPethMapFill(d, CTX).edges)[0];
  assert.deepEqual(pethMapNewEdge(CTX, block)("x", 1, { rows: 1, total: 1 }).receipt.source, e.receipt.source);
});

test("?map= keeps an arrow only rows left to read can use, until every row is read", () => {
  const d = fx("map-38d7");
  const cdpIn = pmEdge(MAP_HOLDER, PM.cdp);
  const spIn = pmEdge(MAP_HOLDER, PM.sp);
  const full = buildPethMapFill(d, CTX);
  assert.deepEqual(mapEdgesWaiting(`${spIn},${cdpIn}`, POLARIS_MAP_LAYOUT, full), []);
  d.total_rows = 7;
  const f = buildPethMapFill(d, CTX);
  assert.equal(f.edges[spIn], undefined);
  assert.deepEqual(mapEdgesFromParam(`${spIn},${cdpIn}`, f), [cdpIn]);
  assert.deepEqual(mapEdgesWaiting(`${spIn},${cdpIn},${spIn},nope`, POLARIS_MAP_LAYOUT, f), [spIn]);
  assert.deepEqual(mapEdgesWaiting(null, POLARIS_MAP_LAYOUT, f), []);
  assert.deepEqual(mapEdgesWaiting(spIn, POLARIS_MAP_LAYOUT, { ...f, edgesUnknown: true }), []);
});

test("older rows can make an unused arrow used: merged to the whole ledger", () => {
  const d = fx("map-38d7");
  const cdpRow = d.rows.find((r) => r.kind === "cdp_deposit");
  const deposit = { kind: "sp_deposit", id: "3", market: "usdp" };
  // The only Stability Pool row is past the first read.
  const spRow = {
    ...cdpRow,
    tx_hash: "0x" + "5".repeat(64),
    kind: "sp_deposit",
    place: deposit,
    places: [deposit],
    lines: [{ ...cdpRow.lines[0], rule: "sp_deposit", counterparty_role: "usdp_stability_pool", amount_raw: "4" }],
  };
  d.total_rows = 6;
  d.place_counts = [...d.place_counts, { place: deposit, rows: 1 }];
  const f = buildPethMapFill(d, CTX);
  const spIn = pmEdge(MAP_HOLDER, PM.sp);
  assert.equal(f.edges[spIn], undefined);
  assert.equal(mapUnusedWords(f), "Not used in the newest 5 transactions");
  const m = mergeFillRows(
    f,
    [{ id: spRow.tx_hash, edgeIds: pethMapRowEdges(spRow, CTX) }],
    pethMapNewEdge(CTX, "12229120"),
  );
  assert.deepEqual(m.counted, { rows: 6, total: 6 });
  assert.deepEqual(m.edges[spIn].amounts, []);
  assert.equal(m.edges[spIn].rowCount, 1);
  assert.equal(m.edges[spIn].timelineHref, CTX.timelineHref(spIn));
  assert.ok(m.edges[spIn].receipt.summary.startsWith(`This address → ${POLARIS_POOL_NAME} — `));
  assert.ok(usedNodes(POLARIS_MAP_LAYOUT, m).has(PM.sp));
  assert.equal(mapUnusedWords(m), "Not used by this address");
  assert.equal(m.nodes[PM.sp].rowCount, 1);
  assert.equal(hotSets(POLARIS_MAP_LAYOUT, m, { type: "node", id: PM.sp }).rows.size, 1);
  assert.ok(hotSets(POLARIS_MAP_LAYOUT, m, { type: "row", id: spRow.tx_hash }).edges.has(spIn));
});

test("amounts exist only over a ledger read in full, and a merge never keeps them beside a larger count", () => {
  // Read in full: amounts, and nothing older to load.
  const full = buildPethMapFill(fx("map-38d7"), CTX);
  assert.equal(full.counted.rows, full.counted.total);
  assert.ok(Object.values(full.edges).some((e) => e.amounts.length > 0));
  // Rows left to read: no amounts.
  const d = fx("map-38d7");
  d.total_rows = 9;
  const partial = buildPethMapFill(d, CTX);
  assert.ok(Object.values(partial.edges).every((e) => e.amounts.length === 0));
  // Should amounts meet added rows, the merge drops them.
  const m = mergeFillRows(
    full,
    [{ id: "0x" + "d".repeat(64), edgeIds: [pmEdge(MAP_HOLDER, PM.cdp)] }],
    pethMapNewEdge(CTX, null),
  );
  assert.ok(Object.values(m.edges).every((e) => e.amounts.length === 0));
  assert.equal(m.edges[pmEdge(MAP_HOLDER, PM.cdp)].rowCount, 3);
  // A merge that adds nothing changes nothing.
  assert.equal(mergeFillRows(full, [], pethMapNewEdge(CTX, null)), full);
});

// Each arrow's first and last row (ui-jobs 873.5): the block time and the
// timeline event id of its earliest and latest row, over the rows read.
const at = (iso) => Date.parse(iso) / 1000;
const SPANS = {
  "map-38d7": {
    "polaris:eth->polaris:zap": ["11:26:48", "0xaae5b20f", "11:28:00", "0x8e21f0c5"],
    "polaris:zap->polaris:curve": ["11:26:48", "0xaae5b20f", "11:28:00", "0x8e21f0c5"],
    "polaris:curve->polaris:fee": ["11:26:48", "0xaae5b20f", "11:28:00", "0x8e21f0c5"],
    "polaris:zap->holder": ["11:26:48", "0xaae5b20f", "11:28:00", "0x8e21f0c5"],
    "holder->polaris:cdp": ["11:28:48", "0x5f8c5387", "11:29:36", "0xf1a90105"],
    "holder->polaris:loan": ["11:30:12", "0x259e83f4", "11:30:12", "0x259e83f4"],
  },
  "map-c513": {
    "polaris:eth->polaris:zap": ["04:09:00", "0x37b5fcbb", "04:20:12", "0x27f53feb"],
    "polaris:zap->polaris:curve": ["04:09:00", "0x37b5fcbb", "04:18:48", "0x9184b990"],
    "polaris:curve->polaris:fee": ["04:09:00", "0x37b5fcbb", "04:18:48", "0x9184b990"],
    "holder->polaris:zap": ["04:34:48", "0xeb31cded", "04:34:48", "0xeb31cded"],
    "polaris:zap->holder": ["04:09:00", "0x37b5fcbb", "04:34:48", "0xeb31cded"],
    "polaris:outside->holder": ["04:10:48", "0xc96f2196", "04:10:48", "0xc96f2196"],
    "holder->polaris:pools": ["04:30:00", "0x71964bc7", "04:33:36", "0x497a897d"],
    "holder->polaris:svpeth": ["04:21:48", "0xa4b9e976", "04:21:48", "0xa4b9e976"],
  },
};
// The synthetic shape-2 answers draw the same arrows over the same rows, but
// c513's zap into vpETH (0x27f53feb) traded through the curve: its zap router
// curve trades put it on the zap's arrow to the curve.
SPANS["map-38d7.shape2-synthetic"] = SPANS["map-38d7"];
SPANS["map-c513.shape2-synthetic"] = {
  ...SPANS["map-c513"],
  "polaris:zap->polaris:curve": ["04:09:00", "0x37b5fcbb", "04:20:12", "0x27f53feb"],
};
for (const [name, want] of Object.entries(SPANS))
  test(`each arrow's first and last row on ${name}`, () => {
    const f = buildPethMapFill(fx(name), CTX);
    assert.deepEqual(Object.keys(f.edges).sort(), Object.keys(want).sort());
    for (const [id, [t1, id1, t2, id2]] of Object.entries(want)) {
      const e = f.edges[id];
      assert.equal(e.first.at, at(`2026-08-18T${t1}Z`), `${id} first`);
      assert.equal(e.last.at, at(`2026-08-18T${t2}Z`), `${id} last`);
      assert.ok(e.first.id.startsWith(id1) && e.last.id.startsWith(id2), id);
      // The ids are the timeline's: each is a row the fill summed on this arrow.
      for (const end of [e.first, e.last]) assert.ok(f.rows.some((r) => r.id === end.id && r.edgeIds.includes(id)));
    }
  });

test("a partial read takes first and last over the rows read, and older rows widen them", () => {
  const d = fx("map-38d7");
  const oldest = d.rows[d.rows.length - 1];
  d.rows = d.rows.slice(0, -1);
  d.total_rows = 5;
  const f = buildPethMapFill(d, CTX);
  const ethZap = pmEdge(PM.eth, PM.zap);
  assert.equal(f.counted.rows, 4);
  assert.equal(f.edges[ethZap].first.id, f.edges[ethZap].last.id);
  assert.equal(f.edges[ethZap].first.at, at("2026-08-18T11:28:00Z"));
  const m = mergeFillRows(
    f,
    [{ id: oldest.tx_hash.toLowerCase(), edgeIds: pethMapRowEdges(oldest, CTX), at: Number(oldest.block_timestamp) }],
    pethMapNewEdge(CTX, null),
  );
  assert.equal(m.edges[ethZap].first.at, at("2026-08-18T11:26:48Z"));
  assert.equal(m.edges[ethZap].first.id, oldest.tx_hash.toLowerCase());
  assert.equal(m.edges[ethZap].last.at, at("2026-08-18T11:28:00Z"));
  // The fill's own copy is left as it was.
  assert.equal(f.edges[ethZap].first.at, at("2026-08-18T11:28:00Z"));
});

test("?map= takes several arrows and drops the ones the fill has not", () => {
  const f = buildPethMapFill(fx("map-38d7"), CTX);
  const a = pmEdge(PM.eth, PM.zap);
  const b = pmEdge(MAP_HOLDER, PM.cdp);
  assert.deepEqual(mapEdgesFromParam(`${a},nope,${b},${a}`, f), [a, b]);
  assert.deepEqual(mapEdgesFromParam(pmEdge(MAP_HOLDER, PM.sp), f), []);
  assert.deepEqual(mapEdgesFromParam(null, f), []);
});

// ── Shape 2 (ui-jobs 881) ──
// The fixtures *.shape2-synthetic.json are the two production answers above
// rewritten by hand to shape 2; each one's `_note` gives the rules.
const S2 = (name) => fx(`${name}.shape2-synthetic`);
const legs881 = () => fx("legs-881").rows;
const ETH_ZAP = pmEdge(PM.eth, PM.zap);
const ZAP_ETH = pmEdge(PM.zap, PM.eth);

test("shape 2: the ETH → zap arrow is the ledger's ETH in and the uncounted legs, summed and row by row", () => {
  const uncounted = (r) =>
    add(
      "0",
      ...r.lines
        .filter((l) => l.effect === "eth_leg" && l.counts_eth === false && l.direction === "out")
        .map((l) => l.amount_raw),
    );
  for (const name of ["map-38d7", "map-c513"]) {
    const d = S2(name);
    assert.equal(d.shape, 2);
    const f = buildPethMapFill(d, CTX);
    // The answer's ETH in, the rows' ETH in, and the arrow: ETH in and the
    // uncounted legs, each once (Miles, 29 Nov 2026).
    const rowsIn = add(...d.rows.map((r) => r.eth_in_raw));
    assert.equal(rowsIn, d.figures.eth_in.raw, name);
    assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: add(d.figures.eth_in.raw, ...d.rows.map(uncounted)) }, name);
    assert.equal(f.edges[ZAP_ETH], undefined, name);
    // Each row alone: its arrow is its ETH in and its uncounted legs (the
    // WETH zap into vpETH: ETH in 0, a 10 WETH leg).
    for (const r of d.rows) {
      const one = buildPethMapFill({ ...d, rows: [r], total_rows: 1 }, CTX);
      assert.equal(sums(one, PM.eth, PM.zap)?.WETH ?? "0", add(r.eth_in_raw, uncounted(r)), `${name} ${r.tx_hash}`);
    }
  }
  const vp = S2("map-c513").rows.find((r) => r.tx_hash.startsWith("0x27f53feb"));
  assert.ok(vp.lines.some((l) => l.effect === "eth_leg") && vp.eth_in_raw === "0");
  assert.equal(uncounted(vp), "10000000000000000000");
  assert.equal(rowsOn(buildPethMapFill(S2("map-c513"), CTX), PM.eth, PM.zap), 3);
});

test("shape 2: the fixtures' ETH legs carry counts_eth as rails-server a7411a50 marks them", () => {
  // The whole-fixture tests above run the counted path: every leg is marked,
  // true where the address paid ETH or WETH for pETH or fpETH.
  const want = { "0x9184b990": true, "0x37b5fcbb": true, "0x8e21f0c5": true, "0xaae5b20f": true, "0x27f53feb": false };
  const seen = {};
  for (const name of ["map-38d7", "map-c513"]) {
    const d = S2(name);
    assert.match(d._note, /a7411a50/, name);
    for (const r of d.rows)
      for (const l of r.lines.filter((x) => x.effect === "eth_leg")) {
        assert.equal(typeof l.counts_eth, "boolean", `${name} ${r.tx_hash}`);
        seen[r.tx_hash.slice(0, 10)] = l.counts_eth;
      }
  }
  assert.deepEqual(seen, want);
  // The marked fixtures and the same answers with the marks taken off draw
  // the counted ETH alike: a counted leg is the row's ETH in. Only a leg
  // marked false draws outside it (c513's 10 WETH vpETH zap); unmarked, that
  // leg draws nothing.
  for (const [name, outside] of [
    ["map-38d7", "0"],
    ["map-c513", "10000000000000000000"],
  ]) {
    const d = S2(name);
    const bare = {
      ...d,
      rows: d.rows.map((r) => ({ ...r, lines: r.lines.map(({ counts_eth, ...l }) => l) })),
    };
    const marked = sums(buildPethMapFill(d, CTX), PM.eth, PM.zap).WETH;
    assert.equal(marked, add(sums(buildPethMapFill(bare, CTX), PM.eth, PM.zap).WETH, outside), name);
  }
});

test("shape 2: a counted ETH leg on a row with no zap place goes on the zap's arrow once", () => {
  // Made up: 0x37b5's zap buy with its places naming the curve only. Its
  // counted 50 WETH leg goes on ETH → zap router, and the curve takes the
  // rest of its ETH in, none.
  const d = S2("map-c513");
  const buy = d.rows.find((r) => r.tx_hash.startsWith("0x37b5fcbb"));
  const curveAt = "0x0000000000000000000000000000000000c0ffee";
  const row = { ...buy, place: { kind: "curve", address: curveAt }, places: [{ kind: "curve", address: curveAt }] };
  assert.ok(!pethMapPlaces(row).some((g) => g.kind === "zap"));
  const f = buildPethMapFill({ ...d, rows: [row], total_rows: 1 }, CTX);
  assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: buy.eth_in_raw });
  assert.equal(f.edges[pmEdge(MAP_HOLDER, PM.curve)], undefined);
  // With the zap as a place, the leg is on the arrow once.
  const g = buildPethMapFill({ ...d, rows: [buy], total_rows: 1 }, CTX);
  assert.deepEqual(sums(g, PM.eth, PM.zap), { WETH: buy.eth_in_raw });
});

test("shape 2: the arrow reads the counted legs, not row.zap", () => {
  const d = S2("map-38d7");
  // row.zap says 999 of another token; the leg and the row's ETH in say 20 WETH.
  const r = d.rows.find((x) => x.tx_hash.startsWith("0x8e21f0c5"));
  r.zap = { ...r.zap, amount_in: "999000000000000000000", token_in: CTX.peth.address };
  const f = buildPethMapFill({ ...d, rows: [r], total_rows: 1 }, CTX);
  assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: "20000000000000000000" });
  // A zap sale of pETH for native ETH: the leg in goes on the arrow back.
  const sale = {
    ...r,
    tx_hash: `0x${"5".repeat(64)}`,
    kind: "zap_out",
    effect: "sale",
    eth_in_raw: "0",
    eth_out_raw: "0",
    curve_fee_raw: "0",
    zap: null,
    lines: [
      { ...r.lines[0], rule: "zap_out", effect: "sale", direction: "out" },
      {
        ...r.lines.find((l) => l.effect === "eth_leg"),
        rule: "zap_out",
        token: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
        direction: "in",
        amount_raw: "7000000000000000000",
      },
    ],
  };
  const g = buildPethMapFill({ ...d, rows: [sale], total_rows: 1 }, CTX);
  assert.deepEqual(sums(g, PM.zap, PM.eth), { ETH: "7000000000000000000" });
  assert.equal(g.edges[ETH_ZAP], undefined);
  assert.deepEqual(sums(g, MAP_HOLDER, PM.zap), { pETH: r.lines[0].amount_raw });
});

test("shape 2: a zap's change and its swap legs feed no arrow", () => {
  const d = S2("map-c513");
  const f = buildPethMapFill(d, CTX);
  // The fpETH → pETH zap's refunds are change: the router's arrow back holds
  // what the zaps delivered and no refund.
  const change = d.rows.find((r) => r.tx_hash.startsWith("0xeb31cded"));
  assert.equal(change.lines.filter((l) => l.effect === "change").length, 2);
  assert.deepEqual(sums(f, PM.zap, MAP_HOLDER), {
    pETH: add("30022958098542002368", "1763740298406792640"),
    fpETH: "6751486196227623066",
    vpETH: "45152302212963898885",
  });
  assert.equal(rowsOn(f, PM.zap, MAP_HOLDER), 4);
  assert.deepEqual(sums(f, MAP_HOLDER, PM.zap), { fpETH: "2107623962359256268" });
  // A vpETH sale into USDp (legs-881's hypothetical): its USDp is a swap leg.
  const swap = legs881().swapLeg;
  assert.ok(swap.lines.some((l) => l.effect === "swap_leg"));
  const g = buildPethMapFill({ ...d, rows: [...d.rows, swap], total_rows: d.rows.length + 1 }, CTX);
  const assets = Object.values(g.edges).flatMap((e) => e.amounts.map((a) => a.asset));
  assert.ok(!assets.some((a) => ["USDp", "GOLDp", "POLAR"].includes(a)), assets.join(","));
  assert.deepEqual(sums(g, MAP_HOLDER, PM.zap), { fpETH: "2107623962359256268", vpETH: "10000000000000000000" });
  assert.deepEqual(sums(g, PM.zap, MAP_HOLDER), sums(f, PM.zap, MAP_HOLDER));
  assert.deepEqual(pethMapRowEdges(swap, CTX, 2), [pmEdge(MAP_HOLDER, PM.zap)]);
  // A change line alone draws nothing.
  const refund = { ...change, lines: change.lines.filter((l) => l.effect === "change") };
  assert.deepEqual(pethMapRowEdges(refund, CTX, 2), []);
});

test("shape 2: the zaps to other tokens are no rows, and the map has no box for them", () => {
  const d = S2("map-c513");
  assert.equal(d.rows.length, 8);
  assert.equal(d.total_rows, 8);
  assert.ok(!POLARIS_MAP_LAYOUT.nodes.some((n) => /other tokens/i.test(n.title)));
  assert.ok(!POLARIS_MAP_LAYOUT.nodes.some((n) => n.id === "polaris:other"));
  assert.ok(!POLARIS_MAP_LAYOUT.edges.some((e) => /polaris:other/.test(e.id)));
  const f = buildPethMapFill(d, CTX);
  assert.deepEqual(f.counted, { rows: 8, total: 8 });
  assert.equal(f.nodes[PM.zap].rowCount, 4);
});

test("merged older rows read by their own answer's shape", () => {
  // Page one in shape 2 (0x38d7, its oldest row left for later), and the
  // oldest row read later from an answer of the older shape: no ETH leg, its
  // ETH in on the row.
  const d = S2("map-38d7");
  const old = fx("map-38d7");
  const oldest = old.rows[old.rows.length - 1];
  assert.ok(!oldest.lines.some((l) => l.effect === "eth_leg") && oldest.eth_in_raw !== "0");
  d.rows = d.rows.slice(0, -1);
  const f = buildPethMapFill(d, CTX);
  const shapes = pethRowShapes([
    { rows: d.rows, shape: 2 },
    { rows: [oldest], shape: undefined },
  ]);
  assert.equal(shapes.get(pethRowId(oldest)), undefined);
  const merged = (shape) =>
    mergeFillRows(
      f,
      [{ id: pethRowId(oldest), edgeIds: pethMapRowEdges(oldest, CTX, shape), at: Number(oldest.block_timestamp) }],
      pethMapNewEdge(CTX, null),
    );
  // By its own shape, the older row lights the ETH arrow.
  const m = merged(shapes.get(pethRowId(oldest)));
  assert.equal(m.edges[ETH_ZAP].rowCount, 2);
  assert.ok(m.rows.find((r) => r.id === pethRowId(oldest)).edgeIds.includes(ETH_ZAP));
  // Read as shape 2, its ETH in beyond its counted legs (none) is the rest,
  // which goes to its ETH place, the zap: the same arrow and amount.
  assert.ok(pethMapRowEdges(oldest, CTX, 2).includes(ETH_ZAP));
  const one = buildPethMapFill({ ...d, rows: [oldest], total_rows: 1 }, CTX);
  assert.deepEqual(sums(one, PM.eth, PM.zap), { WETH: oldest.eth_in_raw });
  // The page passes each older row its own answer's shape.
  const view = readFileSync(
    new URL("../../app/(app)/sepolia/polaris/peth/[address]/peth-view.tsx", import.meta.url),
    "utf8",
  );
  assert.match(view, /pethMapFillRow\(r, mapCtx, shapeById\.get\(pethRowId\(r\)\)\)/);
  // And a shape-2 row read later lights it through its leg.
  const s2oldest = S2("map-38d7").rows.at(-1);
  assert.ok(pethMapRowEdges(s2oldest, CTX, 2).includes(ETH_ZAP));
});

test("an older answer's zap to another token, merged later, draws to no missing box", () => {
  const f = buildPethMapFill(S2("map-c513"), CTX);
  const gone = fx("map-c513").rows.filter((r) => r.kind === "zap_out");
  assert.equal(gone.length, 3);
  const m = mergeFillRows(
    f,
    gone.map((r) => ({ id: pethRowId(r), edgeIds: pethMapRowEdges(r, CTX), at: Number(r.block_timestamp) })),
    pethMapNewEdge(CTX, null),
  );
  const ids = new Set(POLARIS_MAP_LAYOUT.edges.map((e) => e.id));
  for (const id of Object.keys(m.edges)) assert.ok(ids.has(id), id);
  assert.deepEqual(Object.keys(m.edges).sort(), Object.keys(f.edges).sort());
  const nodes = new Set(POLARIS_MAP_LAYOUT.nodes.map((n) => n.id));
  for (const n of usedNodes(POLARIS_MAP_LAYOUT, m)) assert.ok(nodes.has(n), n);
});

test("shape 2: the ETH → zap arrow counts the legs the server marks counts_eth, else every leg", () => {
  // One transaction with an ETH → pETH zap and an ETH → vpETH zap (made up
  // from 0xc513's zap buy): 50 WETH for pETH, 10 WETH for vpETH. The ledger's
  // ETH in counts the pETH zap's 50.
  const d = S2("map-c513");
  const buy = d.rows.find((r) => r.tx_hash.startsWith("0x37b5fcbb"));
  const leg = buy.lines.find((l) => l.effect === "eth_leg");
  const mixed = (marked) => ({
    ...buy,
    lines: [
      buy.lines[0],
      { ...buy.lines[0], token: "vpeth", amount_raw: "45000000000000000000", log_index: 150 },
      { ...leg, ...(marked ? { counts_eth: true } : {}) },
      { ...leg, amount_raw: "10000000000000000000", ...(marked ? { counts_eth: false, zap_token: "vpeth" } : {}) },
    ],
  });
  const fill = (row) => buildPethMapFill({ ...d, rows: [row], total_rows: 1 }, CTX);
  const arrow = (row) => sums(fill(row), PM.eth, PM.zap);
  // Marked: the counted 50 and the uncounted 10 both draw (Miles, 29 Nov
  // 2026), and the receipt says the arrow holds ETH outside ETH in.
  assert.deepEqual(arrow(mixed(true)), { WETH: "60000000000000000000" });
  assert.equal(buy.eth_in_raw, "50000000000000000000");
  assert.match(
    fill(mixed(true)).edges[ETH_ZAP].receipt.summary,
    /zaps into vpETH or svpETH, which ETH in does not count\.$/,
  );
  // A server that marks no leg: every leg of a row trading pETH, the 60 WETH
  // of the fill header's edge case, all counted.
  assert.deepEqual(arrow(mixed(false)), { WETH: "60000000000000000000" });
  assert.doesNotMatch(fill(mixed(false)).edges[ETH_ZAP].receipt.summary, /does not count/);
  // A leg marked false alone draws on the ETH arrow, and lends its row no ETH figures.
  const vp = d.rows.find((r) => r.tx_hash.startsWith("0x27f53feb"));
  const vpMarked = { ...vp, lines: vp.lines.map((l) => (l.effect === "eth_leg" ? { ...l, counts_eth: false } : l)) };
  assert.ok(pethMapRowEdges(vpMarked, CTX, 2).includes(ETH_ZAP));
  assert.equal(vpMarked.eth_in_raw, "0");
});

test("an older answer's box counts leave out the rows the map does not draw", () => {
  // 0xc513 read in full on the older shape: the three zaps to other tokens
  // draw nothing and count at no box.
  const f = buildPethMapFill(fx("map-c513"), CTX);
  assert.equal(f.nodes[PM.zap].rowCount, 4);
  assert.equal(f.nodes[PM.zap].rowCount, buildPethMapFill(S2("map-c513"), CTX).nodes[PM.zap].rowCount);
});

test("a row that draws no arrow still counts at its box, read in full or in part", () => {
  // Made up from the two answers: a liquidation-only row at a CDP, and a row
  // whose only line is a pool share at a venue. Neither feeds an arrow; each
  // counts at its box on a full read as place_counts counts it on a partial one.
  const cdpRow = fx("map-38d7").rows.find((r) => r.tx_hash.startsWith("0x5f8c5387"));
  const liq = { ...cdpRow, kind: "cdp_liquidated", lines: cdpRow.lines.map((l) => ({ ...l, rule: "liquidated" })) };
  const lpRow = fx("map-c513").rows.find((r) => r.tx_hash.startsWith("0x497a897d"));
  const lp = { ...lpRow, lines: lpRow.lines.filter((l) => l.token.startsWith("lp_")) };
  assert.equal(lp.lines.length, 1);
  for (const shape of [undefined, 2]) {
    const base = { ...fx("map-c513"), ...(shape ? { shape } : {}) };
    for (const r of [liq, lp]) assert.deepEqual(pethMapRowEdges(r, CTX, shape), [], `${r.tx_hash} ${shape}`);
    const place_counts = [
      { place: liq.place, rows: 1 },
      { place: lp.place, rows: 1 },
    ];
    const full = buildPethMapFill({ ...base, rows: [liq, lp], total_rows: 2, place_counts }, CTX);
    const part = buildPethMapFill({ ...base, rows: [liq], total_rows: 2, place_counts }, CTX);
    for (const node of [PM.cdp, PM.pools]) {
      assert.equal(full.nodes[node].rowCount, 1, `${node} full, shape ${shape}`);
      assert.equal(part.nodes[node].rowCount, full.nodes[node].rowCount, `${node} partial, shape ${shape}`);
    }
  }
  // Made up, on the older shape: a zap selling pETH for POLAR. Its other side
  // is not ETH, so it draws holder → zap router and counts at the zap's box.
  const zapRow = fx("map-38d7").rows.find((r) => r.tx_hash.startsWith("0x8e21f0c5"));
  const polar = "0x5543ca71ed8c88daf217488b1808994e080d925b";
  const sell = {
    ...zapRow,
    tx_hash: `0x${"7".repeat(64)}`,
    kind: "zap_out",
    eth_in_raw: "0",
    eth_out_raw: "0",
    curve_fee_raw: "0",
    zap: { token_in: CTX.peth.address, token_out: polar, amount_in: E18, amount_out: "5000000000000000000" },
    lines: [{ ...zapRow.lines[0], rule: "zap_out", effect: "sale", direction: "out", amount_raw: E18 }],
  };
  assert.deepEqual(pethMapRowEdges(sell, CTX), [pmEdge(MAP_HOLDER, PM.zap)]);
  const old = buildPethMapFill({ ...fx("map-c513"), rows: [sell], total_rows: 1 }, CTX);
  assert.equal(old.nodes[PM.zap].rowCount, 1);
  // The older answer's WETH → GOLDp zaps still count at no box.
  const gone = fx("map-c513").rows.filter((r) => r.zap && CTX.others[r.zap.token_out]);
  assert.ok(gone.length > 0);
  const none = buildPethMapFill({ ...fx("map-c513"), rows: gone, total_rows: gone.length }, CTX);
  assert.equal(none.nodes[PM.zap]?.rowCount, undefined);
});
const E18 = "1000000000000000000";

test("shape 2: a zap and a direct curve buy in one row: the counted leg on the zap, the rest on the curve", () => {
  // Made up: a 1 WETH zap buy (its leg counts_eth) and a 2 WETH direct curve
  // buy in one transaction, ETH in 3.
  const E = (n) => `${n}000000000000000000`;
  const zapAt = "0xd09416d328dfaa07a422a1df233d1d968b80fbf8";
  const curveAt = "0x0000000000000000000000000000000000c0ffee";
  const base = S2("map-c513").rows.find((r) => r.tx_hash.startsWith("0x37b5fcbb"));
  const pethIn = base.lines.find((l) => l.effect === "acquisition");
  const leg = base.lines.find((l) => l.effect === "eth_leg");
  const row = {
    ...base,
    tx_hash: `0x${"c".repeat(64)}`,
    kind: "curve_buy",
    eth_in_raw: E(3),
    eth_out_raw: "0",
    curve_fee_raw: "0",
    place: { kind: "curve", address: curveAt },
    places: [
      { kind: "curve", address: curveAt },
      { kind: "zap", address: zapAt },
    ],
    lines: [
      {
        ...pethIn,
        rule: "curve_buy",
        amount_raw: E(2),
        counterparty: curveAt,
        counterparty_role: "curve",
        log_index: 1,
      },
      { ...pethIn, amount_raw: "600000000000000000", log_index: 2 },
      { ...leg, amount_raw: E(1), counts_eth: true },
    ],
  };
  const d = S2("map-c513");
  const f = buildPethMapFill({ ...d, rows: [row], total_rows: 1 }, CTX);
  assert.deepEqual(sums(f, PM.eth, PM.zap), { WETH: E(1) });
  assert.deepEqual(sums(f, MAP_HOLDER, PM.curve), { WETH: E(2) });
  assert.equal(add(sums(f, PM.eth, PM.zap).WETH, sums(f, MAP_HOLDER, PM.curve).WETH), row.eth_in_raw);
});

test("each fill row names the assets it moved along each edge, and merged rows keep them", () => {
  for (const name of ["map-c513", "map-c513.shape2-synthetic"]) {
    const d = fx(name);
    const f = buildPethMapFill(d, CTX);
    const zh = pmEdge(PM.zap, MAP_HOLDER);
    const vp = f.rows.find((r) => r.id.startsWith("0x27f53feb"));
    assert.deepEqual(vp.assets[zh], ["vpETH"], name);
    assert.deepEqual(Object.keys(vp.assets).sort(), [...vp.edgeIds].sort(), name);
    // The same row read later keeps its assets through mergeFillRows.
    const row = d.rows.find((r) => r.tx_hash.startsWith("0x27f53feb"));
    const rest = { ...d, rows: d.rows.filter((r) => r !== row) };
    const m = mergeFillRows(
      buildPethMapFill(rest, CTX),
      [pethMapFillRow(row, CTX, d.shape)],
      pethMapNewEdge(CTX, null),
    );
    const later = m.rows.find((r) => r.id === pethRowId(row));
    assert.equal(later.later, true);
    assert.deepEqual(later.assets[zh], ["vpETH"], name);
  }
});

test("a box's places carry keys, a summary by market, and the rows that touched them", () => {
  const d = fx("map-38d7");
  // Widened to 19 CDPs over both markets, as a long list.
  const base = d.rollup.cdp_collateral.items[0];
  for (let i = 0; i < 17; i++)
    d.rollup.cdp_collateral.items.push({ ...base, market: i < 5 ? "goldp" : "usdp", cdp_id: String(100 + i) });
  const f = buildPethMapFill(d, CTX);
  const cdp = f.nodes[PM.cdp];
  assert.equal(cdp.list, "19 CDPs · 13 USDp, 6 GOLDp");
  const items = cdp.lines.filter((l) => l.item);
  assert.equal(items.length, 19);
  assert.ok(items.some((l) => l.item === "cdp:goldp:22"));
  assert.equal(f.nodes[PM.loan].list, "1 Floor Loan");
  assert.deepEqual(
    f.nodes[PM.loan].lines.filter((l) => l.item).map((l) => l.item),
    ["loan::28"],
  );
  // Each row names the listed places it touched, as the box lines key them.
  const keys = new Set(items.map((l) => l.item));
  const touched = f.rows.flatMap((r) => r.items ?? []);
  assert.ok(touched.includes("cdp:goldp:22") && touched.includes("cdp:usdp:36") && touched.includes("loan::28"));
  for (const k of touched.filter((x) => x.startsWith("cdp:"))) assert.ok(keys.has(k), k);
  // A box with no list of places carries no summary.
  assert.equal(f.nodes[MAP_HOLDER].list, undefined);
});
