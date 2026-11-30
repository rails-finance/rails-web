// lib/polaris/peth-map-fill.ts, peth-map-explanation.ts and peth-ledger.ts
// over svpETH lines (token "svpeth"), as rails-server wt/881-svpeth b1d37db3
// sends them on shape 2: shares minted on a stake (svpeth_shares_in) or burned
// (svpeth_shares_out) at the svpETH vault, pETH staked with shares minted
// (svpeth_stake), a zap delivering svpETH (zap_in) and one paying it (zap_out)
// at the zap, and svpETH with Morpho Blue (morpho_svpeth_not_decoded). The
// made-up rows are built from map-c513's stake and vpETH zap rows the way the
// server's tests build theirs; fixtures/polaris-peth/svpeth-6cfa42d4.json is
// the server's output for its synthetic cases (gen-svpeth-6cfa42d4.mjs).
// Checks the arrows on the per-row path and the moves path, their parity, the
// drawer's words and the row's labels and bullets; and, last, a zap's ETH
// that the figures do not count, drawn on the ETH arrows (Miles, 29 Nov 2026).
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

const { buildPethMapFill, legsToFlows, pethMapFillRow, rowLegs } = await import("../../lib/polaris/peth-map-fill.ts");
const { pethMapExplanation } = await import("../../lib/polaris/peth-map-explanation.ts");
const { PM, pmEdge } = await import("../../lib/polaris/peth-map-layout.ts");
const { MAP_HOLDER, mapExact, mapPartText } = await import("../../lib/shared/protocol-map/types.ts");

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
  },
  marketSymbol: { usdp: "USDp", goldp: "GOLDp" },
  venueLabel: { venue_curve_tripool: "Curve pool" },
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
  eventHref: (id, later) => (later ? `/x/event/${id}` : `/x?at=${id}`),
  edgesHref: (ids) => `/x?map=${ids.join(",")}`,
  marketOrder: ["USDp", "GOLDp"],
};

const E = (n) => `${n}000000000000000000`;
const ZERO = "0x0000000000000000000000000000000000000000";
const ZAP = "0xd09416d328dfaa07a422a1df233d1d968b80fbf8";
const VAULT = CTX.svpeth.address;

const base = fx("map-c513.shape2-synthetic");
const stakeRow = base.rows.find((r) => r.tx_hash.startsWith("0xa4b9e976"));
const zapRow = base.rows.find((r) => r.tx_hash.startsWith("0x27f53feb"));

const line = (over) => ({
  counterparty_code_size: null,
  log_index: 1,
  ...over,
});
const at = (n) => ({
  tx_hash: `0x${n.toString(16).padStart(64, "0")}`,
  block_number: String(12_000_000 + n),
  block_timestamp: String(1_787_100_000 + n * 600),
});
const vault = { kind: "svpeth", address: VAULT };
const zap = { kind: "zap", address: ZAP };
const sharesIn = (raw) =>
  line({
    rule: "svpeth_shares_in",
    effect: "change_of_place",
    token: "svpeth",
    direction: "in",
    amount_raw: raw,
    counterparty: ZERO,
    counterparty_role: "zero",
    place_index: 0,
  });

/** A stake: `paid` ("vpeth" or "peth") to the vault, shares minted back. */
const stake = (n, paid, raw, shares) => ({
  ...stakeRow,
  ...at(n),
  kind: "svpeth_stake",
  effect: "change_of_place",
  lines: [
    line({
      rule: "svpeth_stake",
      effect: "change_of_place",
      token: paid,
      direction: "out",
      amount_raw: raw,
      counterparty: VAULT,
      counterparty_role: "svp_token",
      place_index: 0,
    }),
    sharesIn(shares),
  ],
  place: vault,
  places: [vault],
});
/** Shares burned with no zap. */
const burn = (n, raw) => ({
  ...stakeRow,
  ...at(n),
  kind: "svpeth_shares_out",
  effect: "change_of_place",
  lines: [
    line({
      rule: "svpeth_shares_out",
      effect: "change_of_place",
      token: "svpeth",
      direction: "out",
      amount_raw: raw,
      counterparty: ZERO,
      counterparty_role: "zero",
      place_index: 0,
    }),
  ],
  place: vault,
  places: [vault],
});
/** `zapToken`: the zap's other token, as rails-server 6cfa42d4 names it. */
const ethLeg = (dir, raw, counts, zapToken) =>
  line({
    rule: dir === "out" ? "zap_in" : "zap_out",
    effect: "eth_leg",
    token: CTX.weth.address,
    direction: dir,
    amount_raw: raw,
    counterparty: ZAP,
    counterparty_role: "zap_router",
    log_index: null,
    source: "multiswap",
    place_index: 0,
    ...(counts === undefined ? {} : { counts_eth: counts }),
    ...(zapToken === undefined ? {} : { zap_token: zapToken }),
  });
/** A zap from ETH into svpETH: the shares sent on by the router (or minted,
 *  from zero), the ETH leg the server marks uncounted, no ETH figure. */
const zapIn = (n, shares, paid, { minted = false, counts = false } = {}) => ({
  ...zapRow,
  ...at(n),
  kind: "zap_in",
  effect: "acquisition",
  eth_in_raw: "0",
  eth_out_raw: "0",
  curve_fee_raw: "0",
  // No curve trade of the zap router's (the base row's are c513's vpETH zap).
  zap_curve_reserve_in_raw: "0",
  zap_curve_bc_token_out_raw: "0",
  zap_curve_bc_token_in_raw: "0",
  zap_curve_reserve_out_raw: "0",
  zap_curve_fee_raw: "0",
  lines: [
    line({
      rule: "zap_in",
      effect: "acquisition",
      token: "svpeth",
      direction: "in",
      amount_raw: shares,
      counterparty: minted ? ZERO : ZAP,
      counterparty_role: minted ? "zero" : "zap_router",
      place_index: 0,
    }),
    ethLeg("out", paid, counts, "svpeth"),
  ],
  zap: { token_in: CTX.weth.address, token_out: VAULT, amount_in: paid, amount_out: shares },
  place: zap,
  places: [zap],
});
/** A zap from pETH into svpETH: the pETH sold, the svpETH bought. */
const zapFromPeth = (n, peth, shares) => ({
  ...zapIn(n, shares, "0"),
  lines: [
    line({
      rule: "zap_out",
      effect: "sale",
      token: "peth",
      direction: "out",
      amount_raw: peth,
      counterparty: ZAP,
      counterparty_role: "zap_router",
      place_index: 0,
    }),
    line({
      rule: "zap_in",
      effect: "acquisition",
      token: "svpeth",
      direction: "in",
      amount_raw: shares,
      counterparty: ZAP,
      counterparty_role: "zap_router",
      place_index: 0,
    }),
  ],
  zap: { token_in: CTX.peth.address, token_out: VAULT, amount_in: peth, amount_out: shares },
});
/** A zap paying svpETH for ETH: the shares to the zap, its ETH leg uncounted. */
const zapOut = (n, shares, got) => ({
  ...zapIn(n, "0", "0"),
  kind: "zap_out",
  effect: "sale",
  lines: [
    line({
      rule: "zap_out",
      effect: "sale",
      token: "svpeth",
      direction: "out",
      amount_raw: shares,
      counterparty: ZAP,
      counterparty_role: "zap_router",
      place_index: 0,
    }),
    ethLeg("in", got, false, "svpeth"),
  ],
  zap: { token_in: VAULT, token_out: CTX.weth.address, amount_in: shares, amount_out: got },
});

/** Every svpETH case, newest first as the route sends rows. */
const svpRows = () => [
  zapOut(7, E(2), E(1)),
  zapFromPeth(6, E(4), E(3)),
  zapIn(5, E(9), E(1), { minted: true }),
  zapIn(4, E(8), E(1)),
  burn(3, E(5)),
  stake(2, "peth", E(6), E(6)),
  stake(1, "vpeth", E(20), E(19)),
];
const answer = (rows) => ({ ...base, rows, total_rows: rows.length, place_counts: undefined, moves: undefined });

const edgeSums = (f) =>
  Object.fromEntries(
    Object.entries(f.edges).map(([id, e]) => [id, Object.fromEntries(e.amounts.map((a) => [a.asset, a.raw]))]),
  );
const flowsOf = (r) => legsToFlows(rowLegs(r, CTX).legs, CTX).map((f) => [f.edgeId, f.token?.symbol, String(f.raw)]);

const into = (n) => pmEdge(MAP_HOLDER, n);
const back = (n) => pmEdge(n, MAP_HOLDER);

test("a stake draws what was paid into the svpETH vault and the shares back, in vpETH or pETH", () => {
  assert.deepEqual(flowsOf(stake(1, "vpeth", E(20), E(19))), [
    [into(PM.svpeth), "vpETH", E(20)],
    [back(PM.svpeth), "svpETH", E(19)],
  ]);
  assert.deepEqual(flowsOf(stake(2, "peth", E(6), E(6))), [
    [into(PM.svpeth), "pETH", E(6)],
    [back(PM.svpeth), "svpETH", E(6)],
  ]);
  // Shares burned: svpETH into the vault.
  assert.deepEqual(flowsOf(burn(3, E(5))), [[into(PM.svpeth), "svpETH", E(5)]]);
  // The per-row path the timeline highlight reads.
  assert.deepEqual(pethMapFillRow(stake(1, "vpeth", E(20), E(19)), CTX, 2).assets, {
    [into(PM.svpeth)]: ["vpETH"],
    [back(PM.svpeth)]: ["svpETH"],
  });
});

test("a zap into svpETH from ETH: svpETH on the router's arrow back, and its uncounted ETH leg on the ETH arrow", () => {
  for (const minted of [false, true]) {
    const r = zapIn(4, E(8), E(1), { minted });
    const legs = rowLegs(r, CTX).legs.filter((l) => l.raw > 0n);
    assert.deepEqual(
      legs.map((l) => [l.kind, l.dir, l.token, l.measure, l.counts_eth]),
      [
        ["zap", "in", "svpeth", "line", undefined],
        ["zap", "out", CTX.weth.address, "eth_leg", false],
      ],
      `minted ${minted}`,
    );
    // The uncounted leg draws on ETH → zap (Miles, 29 Nov 2026).
    assert.deepEqual(
      flowsOf(r),
      [
        [back(PM.zap), "svpETH", E(8)],
        [pmEdge(PM.eth, PM.zap), "WETH", E(1)],
      ],
      `minted ${minted}`,
    );
  }
  // A server that marks no leg: the primary line is svpETH, so the leg does
  // not count and, unmarked, draws nothing.
  const marked = zapIn(4, E(8), E(1));
  const unmarked = { ...marked, lines: marked.lines.map(({ counts_eth, zap_token, ...l }) => l) };
  assert.deepEqual(flowsOf(unmarked), [[back(PM.zap), "svpETH", E(8)]]);
  // The ETH arrow of a fill with the zap: the leg once, outside the row's ETH
  // in (0), and its receipt says so.
  const f = buildPethMapFill(answer([zapIn(4, E(8), E(1))]), CTX);
  assert.deepEqual(edgeSums(f)[pmEdge(PM.eth, PM.zap)], { WETH: E(1) });
  assert.match(
    f.edges[pmEdge(PM.eth, PM.zap)].receipt.summary,
    /zaps into vpETH or svpETH, which ETH in does not count\.$/,
  );
  assert.equal(f.edges[pmEdge(PM.zap, PM.eth)], undefined);
});

test("a zap from pETH into svpETH, and a zap paying svpETH", () => {
  assert.deepEqual(flowsOf(zapFromPeth(6, E(4), E(3))), [
    [into(PM.zap), "pETH", E(4)],
    [back(PM.zap), "svpETH", E(3)],
  ]);
  assert.deepEqual(flowsOf(zapOut(7, E(2), E(1))), [
    [into(PM.zap), "svpETH", E(2)],
    [pmEdge(PM.zap, PM.eth), "WETH", E(1)],
  ]);
});

test("every svpETH case: the fill's arrows and boxes", () => {
  const f = buildPethMapFill(answer(svpRows()), CTX);
  const s = edgeSums(f);
  assert.deepEqual(s[into(PM.svpeth)], { vpETH: E(20), pETH: E(6), svpETH: E(5) });
  assert.deepEqual(s[back(PM.svpeth)], { svpETH: "25000000000000000000" });
  assert.deepEqual(s[back(PM.zap)], { svpETH: "20000000000000000000" });
  assert.deepEqual(s[into(PM.zap)], { pETH: E(4), svpETH: E(2) });
  // The two zaps from ETH and the zap to ETH, each leg once.
  assert.deepEqual(s[pmEdge(PM.eth, PM.zap)], { WETH: E(2) });
  assert.deepEqual(s[pmEdge(PM.zap, PM.eth)], { WETH: E(1) });
  assert.match(
    f.edges[pmEdge(PM.zap, PM.eth)].receipt.summary,
    /zaps out of vpETH or svpETH, which ETH out does not count\.$/,
  );
  assert.equal(f.nodes[PM.svpeth].rowCount, 3);
  assert.equal(f.nodes[PM.zap].rowCount, 4);
});

// The server's grouping (services/move-groups.ts), as the moves tests copy it:
// legs of one key summed within a row, sums of zero or less dropped, rows of
// one signature in one group.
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
const figures = (f) => ({
  edges: Object.fromEntries(
    Object.entries(f.edges).map(([id, e]) => [
      id,
      {
        amounts: e.amounts.map((a) => `${a.raw} ${a.asset}`).sort(),
        rowCount: e.rowCount,
        first: e.first ? [e.first.at, e.first.id] : null,
        last: e.last ? [e.last.at, e.last.id] : null,
      },
    ]),
  ),
  nodes: Object.fromEntries(Object.entries(f.nodes).map(([id, n]) => [id, n.rowCount ?? null])),
});

test("moves: the svpETH cases from the server's groups and the newest N rows equal the fill from every row", () => {
  // With the fixture's rows too, so the shares sit beside the other arrows.
  const rows = [...svpRows(), ...base.rows];
  const d = answer(rows);
  const moves = { block: d.ledger.scanned_to_block, groups: groupRows([...rows].reverse()) };
  assert.equal(
    moves.groups.reduce((s, g) => s + g.rows, 0),
    rows.length,
  );
  // The shares arrive as legs in token "svpeth", measure "line".
  const svp = moves.groups.flatMap((g) => g.legs).filter((l) => l.token === "svpeth");
  assert.ok(svp.length >= 4 && svp.every((l) => l.measure === "line"));
  const full = buildPethMapFill(d, CTX);
  for (let n = 1; n <= rows.length; n++) {
    const part = buildPethMapFill({ ...d, rows: rows.slice(0, n), moves }, CTX);
    assert.equal(part.totals, "ledger");
    assert.deepEqual(figures(part), figures(full), `the newest ${n}`);
    assert.deepEqual(part.rows, full.rows.slice(0, n), `${n}: rows`);
  }
  assert.deepEqual(edgeSums(full)[back(PM.svpeth)], { svpETH: "25000000000000000000" });
});

const text = (parts) => parts.map((p) => mapPartText(p, (a) => mapExact(a))).join("");
const story = (f) =>
  pethMapExplanation(f, XC)
    .tabs.find((t) => t.key === "explanation")
    .groups.filter((g) => !g.id.startsWith("now"))
    .flatMap((g) => g.bullets.map((b) => text(b.parts)));

test("the drawer tells the shares apart from what was staked, and names a zap into svpETH", () => {
  const one = story(buildPethMapFill(answer([stake(1, "vpeth", E(20), E(19))]), CTX));
  assert.ok(
    one.some((b) => /it staked 20 vpETH in the svpETH vault\.$/.test(b)),
    one.join(" | "),
  );
  assert.ok(
    one.some((b) => /it received 19 svpETH from the svpETH vault\.$/.test(b)),
    one.join(" | "),
  );
  assert.ok(!one.some((b) => /took .*svpETH|staked .*svpETH in/.test(b)), one.join(" | "));

  const all = story(buildPethMapFill(answer(svpRows()), CTX));
  const j = all.join(" | ");
  assert.ok(
    all.some((b) => /it staked 6 pETH with vpETH in the svpETH vault and redeemed 5 svpETH there\.$/.test(b)),
    j,
  );
  assert.ok(
    all.some((b) => /it received 25 svpETH from the svpETH vault\.$/.test(b)),
    j,
  );
  assert.ok(
    all.some((b) => /it paid 2 WETH through the zap router for svpETH\.$/.test(b)),
    j,
  );
  assert.ok(
    all.some((b) => /it sold 4 pETH with svpETH through the zap router\.$/.test(b)),
    j,
  );

  // Shares redeemed with nothing staked.
  const burnt = story(buildPethMapFill(answer([burn(3, E(5))]), CTX));
  assert.ok(
    burnt.some((b) => /it redeemed 5 svpETH at the svpETH vault\.$/.test(b)),
    burnt.join(" | "),
  );
  // A partial read, whose arrows carry no amounts, names the tokens from its rows.
  const d = answer([burn(3, E(5)), stake(1, "vpeth", E(20), E(19))]);
  const p = story(buildPethMapFill({ ...d, total_rows: 500 }, CTX));
  assert.ok(
    p.some((b) => /it staked tokens in the svpETH vault and redeemed svpETH there\.$/.test(b)),
    p.join(" | "),
  );
  assert.ok(
    p.some((b) => /it received svpETH from the svpETH vault\.$/.test(b)),
    p.join(" | "),
  );
});

test("an svpETH line named by the svp_token address draws as the key does", () => {
  // The address of svpETH in the Sepolia deployment (lib/polaris/asset-catalog.ts).
  assert.equal(CTX.svpeth.address, "0x7b118bd63bbe9023a2a509cecd48bc283d150539");
  const byAddress = (r) => ({ ...r, lines: r.lines.map((l) => (l.token === "svpeth" ? { ...l, token: VAULT } : l)) });
  for (const r of [stake(1, "vpeth", E(20), E(19)), burn(3, E(5)), zapIn(4, E(8), E(1)), zapOut(7, E(2), E(1))])
    assert.deepEqual(flowsOf(byAddress(r)), flowsOf(r), r.kind);
  // Upper case too, as a checksummed address would arrive.
  const upper = {
    ...burn(3, E(5)),
    lines: burn(3, E(5)).lines.map((l) => ({ ...l, token: VAULT.toUpperCase().replace("0X", "0x") })),
  };
  assert.deepEqual(flowsOf(upper), [[into(PM.svpeth), "svpETH", E(5)]]);
});

test("svpETH to and from Morpho Blue (morpho_svpeth_not_decoded) draws on the Morpho arrows as vpETH does", () => {
  const morphoAt = "0x00000000000000000000000000000000000b1e00";
  const morpho = (n, token, dir, raw) => ({
    ...stakeRow,
    ...at(n),
    kind: `morpho_${token}_not_decoded`,
    effect: "not_decoded",
    lines: [
      line({
        rule: `morpho_${token}_not_decoded`,
        effect: "not_decoded",
        token,
        direction: dir,
        amount_raw: raw,
        counterparty: morphoAt,
        counterparty_role: "morpho_blue",
        place_index: 0,
      }),
    ],
    place: { kind: "morpho", address: morphoAt },
    places: [{ kind: "morpho", address: morphoAt }],
  });
  for (const dir of ["out", "in"]) {
    const edge = dir === "out" ? into(PM.morpho) : back(PM.morpho);
    assert.deepEqual(flowsOf(morpho(8, "vpeth", dir, E(3))), [[edge, "vpETH", E(3)]], `vpETH ${dir}`);
    assert.deepEqual(flowsOf(morpho(8, "svpeth", dir, E(3))), [[edge, "svpETH", E(3)]], `svpETH ${dir}`);
  }
  const rows = [morpho(9, "svpeth", "in", E(1)), morpho(8, "svpeth", "out", E(3)), morpho(7, "vpeth", "out", E(2))];
  const f = buildPethMapFill(answer(rows), CTX);
  assert.deepEqual(edgeSums(f)[into(PM.morpho)], { svpETH: E(3), vpETH: E(2) });
  assert.deepEqual(edgeSums(f)[back(PM.morpho)], { svpETH: E(1) });
  // And from the server's groups.
  const moves = { block: base.ledger.scanned_to_block, groups: groupRows([...rows].reverse()) };
  assert.deepEqual(figures(buildPethMapFill({ ...answer(rows), rows: rows.slice(0, 1), moves }, CTX)), figures(f));
});

// ── The server's output (rails-server 6cfa42d4, generated) ──

const SRV = fx("svpeth-6cfa42d4");
const serverLegs = (g) => g.legs.map(({ raw, ...f }) => `${legKey(f)} ${raw}`).sort();

test("the server's svpETH rows: the web's legs are the server's, and the arrows it draws", () => {
  // Every svpETH line the server sends names the token "svpeth".
  const tokens = SRV.cases.flatMap((c) => c.rows.flatMap((r) => r.lines.map((l) => l.token)));
  assert.ok(!tokens.includes(SRV.deployment.svp_token), "no line names svpETH by address");
  assert.ok(tokens.filter((t) => t === "svpeth").length >= 9);
  const arrows = {};
  for (const c of SRV.cases) {
    // The web's grouping of the server's rows is the server's grouping.
    const mine = groupRows([...c.rows].reverse());
    assert.equal(mine.length, c.moves.groups.length, c.label);
    mine.forEach((g, i) => {
      const s = c.moves.groups[i];
      assert.deepEqual([g.kinds, g.transfer, g.rows], [s.kinds, s.transfer, s.rows], c.label);
      assert.deepEqual(serverLegs(g), serverLegs(s), `${c.label}: legs`);
    });
    const d = { ...answer(c.rows), address: c.address };
    const full = buildPethMapFill(d, CTX);
    const fromMoves = buildPethMapFill({ ...d, rows: c.rows.slice(0, 1), moves: c.moves }, CTX);
    assert.deepEqual(figures(fromMoves).edges, figures(full).edges, `${c.label}: moves`);
    arrows[c.label] = Object.fromEntries(
      Object.entries(edgeSums(full)).map(([id, a]) => [id, Object.keys(a).sort().join(",")]),
    );
  }
  const svpIn = into(PM.svpeth);
  const svpBack = back(PM.svpeth);
  assert.deepEqual(arrows["stake vpETH"], { [svpIn]: "vpETH", [svpBack]: "svpETH" });
  assert.deepEqual(arrows["stake pETH"], { [svpIn]: "pETH", [svpBack]: "svpETH" });
  assert.deepEqual(arrows["shares burned"], { [svpIn]: "svpETH" });
  // A zap into svpETH from ETH: no ETH figure, its ETH on the ETH arrow.
  assert.deepEqual(arrows["zap ETH into svpETH, router"], {
    [back(PM.zap)]: "svpETH",
    [pmEdge(PM.eth, PM.zap)]: "WETH",
  });
  assert.deepEqual(arrows["zap ETH into svpETH, minted"], {
    [back(PM.zap)]: "svpETH",
    [pmEdge(PM.eth, PM.zap)]: "WETH",
  });
  // The fixture's transaction holds a curve trade, so its fee is drawn too.
  assert.deepEqual(arrows["zap pETH into svpETH"], {
    [into(PM.zap)]: "pETH",
    [back(PM.zap)]: "svpETH",
    [pmEdge(PM.zap, PM.curve)]: "",
    [pmEdge(PM.curve, PM.fee)]: "pETH",
  });
  assert.deepEqual(arrows["zap svpETH into ETH"], { [into(PM.zap)]: "svpETH", [pmEdge(PM.zap, PM.eth)]: "WETH" });
  assert.deepEqual(arrows["svpETH to Morpho Blue"], { [into(PM.morpho)]: "svpETH" });
  assert.deepEqual(arrows["svpETH from Morpho Blue"], { [back(PM.morpho)]: "svpETH" });
});

// ── The row's labels and bullets (lib/polaris/peth-ledger.ts) ──

const { PETH_ACTION_LEGS, pethKindLabel, pethLineToken, pethRowBullets, pethRowEffect } = await import(
  "../../lib/polaris/peth-ledger.ts"
);
const NAMES = {
  peth: CTX.peth,
  fpeth: CTX.fpeth,
  vpeth: CTX.vpeth,
  svpeth: CTX.svpeth,
  weth: CTX.weth,
  others: CTX.others,
};

test("svpETH kinds have labels, and Morpho's svpETH kind sits under Not decoded", () => {
  assert.equal(pethKindLabel("svpeth_shares_in"), "svpETH minted");
  assert.equal(pethKindLabel("svpeth_shares_out"), "svpETH redeemed");
  assert.equal(pethKindLabel("morpho_svpeth_not_decoded"), "Morpho Blue market (svpETH, not decoded)");
  assert.equal(pethRowEffect({ kind: "morpho_svpeth_not_decoded", effect: "not_decoded" }), "not_decoded");
  assert.deepEqual(
    PETH_ACTION_LEGS["peth.not_decoded"].map((l) => l.key),
    ["peth.not_decoded.morpho_vpeth_not_decoded", "peth.not_decoded.morpho_svpeth_not_decoded"],
  );
});

test("a Morpho Blue move's bullet names its token", () => {
  const rowOf = (label) => SRV.cases.find((c) => c.label === label).rows[0];
  assert.deepEqual(pethRowBullets(rowOf("svpETH to Morpho Blue"), NAMES), [
    "This svpETH move is in no ETH figure or valuation.",
  ]);
  const vp = { ...rowOf("svpETH from Morpho Blue"), kind: "morpho_vpeth_not_decoded" };
  vp.lines = vp.lines.map((l) => ({ ...l, rule: "morpho_vpeth_not_decoded", token: "vpeth" }));
  assert.deepEqual(pethRowBullets(vp, NAMES), ["This vpETH move is in no ETH figure or valuation."]);
});

test("pethLineToken names svpETH by its key and by the svp_token address", () => {
  assert.deepEqual(pethLineToken("svpeth", NAMES, {}), CTX.svpeth);
  assert.deepEqual(pethLineToken(CTX.svpeth.address, NAMES, {}), CTX.svpeth);
  assert.deepEqual(pethLineToken(CTX.svpeth.address.toUpperCase().replace("0X", "0x"), NAMES, {}), CTX.svpeth);
});

test("a zap selling pETH for svpETH or vpETH names it, per row and from moves", () => {
  const one = [zapFromPeth(6, E(4), E(3))];
  const vp = {
    ...zapFromPeth(6, E(4), E(3)),
    lines: zapFromPeth(6, E(4), E(3)).lines.map((l) => (l.token === "svpeth" ? { ...l, token: "vpeth" } : l)),
  };
  for (const [rows, want] of [
    [one, "it sold 4 pETH through the zap router for svpETH."],
    [[vp], "it sold 4 pETH through the zap router for vpETH."],
  ]) {
    const d = answer(rows);
    const full = story(buildPethMapFill(d, CTX));
    assert.equal(full.length, 1, full.join(" | "));
    assert.ok(full[0].endsWith(want), full[0]);
    const moves = { block: base.ledger.scanned_to_block, groups: groupRows([...rows].reverse()) };
    const fromMoves = story(buildPethMapFill({ ...d, total_rows: 40, moves }, CTX));
    assert.deepEqual(fromMoves, full);
  }
  // A zap paying svpETH for ETH names nothing after it.
  const out = story(buildPethMapFill(answer([zapOut(7, E(2), E(1))]), CTX));
  assert.ok(
    out.some((b) => b.endsWith("it sold 2 svpETH through the zap router.")),
    out.join(" | "),
  );
});

test("a sale into the zap router names no token back unless every sale got only vpETH or svpETH", () => {
  // Older shape: an fpETH → ETH zap whose router change in vpETH came back.
  const old = {
    ...zapRow,
    ...at(10),
    kind: "zap_out",
    effect: "sale",
    eth_in_raw: "0",
    eth_out_raw: E(1),
    curve_fee_raw: "0",
    lines: [
      line({
        rule: "zap_out",
        effect: "sale",
        token: "fpeth",
        direction: "out",
        amount_raw: E(2),
        counterparty: ZAP,
        counterparty_role: "zap_router",
      }),
      line({
        rule: "zap_out",
        effect: "acquisition",
        token: "vpeth",
        direction: "in",
        amount_raw: E(1),
        counterparty: ZAP,
        counterparty_role: "zap_router",
      }),
    ],
    zap: { token_in: CTX.fpeth.address, token_out: CTX.weth.address, amount_in: E(2), amount_out: E(1) },
    place: zap,
    places: [zap],
  };
  const f = buildPethMapFill({ ...answer([old]), shape: undefined }, CTX);
  assert.ok(f.edges[pmEdge(PM.zap, PM.eth)], "the sale's ETH arrow");
  // The vpETH is the router's change (the zap delivered ETH): it draws on
  // the arrow back and names no asset of the row.
  assert.deepEqual(edgeSums(f)[back(PM.zap)], { vpETH: E(1) });
  assert.deepEqual(f.rows[0].assets[back(PM.zap)], []);
  const t = story(f);
  assert.ok(
    t.some((b) => b.endsWith("it sold 2 fpETH through the zap router.")),
    t.join(" | "),
  );
  assert.ok(!t.some((b) => / for vpETH/.test(b)), t.join(" | "));
  // Beside a sale for svpETH, a sale paying svpETH for ETH: no tail.
  const mixed = story(buildPethMapFill(answer([zapOut(7, E(2), E(1)), zapFromPeth(6, E(4), E(3))]), CTX));
  assert.ok(
    mixed.some((b) => b.endsWith("it sold 4 pETH with svpETH through the zap router.")),
    mixed.join(" | "),
  );
});

// ── A zap's ETH outside the figures (Miles, 29 Nov 2026: draw the zap ETH) ──

test("an uncounted ETH leg draws once beside ETH in, and the rest of ETH in is not reduced by it", () => {
  // Made up: one zap row with a counted 5 WETH leg (into pETH), an uncounted
  // 7 WETH leg (into svpETH), and ETH in 8: the counted 5 and 3 more (a
  // direct trade). The arrow is 5 + 7 + 3; ETH in stays 8.
  const pethIn = line({
    rule: "zap_in",
    effect: "acquisition",
    token: "peth",
    direction: "in",
    amount_raw: E(4),
    counterparty: ZAP,
    counterparty_role: "zap_router",
    place_index: 0,
  });
  const row = {
    ...zapIn(11, E(6), E(7)),
    eth_in_raw: E(8),
    lines: [pethIn, ...zapIn(11, E(6), E(7)).lines, ethLeg("out", E(5), true, "peth")],
  };
  const legs = rowLegs(row, CTX).legs.filter((l) => l.raw > 0n && l.token === CTX.weth.address);
  assert.deepEqual(
    legs.map((l) => [l.measure, l.counts_eth, String(l.raw)]).sort(),
    [
      ["eth_leg", false, E(7)],
      ["eth_leg", true, E(5)],
      ["eth_rest", undefined, E(3)],
    ].sort(),
  );
  const f = buildPethMapFill(answer([row]), CTX);
  assert.deepEqual(edgeSums(f)[pmEdge(PM.eth, PM.zap)], { WETH: E(15) });
  assert.equal(f.edges[pmEdge(PM.eth, PM.zap)].rowCount, 1);
  // The same from the server's groups.
  const moves = { block: base.ledger.scanned_to_block, groups: groupRows([row]) };
  const fm = buildPethMapFill({ ...answer([row]), moves }, CTX);
  assert.deepEqual(figures(fm).edges, figures(f).edges);
  // Without the uncounted leg the arrow is ETH in alone: its receipt reads as
  // on a page with no outside ETH.
  const counted = { ...row, lines: row.lines.filter((l) => !(l.effect === "eth_leg" && l.counts_eth === false)) };
  const fc = buildPethMapFill(answer([counted]), CTX);
  assert.deepEqual(edgeSums(fc)[pmEdge(PM.eth, PM.zap)], { WETH: E(8) });
  assert.doesNotMatch(fc.edges[pmEdge(PM.eth, PM.zap)].receipt.summary, /does not count/);
  assert.match(fc.edges[pmEdge(PM.eth, PM.zap)].receipt.via, / · MultiSwap · amountIn$/);
  // A direct trade's ETH alone (no zap leg) on the zap's arrow. THE LIMIT
  // (ui-jobs 888): the via names the arrow's usual log, MultiSwap's amountIn,
  // where this ETH was traded on the curve or the splitter.
  const direct = { ...row, lines: row.lines.filter((l) => l.effect !== "eth_leg") };
  const fd = buildPethMapFill(answer([direct]), CTX);
  assert.deepEqual(edgeSums(fd)[pmEdge(PM.eth, PM.zap)], { WETH: E(8) });
  assert.match(fd.edges[pmEdge(PM.eth, PM.zap)].receipt.via, / · MultiSwap · amountIn$/);
});

test("the ETH arrows' receipt where they carry ETH outside the figures: summary and via", () => {
  const f = buildPethMapFill(answer([zapIn(4, E(8), E(1)), zapOut(7, E(2), E(1))]), CTX);
  const paid = f.edges[pmEdge(PM.eth, PM.zap)].receipt;
  const got = f.edges[pmEdge(PM.zap, PM.eth)].receipt;
  assert.equal(
    paid.summary,
    "ETH and WETH → Zap router — the amounts this address paid Zap router, summed over 1 transaction. It includes ETH and WETH paid on zaps into vpETH or svpETH, which ETH in does not count.",
  );
  assert.match(paid.via, / · MultiSwap · amountIn$/);
  assert.match(
    got.summary,
    /It includes ETH and WETH received on zaps out of vpETH or svpETH, which ETH out does not count\.$/,
  );
  assert.match(got.via, / · MultiSwap · amountOut$/);
  assert.equal(paid.formula, "Σ amount over these transactions");
});

test("the older shape draws a vpETH zap's ETH from its zap amounts, outside ETH in", () => {
  const d = fx("map-c513");
  const vp = d.rows.find((r) => r.tx_hash.startsWith("0x27f53feb"));
  assert.equal(vp.eth_in_raw, "0");
  const f = buildPethMapFill({ ...d, rows: [vp], total_rows: 1 }, CTX);
  assert.deepEqual(edgeSums(f)[pmEdge(PM.eth, PM.zap)], { WETH: vp.zap.amount_in });
  assert.match(
    f.edges[pmEdge(PM.eth, PM.zap)].receipt.summary,
    /zaps into vpETH or svpETH, which ETH in does not count\.$/,
  );
  // Its drawer: the zap buy, naming vpETH.
  const t = story(f);
  assert.deepEqual(t, ["At 18 Aug 2026, 04:20, it paid 10 WETH through the zap router for vpETH."]);
});

test("a count-only ETH arrow (a partial read without moves): no sentence, and its arrow's via", () => {
  const f = buildPethMapFill({ ...answer([zapIn(4, E(8), E(1))]), total_rows: 30 }, CTX);
  const r = f.edges[pmEdge(PM.eth, PM.zap)].receipt;
  assert.deepEqual(f.edges[pmEdge(PM.eth, PM.zap)].amounts, []);
  assert.doesNotMatch(r.summary, /does not count/);
  assert.match(r.via, / · MultiSwap · amountIn$/);
});

test("older shape: an fpETH → USDp zap whose only token back is the router's vpETH change names no tail", () => {
  const usdp = Object.keys(CTX.others)[0];
  const probe = {
    ...zapRow,
    ...at(12),
    kind: "zap_out",
    effect: "sale",
    eth_in_raw: "0",
    eth_out_raw: "0",
    curve_fee_raw: "0",
    lines: [
      line({
        rule: "zap_out",
        effect: "sale",
        token: "fpeth",
        direction: "out",
        amount_raw: E(3),
        counterparty: ZAP,
        counterparty_role: "zap_router",
      }),
      line({
        rule: "zap_out",
        effect: "acquisition",
        token: "vpeth",
        direction: "in",
        amount_raw: E(1),
        counterparty: ZAP,
        counterparty_role: "zap_router",
      }),
    ],
    zap: { token_in: CTX.fpeth.address, token_out: usdp, amount_in: E(3), amount_out: E(5000) },
    place: zap,
    places: [zap],
  };
  const f = buildPethMapFill({ ...answer([probe]), shape: undefined }, CTX);
  assert.deepEqual(edgeSums(f)[back(PM.zap)], { vpETH: E(1) });
  const t = story(f);
  assert.ok(
    t.some((b) => b.endsWith("it sold 3 fpETH through the zap router.")),
    t.join(" | "),
  );
  assert.ok(!t.some((b) => / for vpETH|bought vpETH/.test(b)), t.join(" | "));
  // The same row where the zap delivered vpETH: the tail names it.
  const own = { ...probe, zap: { ...probe.zap, token_out: CTX.vpeth.address, amount_out: E(1) } };
  const t2 = story(buildPethMapFill({ ...answer([own]), shape: undefined }, CTX));
  assert.ok(
    t2.some((b) => b.endsWith("it sold 3 fpETH through the zap router for vpETH.")),
    t2.join(" | "),
  );
});

test("a WETH → pETH zap beside a WETH → USDp zap: the USDp zap's uncounted ETH is not drawn", () => {
  // Made up, as drawShape2 (rails-server 6cfa42d4) writes such a row: the
  // pETH zap's 5 WETH counted, the USDp zap's 3 WETH uncounted with USDp's
  // address as its zap_token, its USDp a swap leg. ETH in is the 5.
  const usdp = Object.keys(CTX.others)[0];
  const pethIn = line({
    rule: "zap_in",
    effect: "acquisition",
    token: "peth",
    direction: "in",
    amount_raw: E(4),
    counterparty: ZAP,
    counterparty_role: "zap_router",
    place_index: 0,
  });
  const usdpIn = line({
    rule: "zap_in",
    effect: "swap_leg",
    token: usdp,
    direction: "in",
    amount_raw: E(9000),
    counterparty: ZAP,
    counterparty_role: "zap_router",
    log_index: null,
    source: "multiswap",
    place_index: 0,
  });
  const row = {
    ...zapIn(13, E(1), E(1)),
    eth_in_raw: E(5),
    lines: [pethIn, ethLeg("out", E(5), true, "peth"), usdpIn, ethLeg("out", E(3), false, usdp)],
  };
  const f = buildPethMapFill(answer([row]), CTX);
  assert.deepEqual(edgeSums(f)[pmEdge(PM.eth, PM.zap)], { WETH: E(5) });
  const r = f.edges[pmEdge(PM.eth, PM.zap)].receipt;
  assert.doesNotMatch(r.summary, /does not count/);
  assert.match(r.via, / · MultiSwap · amountIn$/);
  // From the server's groups, which keep no swap leg: the uncounted leg's
  // zap_token is USDp's, so it is not drawn there either.
  const moves = { block: base.ledger.scanned_to_block, groups: groupRows([row]) };
  assert.ok(!moves.groups[0].legs.some((l) => l.effect === "swap_leg"));
  const fm = buildPethMapFill({ ...answer([row]), moves }, CTX);
  assert.deepEqual(figures(fm).edges, figures(f).edges);
});

test("a vpETH zap and a USDp zap in one transaction: the vpETH zap's ETH alone, per row and from a group", () => {
  const usdp = Object.keys(CTX.others)[0];
  const usdpIn = line({
    rule: "zap_in",
    effect: "swap_leg",
    token: usdp,
    direction: "in",
    amount_raw: E(9000),
    counterparty: ZAP,
    counterparty_role: "zap_router",
    log_index: null,
    source: "multiswap",
    place_index: 0,
  });
  const vp = zapIn(14, E(8), E(2));
  const row = {
    ...vp,
    lines: [
      { ...vp.lines[0], token: "vpeth" },
      { ...vp.lines[1], zap_token: "vpeth" },
      usdpIn,
      ethLeg("out", E(3), false, usdp),
    ],
  };
  const f = buildPethMapFill(answer([row]), CTX);
  assert.deepEqual(edgeSums(f)[pmEdge(PM.eth, PM.zap)], { WETH: E(2) });
  const moves = { block: base.ledger.scanned_to_block, groups: groupRows([row]) };
  const fm = buildPethMapFill({ ...answer([row]), moves }, CTX);
  assert.deepEqual(edgeSums(fm)[pmEdge(PM.eth, PM.zap)], { WETH: E(2) });
});
