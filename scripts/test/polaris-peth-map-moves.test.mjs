// lib/polaris/peth-map-fill.ts with the server's move groups (ui-jobs 873.2):
// a shape-2 "ok" first page carries `moves`, every ledger row grouped by move
// signature (rails-server wt/873-moves 3acfdacb, services/move-groups.ts over
// pethMoveRow), and the fill draws its arrows from them. Checks that a fill
// from `moves` plus the newest N rows equals the fill from every row, on the
// shape-2 fixtures and made-up rows; the web against the server's output
// shape (fixtures/polaris-peth/moves-3acfdacb.json); the legs no arrow draws;
// mergeFillRows and the `?map=` helpers under server totals; and the
// explanation drawer over a partial read with moves.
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

const { buildPethMapFill, legsToFlows, parseMoves, pethLegLiquidated, pethMapFillRow, pethMapNewEdge, rowLegs } =
  await import("../../lib/polaris/peth-map-fill.ts");
const { pethMapExplanation } = await import("../../lib/polaris/peth-map-explanation.ts");
const { PM, pmEdge } = await import("../../lib/polaris/peth-map-layout.ts");
const { POLARIS_MAP_LAYOUT } = await import("../../lib/polaris/peth-map-layout.ts");
const {
  MAP_HOLDER,
  mapEdgesFromParam,
  mapEdgesWaiting,
  mapExact,
  mapSettleWaiting,
  mapSplitEdges,
  mapUnusedWords,
  mergeFillRows,
} = await import("../../lib/shared/protocol-map/types.ts");

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const S2 = (name) => fx(`${name}.shape2-synthetic`);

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
  venueLabel: { venue_curve_tripool: "Curve pool", venue_univ2_polar_peth: "pETH/POLAR pair" },
  timelineHref: (id) => `/sepolia/polaris/peth/x?map=${encodeURIComponent(id)}`,
  receipts: {
    held: (what) => ({ kind: "chain", summary: `held ${what}` }),
    cdpTotal: () => ({ kind: "chain-derived", summary: "cdpTotal" }),
    cdp: (market, id) => ({ kind: "chain", summary: `cdp ${market} ${id}` }),
    spTotal: () => ({ kind: "chain-derived", summary: "spTotal" }),
    sp: (market, id) => ({ kind: "chain", summary: `sp ${market} ${id}` }),
    loanTotal: () => ({ kind: "chain-derived", summary: "loanTotal" }),
    loan: (id) => ({ kind: "chain-derived", summary: `loan ${id}` }),
    lpTotal: () => ({ kind: "chain-derived", summary: "lpTotal" }),
    lp: (venue) => ({ kind: "chain-derived", summary: `lp ${venue}` }),
  },
};
const XC = {
  eventHref: (id, later) => (later ? `/sepolia/polaris/peth/x/event/${id}` : `/sepolia/polaris/peth/x?at=${id}`),
  edgesHref: (ids) => `/sepolia/polaris/peth/x?map=${ids.join(",")}#peth-timeline`,
  marketOrder: ["USDp", "GOLDp"],
};

// ── A test-local copy of the server's grouping (services/move-groups.ts at
// 3acfdacb): a leg's key is all its fields but `raw`; within a row, legs of
// one key are summed and a sum of zero or less is dropped; rows of one
// signature (kinds once each and sorted, transfer, leg keys) share a group,
// in order of each group's first row. `rows` are in chain order, oldest first.
const legKey = (f) =>
  JSON.stringify(
    Object.keys(f)
      .filter((k) => f[k] !== undefined)
      .sort()
      .map((k) => [k, f[k]]),
  );
function groupRows(rows) {
  const groups = new Map();
  for (const r of rows) {
    const { kinds, transfer, legs } = rowLegs(r, CTX);
    const own = new Map();
    for (const { raw, ...fields } of legs) {
      const k = legKey(fields);
      const hit = own.get(k);
      if (hit) hit.sum += raw;
      else own.set(k, { fields, sum: raw });
    }
    for (const [k, v] of own) if (v.sum <= 0n) own.delete(k);
    const ks = [...new Set(kinds)].sort();
    const keys = [...own.keys()].sort();
    const sig = JSON.stringify([ks, transfer, keys]);
    const end = { tx_hash: r.tx_hash, block_number: r.block_number, block_timestamp: r.block_timestamp };
    const hit = groups.get(sig);
    if (!hit) {
      groups.set(sig, {
        g: { kinds: ks, transfer, rows: 1, first: end, last: end },
        legs: new Map(keys.map((k) => [k, { ...own.get(k) }])),
      });
      continue;
    }
    hit.g.rows++;
    hit.g.last = end;
    for (const k of keys) hit.legs.get(k).sum += own.get(k).sum;
  }
  return [...groups.values()].map(({ g, legs }) => ({
    ...g,
    legs: [...legs.values()].map(({ fields, sum }) => ({ ...fields, raw: sum.toString() })),
  }));
}
/** The answer's moves, as the route builds them over every row it holds. */
const movesOf = (d) => ({ block: d.ledger.scanned_to_block, groups: groupRows([...d.rows].reverse()) });

/** A fill's figures, in a form two fills compare by: each edge's amounts,
 *  rows, first and last; each box's rows and lines. The amounts of one arrow
 *  compare as a set: the server lists a group's legs by key, so their order
 *  can differ from a full read's. */
const figures = (f) => ({
  edges: Object.fromEntries(
    Object.entries(f.edges).map(([id, e]) => [
      id,
      {
        amounts: e.amounts.map((a) => `${a.raw} ${a.asset} ${a.address ?? ""}`).sort(),
        rowCount: e.rowCount,
        first: e.first ? [e.first.at, e.first.id] : null,
        last: e.last ? [e.last.at, e.last.id] : null,
      },
    ]),
  ),
  nodes: Object.fromEntries(
    Object.entries(f.nodes).map(([id, n]) => [
      id,
      {
        rowCount: n.rowCount,
        lines: n.lines.map((l) => [l.label, l.text, ...l.amounts.map((a) => a.raw + a.asset).sort()]),
      },
    ]),
  ),
});

const E = (n) => `${n}000000000000000000`;
const hash = (c) => `0x${c.repeat(64 / c.length)}`;

/** Made-up rows for the parity, newest first, past the fixture rows of
 *  map-38d7: a held CDP's liquidation, a wallet send at a CDP, a Morpho Blue
 *  move Rails does not decode, a transaction with two zaps (one into pETH,
 *  its ETH leg counted, one into vpETH, its leg not), and a row in an LP
 *  token and a token the deployment does not name. */
function extraRows() {
  const d = S2("map-38d7");
  const cdpRow = d.rows.find((r) => r.tx_hash.startsWith("0x5f8c5387"));
  const zapRow = d.rows.find((r) => r.tx_hash.startsWith("0x8e21f0c5"));
  const base = cdpRow.lines[0];
  const at = (n) => ({ block_number: String(12229000 + n), block_timestamp: String(1787060000 + n * 12) });
  const liq = {
    ...cdpRow,
    ...at(1),
    tx_hash: hash("1"),
    kind: "liquidated",
    lines: [{ ...base, rule: "liquidated", effect: "exit", amount_raw: E(4) }],
  };
  const send = {
    ...cdpRow,
    ...at(2),
    tx_hash: hash("2"),
    kind: "wallet_send",
    lines: [{ ...base, rule: "wallet_send", effect: "exit", amount_raw: E(1) }],
  };
  const morphoAt = "0x00000000000000000000000000000000000b1e00";
  const morpho = {
    ...cdpRow,
    ...at(3),
    tx_hash: hash("3"),
    kind: "morpho_vpeth_not_decoded",
    place: { kind: "morpho", address: morphoAt },
    places: [{ kind: "morpho", address: morphoAt }],
    lines: [
      {
        ...base,
        rule: "morpho_vpeth_not_decoded",
        effect: "not_decoded",
        token: "vpeth",
        direction: "out",
        amount_raw: "123456789012345678901234567",
        counterparty: morphoAt,
      },
    ],
  };
  const pethIn = zapRow.lines.find((l) => l.effect === "acquisition");
  const leg = zapRow.lines.find((l) => l.effect === "eth_leg");
  const twoZaps = {
    ...zapRow,
    ...at(4),
    tx_hash: hash("4"),
    eth_in_raw: E(5),
    lines: [
      { ...pethIn, amount_raw: E(3) },
      { ...leg, amount_raw: E(5), counts_eth: true },
      { ...pethIn, token: "vpeth", amount_raw: E(9) },
      { ...leg, amount_raw: E(7), counts_eth: false },
    ],
  };
  const odd = {
    ...cdpRow,
    ...at(5),
    tx_hash: hash("5"),
    lines: [
      { ...base, token: "lp_tripool", amount_raw: E(2) },
      { ...base, token: "0x000000000000000000000000000000000000dead", amount_raw: E(2) },
    ],
  };
  return [odd, twoZaps, morpho, send, liq];
}

/** The parity cases: each shape-2 fixture, and map-38d7 with the made-up rows. */
const cases = () => {
  const extra = S2("map-38d7");
  const rows = [...extraRows(), ...extra.rows];
  return [
    ["map-38d7", S2("map-38d7")],
    ["map-c513", S2("map-c513")],
    ["map-38d7 + made-up rows", { ...extra, rows, total_rows: rows.length }],
  ];
};

test("a fill from moves and the newest N rows equals the fill from every row", () => {
  for (const [name, d] of cases()) {
    const moves = movesOf(d);
    assert.equal(
      moves.groups.reduce((s, g) => s + g.rows, 0),
      d.rows.length,
      `${name}: every row in one group`,
    );
    const full = buildPethMapFill(d, CTX);
    assert.equal(full.totals, undefined, name);
    for (let n = 1; n <= d.rows.length; n++) {
      const part = buildPethMapFill({ ...d, rows: d.rows.slice(0, n), moves }, CTX);
      assert.equal(part.totals, "ledger", `${name} ${n}`);
      assert.deepEqual(part.counted, { rows: n, total: d.rows.length }, `${name} ${n}`);
      assert.deepEqual(figures(part), figures(full), `${name}: the newest ${n}`);
      // The rows read only select and highlight: each names the edges it names in
      // the full fill.
      assert.deepEqual(part.rows, full.rows.slice(0, n), `${name} ${n}: rows`);
      assert.equal(part.edgesUnknown, undefined);
    }
  }
});

test("rowLegs gives the legs the server's pethMoveRow gives, a liquidation keyed apart", () => {
  const [odd, twoZaps, morpho, send, liq] = extraRows();
  const strip = (r) => rowLegs(r, CTX).legs.filter((l) => l.raw > 0n);
  assert.deepEqual(strip(liq), [
    { kind: "cdp", dir: "out", token: "peth", measure: "line", effect: "exit", liquidated: true, raw: BigInt(E(4)) },
  ]);
  assert.deepEqual(strip(send), [
    { kind: "cdp", dir: "out", token: "peth", measure: "line", effect: "exit", raw: BigInt(E(1)) },
  ]);
  assert.ok(!("liquidated" in strip(send)[0]), "the key is left out on every other leg");
  assert.deepEqual(strip(morpho)[0].effect, "not_decoded");
  assert.equal(strip(morpho)[0].raw, BigInt("123456789012345678901234567"));
  // Two zaps: both legs, each with its counts_eth; the row's ETH in is the
  // counted leg, so no eth_rest is left.
  const z = strip(twoZaps);
  assert.deepEqual(
    z.filter((l) => l.measure === "eth_leg").map((l) => [l.counts_eth, l.raw]),
    [
      [true, BigInt(E(5))],
      [false, BigInt(E(7))],
    ],
  );
  assert.equal(z.filter((l) => l.measure === "eth_rest").length, 0);
  assert.deepEqual(
    strip(odd).map((l) => l.token),
    ["lp_tripool", "0x000000000000000000000000000000000000dead"],
  );
  assert.deepEqual(legsToFlows(rowLegs(odd, CTX).legs, CTX), []);
  // A transfer row: no kinds, `transfer` set, its lines at "transfer".
  const t = S2("map-c513").rows.find((r) => r.kind === "contract_receive");
  const tl = rowLegs(t, CTX);
  assert.deepEqual([tl.kinds, tl.transfer, tl.legs[0].kind], [[], true, "transfer"]);
});

test("place_index, where sent, places a line; without it the adapter's rule does", () => {
  // Made up: a row at the curve and the zap whose pETH line the server
  // places at the curve, against the adapter's pick (the zap router's line
  // to the zap).
  const d = S2("map-c513");
  const buy = d.rows.find((r) => r.tx_hash.startsWith("0x37b5fcbb"));
  const curveAt = "0x0000000000000000000000000000000000c0ffee";
  const places = [buy.places[0], { kind: "curve", address: curveAt }];
  const row = { ...buy, places, eth_in_raw: E(50), curve_fee_raw: "0" };
  const line = (r) => rowLegs(r, CTX).legs.find((l) => l.measure === "line");
  assert.equal(line(row).kind, "zap");
  const indexed = { ...row, lines: row.lines.map((l) => ({ ...l, place_index: l.effect === "eth_leg" ? 0 : 1 })) };
  assert.equal(line(indexed).kind, "curve");
  // A null index places the line nowhere.
  const none = { ...row, lines: row.lines.map((l) => ({ ...l, place_index: null })) };
  assert.equal(line(none), undefined);
});

test("the server's moves (3acfdacb): each arrow's amounts, rows, first and last, and its receipt", () => {
  const { moves } = fx("moves-3acfdacb");
  const d = { ...S2("map-c513"), rows: [], total_rows: 8, moves };
  const f = buildPethMapFill(d, CTX);
  assert.equal(f.totals, "ledger");
  const sums = (from, to) => {
    const e = f.edges[pmEdge(from, to)];
    return e ? Object.fromEntries(e.amounts.map((a) => [a.asset, a.raw])) : null;
  };
  assert.deepEqual(sums(PM.eth, PM.zap), { WETH: "700" });
  assert.deepEqual(sums(PM.zap, MAP_HOLDER), { pETH: "500" });
  assert.deepEqual(sums(PM.outside, MAP_HOLDER), { pETH: "3000" });
  // The liquidation draws nothing; the wallet send at the CDP draws.
  assert.deepEqual(sums(MAP_HOLDER, PM.cdp), { pETH: E(4) });
  assert.equal(f.edges[pmEdge(MAP_HOLDER, PM.cdp)].rowCount, 1);
  assert.equal(f.nodes[PM.cdp].rowCount, 2, "both rows count at the CDPs' box");
  // Morpho Blue's undecoded vpETH draws on its arrow, its raw past 2^53 exact.
  const m = f.edges[pmEdge(MAP_HOLDER, PM.morpho)];
  assert.deepEqual(sums(MAP_HOLDER, PM.morpho), { vpETH: "123456789012345678901234567" });
  assert.ok(BigInt(m.amounts[0].raw) > BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(mapExact(m.amounts[0]), "123456789.012345678901234567");
  assert.equal(m.rowCount, 2);
  // Rows and ends from the groups; no row is read, so each end links to its
  // event's page.
  const out = f.edges[pmEdge(PM.outside, MAP_HOLDER)];
  assert.equal(out.rowCount, 3);
  assert.deepEqual(out.first, { at: 1793000000, id: hash("0b"), later: true });
  assert.deepEqual(m.first, { at: 1793000072, id: hash("0f"), later: true });
  assert.deepEqual(m.last, { at: 1793000096, id: hash("10"), later: true });
  // The receipt: summed over all of the arrow's transactions, its source the
  // moves' block.
  assert.match(
    out.receipt.summary,
    / — the amounts this address moved along this arrow, summed over all 3 transactions\.$/,
  );
  assert.match(f.edges[pmEdge(PM.eth, PM.zap)].receipt.summary, /, summed over 1 transaction\.$/);
  for (const e of Object.values(f.edges)) {
    assert.match(e.receipt.via, /^GET \/api\/polaris\/peth\/<address> · \S/);
    assert.doesNotMatch(e.receipt.via, /all transactions/);
    assert.equal(e.receipt.formula, "Σ amount over this arrow's transactions");
    assert.deepEqual(e.receipt.source, { block: "12000009" });
    assert.equal(e.receipt.rows, e.rowCount);
    assert.ok(!e.receipt.summary.includes("block"), "the block is the source's");
  }
  // The "in" line of a box takes the same receipt's words.
  const cdpIn = f.nodes[PM.cdp].lines.find((l) => l.label === "in");
  assert.match(cdpIn.receipt.summary, /put into it, summed over 1 transaction\.$/);
});

test("an uncounted ETH leg draws outside ETH in and a counted one is counted once", () => {
  const leg = (counts_eth, raw, zap_token) => ({
    kind: "zap",
    dir: "out",
    token: CTX.weth.address,
    measure: "eth_leg",
    counts_eth,
    ...(zap_token === undefined ? {} : { zap_token }),
    raw,
  });
  const end = { tx_hash: hash("a"), block_number: "1", block_timestamp: "1" };
  const group = (legs, rows = 1) => ({ kinds: ["zap"], transfer: false, rows, first: end, last: end, legs });
  const moves = {
    block: "9",
    groups: [
      group([
        leg(true, E(5), "peth"),
        leg(false, E(7), "vpeth"),
        {
          ...leg(undefined, E(9)),
          measure: "line",
          token: "vpeth",
          dir: "in",
          effect: "acquisition",
          counts_eth: undefined,
        },
      ]),
      group(
        [
          leg(false, E(2), "vpeth"),
          { kind: "zap", dir: "in", token: "vpeth", measure: "line", effect: "acquisition", raw: E(1) },
        ],
        4,
      ),
    ],
  };
  const f = buildPethMapFill({ ...S2("map-c513"), rows: [], total_rows: 5, moves }, CTX);
  const e = f.edges[pmEdge(PM.eth, PM.zap)];
  // The counted 5 and the uncounted 7 and 2, each once (Miles, 29 Nov 2026).
  assert.deepEqual(
    e.amounts.map((a) => a.raw),
    [E(14)],
  );
  assert.equal(e.rowCount, 5);
  assert.match(e.receipt.summary, /zaps into vpETH or svpETH, which ETH in does not count\.$/);
  assert.equal(f.edges[pmEdge(PM.zap, MAP_HOLDER)].rowCount, 5);
  // The same in legsToFlows: a leg marked false draws outside ETH in where
  // its zap_token is vpETH, and nothing without the field, even beside a zap
  // line into vpETH; an unmarked one draws nothing.
  const one = { edgeId: pmEdge(PM.eth, PM.zap), place: "zap", token: CTX.weth, raw: BigInt(E(1)) };
  const vpIn = { kind: "zap", dir: "in", token: "vpeth", measure: "line", effect: "acquisition", raw: BigInt(E(1)) };
  const eth = (legs) => legsToFlows(legs, CTX).filter((f) => f.edgeId === one.edgeId);
  assert.deepEqual(eth([leg(false, BigInt(E(1)), "vpeth"), vpIn]), [{ ...one, outside: true }]);
  assert.deepEqual(eth([leg(false, BigInt(E(1)), "vpeth")]), [{ ...one, outside: true }]);
  assert.deepEqual(eth([leg(false, BigInt(E(1))), vpIn]), []);
  assert.deepEqual(eth([leg(undefined, BigInt(E(1))), vpIn]), []);
  assert.deepEqual(eth([leg(true, BigInt(E(1)))]), [one]);
});

test("the legs no arrow draws: a liquidation, an LP token, an unnamed token; Morpho's undecoded vpETH draws", () => {
  const L = (over) => ({
    kind: "cdp",
    dir: "out",
    token: "peth",
    measure: "line",
    effect: "exit",
    raw: BigInt(E(1)),
    ...over,
  });
  assert.equal(pethLegLiquidated(L({ liquidated: true })), true);
  assert.equal(pethLegLiquidated(L({})), false);
  assert.deepEqual(legsToFlows([L({ liquidated: true })], CTX), []);
  // A CDP exit that is no liquidation draws.
  assert.deepEqual(
    legsToFlows([L({})], CTX).map((x) => x.edgeId),
    [pmEdge(MAP_HOLDER, PM.cdp)],
  );
  assert.deepEqual(
    legsToFlows([L({ token: "lp_tripool" }), L({ token: "0x000000000000000000000000000000000000dead" })], CTX),
    [],
  );
  const morpho = legsToFlows([L({ kind: "morpho", token: "vpeth", effect: "not_decoded" })], CTX);
  assert.deepEqual(
    morpho.map((x) => [x.edgeId, x.token.symbol, x.raw]),
    [[pmEdge(MAP_HOLDER, PM.morpho), "vpETH", BigInt(E(1))]],
  );
  // A leg of zero or less draws nothing.
  assert.deepEqual(legsToFlows([L({ raw: 0n })], CTX), []);
});

test("moves are read only on a shape-2 ok answer whose places are served", () => {
  const d = S2("map-c513");
  const moves = movesOf(d);
  const part = { ...d, rows: d.rows.slice(0, 2) };
  const plain = buildPethMapFill(part, CTX);
  // On the older shape the moves are not read: the fill is the partial read's.
  const s1 = { ...part, shape: undefined };
  assert.deepEqual(buildPethMapFill({ ...s1, moves }, CTX), buildPethMapFill(s1, CTX));
  for (const status of ["incomplete", "too_heavy"]) {
    const f = buildPethMapFill({ ...part, status, moves }, CTX);
    assert.equal(f.edgesUnknown, true, status);
    assert.equal(f.totals, undefined, status);
  }
  // Without moves the partial read states counts and no amounts, as before.
  assert.equal(plain.totals, undefined);
  assert.ok(Object.values(plain.edges).every((e) => e.amounts.length === 0));
});

test("under server totals mergeFillRows adds rows to select and highlight and changes no edge", () => {
  const d = S2("map-c513");
  const moves = movesOf(d);
  const f = buildPethMapFill({ ...d, rows: d.rows.slice(0, 1), moves }, CTX);
  const older = d.rows.slice(1).map((r) => pethMapFillRow(r, CTX, 2));
  // A made-up older row naming an arrow the fill does not have.
  const stray = { id: hash("9"), edgeIds: [pmEdge(MAP_HOLDER, PM.loan)], at: 1, assets: {} };
  const m = mergeFillRows(f, [...older, stray], pethMapNewEdge(CTX, null));
  assert.equal(m.edges, f.edges, "the same edges");
  assert.equal(m.edges[pmEdge(MAP_HOLDER, PM.loan)], undefined);
  assert.equal(m.totals, "ledger");
  assert.equal(m.rows.length, d.rows.length + 1);
  assert.ok(m.rows.slice(1).every((r) => r.later === true));
  assert.deepEqual(m.counted, { rows: d.rows.length + 1, total: d.rows.length });
  assert.ok(
    Object.values(m.edges).some((e) => e.amounts.length > 0),
    "the amounts stay",
  );
  assert.equal(mapUnusedWords(f), "Not used by this address");
  // Rows already held are not added twice.
  assert.equal(mergeFillRows(m, older, pethMapNewEdge(CTX, null)), m);
});

test("under server totals ?map= keeps an arrow only older rows use waiting, from the first read", () => {
  const d = S2("map-c513");
  const moves = movesOf(d);
  const f = buildPethMapFill({ ...d, rows: d.rows.slice(0, 1), moves }, CTX);
  const newest = pethMapFillRow(d.rows[0], CTX, 2).edgeIds;
  const stake = pmEdge(MAP_HOLDER, PM.svpeth);
  assert.ok(f.edges[stake], "the arrow stands from the first read");
  assert.ok(!newest.includes(stake));
  const raw = `${newest[0]},${stake},${pmEdge(MAP_HOLDER, PM.loan)}`;
  assert.deepEqual(mapEdgesFromParam(raw, f), [newest[0]]);
  assert.deepEqual(mapEdgesWaiting(raw, POLARIS_MAP_LAYOUT, f), [stake]);
  assert.deepEqual(mapSplitEdges([stake, newest[0]], f), { now: [newest[0]], wait: [stake] });
  assert.deepEqual(mapSettleWaiting([stake], f), { join: [], wait: [stake], unused: [] });
  const m = mergeFillRows(
    f,
    d.rows.slice(1).map((r) => pethMapFillRow(r, CTX, 2)),
    pethMapNewEdge(CTX, null),
  );
  assert.deepEqual(mapSettleWaiting([stake], m), { join: [stake], wait: [], unused: [] });
  assert.deepEqual(mapSplitEdges([stake], m), { now: [stake], wait: [] });
  // Read in full, nothing waits.
  const all = buildPethMapFill({ ...d, moves }, CTX);
  assert.deepEqual(mapEdgesWaiting(raw, POLARIS_MAP_LAYOUT, all), []);
});

test("the explanation over moves and the newest row says what it says over every row", () => {
  // Its times link to the event's page where the row is not read yet, and
  // its receipts name the moves; the words and figures are the same.
  const plain = (x) =>
    JSON.parse(JSON.stringify(x, (k, v) => (k === "receipt" || k === "later" || k === "href" ? undefined : v)));
  for (const name of ["map-38d7", "map-c513"]) {
    const d = S2(name);
    const moves = movesOf(d);
    const full = pethMapExplanation(buildPethMapFill(d, CTX), XC);
    const part = pethMapExplanation(buildPethMapFill({ ...d, rows: d.rows.slice(0, 1), moves }, CTX), XC);
    assert.deepEqual(plain(part), plain(full), name);
    assert.ok(!JSON.stringify(part).includes("These steps cover the newest"), name);
  }
  // The vpETH zap, a row the partial read does not hold, is named in the zap
  // buy from the groups.
  const d = S2("map-c513");
  const part = buildPethMapFill({ ...d, rows: d.rows.slice(0, 1), moves: movesOf(d) }, CTX);
  assert.ok(!part.rows.some((r) => r.id.startsWith("0x27f53feb")));
  const text = JSON.stringify(pethMapExplanation(part, XC));
  assert.match(text, /" through the zap router"," for ",\{"list":\["pETH","fpETH","vpETH"\]\},"\."/);
});

test("the server's code (6cfa42d4) groups the fixture rows as rowLegs and the test-local grouping do", () => {
  // moves-server-6cfa42d4.json: groupMoves(pethMoveRow(…)) run over each
  // shape-2 fixture's rows (its _note says how).
  const server = fx("moves-server-6cfa42d4");
  for (const name of ["map-38d7", "map-c513"]) {
    const d = S2(name);
    assert.deepEqual(movesOf(d), server[name], name);
    const full = buildPethMapFill(d, CTX);
    for (let n = 1; n <= d.rows.length; n++) {
      const part = buildPethMapFill({ ...d, rows: d.rows.slice(0, n), moves: server[name] }, CTX);
      assert.deepEqual(figures(part), figures(full), `${name}: the newest ${n}, the server's moves`);
    }
  }
});

test("two groups' first rows in one block: the arrow's first is the one the server lists first", () => {
  // Made up: two groups on the arrow into the CDPs, their first rows in one
  // block. The server lists groups in the chain order of their first rows,
  // so the first listed holds the older; the newest group first or last in
  // the sort, the arrow's first is that one, as a full read's would be.
  const end = (c, block) => ({
    tx_hash: hash(c),
    block_number: String(block),
    block_timestamp: String(1793000000 + block * 12),
  });
  const leg = { kind: "cdp", dir: "out", token: "peth", measure: "line", effect: "change_of_place", raw: E(1) };
  const group = (first, last) => ({ kinds: ["cdp"], transfer: false, rows: 2, first, last, legs: [leg] });
  const into = pmEdge(MAP_HOLDER, PM.cdp);
  const fill = (groups) =>
    buildPethMapFill({ ...S2("map-38d7"), rows: [], total_rows: 4, moves: { block: "99", groups } }, CTX).edges[into];
  for (const [olderLast, newerLast] of [
    [9, 7],
    [7, 9],
  ]) {
    const e = fill([group(end("a", 5), end("b", olderLast)), group(end("c", 5), end("d", newerLast))]);
    assert.equal(e.first.id, hash("a"), `lasts at ${olderLast} and ${newerLast}`);
    assert.equal(e.last.id, hash(olderLast > newerLast ? "b" : "d"));
    assert.equal(e.rowCount, 4);
  }
  // Two last rows in one block: the group the server lists later counts as
  // the later.
  const tie = fill([group(end("a", 5), end("b", 9)), group(end("c", 6), end("d", 9))]);
  assert.equal(tie.last.id, hash("d"));
});

test("moves that are not well formed are not read: the fill sums the rows read", () => {
  const d = S2("map-c513");
  const part = { ...d, rows: d.rows.slice(0, 2) };
  const perRow = buildPethMapFill(part, CTX);
  const good = movesOf(d);
  const withLeg = (raw) => ({
    ...good,
    groups: good.groups.map((g, i) =>
      i === 0 ? { ...g, legs: g.legs.map((l, j) => (j === 0 ? { ...l, raw } : l)) } : g,
    ),
  });
  const withBlock = (block_number) => ({
    ...good,
    groups: good.groups.map((g, i) => (i === 1 ? { ...g, last: { ...g.last, block_number } } : g)),
  });
  const bad = {
    "no groups": { block: good.block },
    "groups not an array": { block: good.block, groups: {} },
    'raw "abc"': withLeg("abc"),
    'raw "1e18"': withLeg("1e18"),
    "raw a number": withLeg(1),
    'block_number "0x10"': withBlock("0x10"),
    "block_number missing": withBlock(undefined),
    "block_number a number": withBlock(12229120),
    'dir "sideways"': {
      ...good,
      groups: good.groups.map((g, i) => (i === 0 ? { ...g, legs: g.legs.map((l) => ({ ...l, dir: "sideways" })) } : g)),
    },
    "dir missing": {
      ...good,
      groups: good.groups.map((g, i) => (i === 0 ? { ...g, legs: g.legs.map(({ dir, ...l }) => l) } : g)),
    },
    "block a number": { ...good, block: 12229120 },
    'block "0x10"': { ...good, block: "0x10" },
    "block missing": { groups: good.groups },
    "no legs": { ...good, groups: [{ ...good.groups[0], legs: undefined }] },
    "rows not an integer": { ...good, groups: [{ ...good.groups[0], rows: "3" }] },
    "a null group": { ...good, groups: [null] },
    "tx_hash a number": {
      ...good,
      groups: good.groups.map((g, i) => (i === 0 ? { ...g, first: { ...g.first, tx_hash: 1 } } : g)),
    },
    "kind a number": {
      ...good,
      groups: good.groups.map((g, i) => (i === 0 ? { ...g, legs: g.legs.map((l) => ({ ...l, kind: 1 })) } : g)),
    },
    "token a number": {
      ...good,
      groups: good.groups.map((g, i) => (i === 0 ? { ...g, legs: g.legs.map((l) => ({ ...l, token: 1 })) } : g)),
    },
  };
  for (const [name, moves] of Object.entries(bad)) {
    assert.equal(parseMoves(moves), null, name);
    assert.deepEqual(buildPethMapFill({ ...part, moves }, CTX), perRow, name);
  }
  assert.equal(parseMoves(good), good);
  assert.equal(parseMoves({ ...good, block: null }) != null, true, "a null block passes");
  // The server's moves pass: their blocks and block numbers are strings.
  for (const m of Object.values(fx("moves-server-6cfa42d4")).filter((x) => typeof x === "object"))
    assert.notEqual(parseMoves(m), null);
  assert.notEqual(parseMoves(fx("moves-3acfdacb").moves), null);
  assert.equal(parseMoves(null), null);
  assert.equal(buildPethMapFill({ ...part, moves: good }, CTX).totals, "ledger");
});
