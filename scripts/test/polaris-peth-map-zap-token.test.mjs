// lib/polaris/peth-map-fill.ts over eth_leg lines that name their zap's other
// token (`zap_token`, rails-server wt/889-zap-token 6cfa42d4): an uncounted
// leg draws outside the ETH figures where its zap_token is "vpeth" or
// "svpeth" and nowhere else, on a row and in a move group alike. Where the field is absent
// (a server before 6cfa42d4), the interim rule of 881 stands; the tests of
// that rule are polaris-peth-map-svpeth.test.mjs's, unedited.
// fixtures/polaris-peth/zap-token-6cfa42d4.json is the server's output for the
// server tests' synthetic zaps and four transactions holding a vpETH zap
// beside another zap (gen-zap-token-6cfa42d4.mjs).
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

const { buildPethMapFill, legsToFlows, parseMoves, rowLegs } = await import("../../lib/polaris/peth-map-fill.ts");
const { PM, pmEdge } = await import("../../lib/polaris/peth-map-layout.ts");

const fx = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/polaris-peth/${name}.json`, import.meta.url), "utf8"));
const SRV = fx("zap-token-6cfa42d4");
const base = fx("map-c513.shape2-synthetic");

const T = (symbol, address) => ({ symbol, address });
const CTX = {
  chain: "sepolia",
  peth: T("pETH", "0x07ea2ff889e6228cded329a09f66e370f12c705e"),
  fpeth: T("fpETH", "0x94220c1c340336527c719bcf06067ca7769ac185"),
  vpeth: T("vpETH", "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e"),
  svpeth: T("svpETH", "0x7b118bd63bbe9023a2a509cecd48bc283d150539"),
  weth: T("WETH", "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89"),
  others: {
    [SRV.deployment.usdp_stable_token]: T("USDp", SRV.deployment.usdp_stable_token),
    [SRV.deployment.goldp_stable_token]: T("GOLDp", SRV.deployment.goldp_stable_token),
    [SRV.deployment.share_system]: T("POLAR", SRV.deployment.share_system),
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

const PAID = pmEdge(PM.eth, PM.zap);
const GOT = pmEdge(PM.zap, PM.eth);
const caseOf = (label) => {
  const c = SRV.cases.find((x) => x.label === label);
  assert.ok(c, label);
  return c;
};
const answer = (c, rows = c.rows, moves = undefined) => ({
  ...base,
  address: c.address,
  rows,
  total_rows: c.rows.length,
  place_counts: undefined,
  moves,
});
/** The zap's ETH arrows of a fill: each as "<raw> <asset>", and whether its
 *  receipt names ETH outside the figures. */
const ethArrows = (f) =>
  Object.fromEntries(
    [PAID, GOT]
      .filter((id) => f.edges[id])
      .map((id) => [
        id,
        {
          amounts: f.edges[id].amounts.map((a) => `${a.raw} ${a.asset}`),
          outside: /does not count/.test(f.edges[id].receipt.summary),
        },
      ]),
  );
const byRows = (c) => buildPethMapFill(answer(c), CTX);
const byMoves = (c) => buildPethMapFill(answer(c, c.rows.slice(0, 1), c.moves), CTX);
const figures = (f) =>
  Object.fromEntries(
    Object.entries(f.edges).map(([id, e]) => [
      id,
      { amounts: e.amounts.map((a) => `${a.raw} ${a.asset}`).sort(), rowCount: e.rowCount },
    ]),
  );

// The server's grouping (services/move-groups.ts), as the moves tests copy it.
const legKey = (f) =>
  JSON.stringify(
    Object.keys(f)
      .filter((k) => f[k] !== undefined)
      .sort()
      .map((k) => [k, f[k]]),
  );
const ownLegs = (r) => {
  const own = new Map();
  for (const { raw, ...fields } of rowLegs(r, CTX).legs) {
    const k = legKey(fields);
    own.set(k, (own.get(k) ?? 0n) + raw);
  }
  return [...own]
    .filter(([, v]) => v > 0n)
    .map(([k, v]) => `${k} ${v}`)
    .sort();
};
const serverLegs = (g) => g.legs.map(({ raw, ...f }) => `${legKey(f)} ${raw}`).sort();

/** The case with every `zap_token` removed, rows and groups: a server's
 *  answer before 6cfa42d4. */
const withoutZapToken = (c) => ({
  ...c,
  rows: c.rows.map((r) => ({ ...r, lines: r.lines.map(({ zap_token, ...l }) => l) })),
  moves: {
    ...c.moves,
    groups: c.moves.groups.map((g) => ({ ...g, legs: g.legs.map(({ zap_token, ...l }) => l) })),
  },
});

const E = (n) => `${n}000000000000000000`;

test("the server's eth_leg lines and legs carry zap_token, and the web's legs are the server's", () => {
  const ethLines = SRV.cases.flatMap((c) => c.rows.flatMap((r) => r.lines.filter((l) => l.effect === "eth_leg")));
  assert.ok(ethLines.length >= 18);
  assert.ok(ethLines.every((l) => typeof l.zap_token === "string" && typeof l.counts_eth === "boolean"));
  const others = SRV.cases.flatMap((c) => c.rows.flatMap((r) => r.lines.filter((l) => l.effect !== "eth_leg")));
  assert.ok(
    others.every((l) => !("zap_token" in l)),
    "no zap_token off an eth_leg",
  );
  for (const c of SRV.cases) {
    assert.equal(c.rows.length, 1, c.label);
    assert.equal(c.moves.groups.length, 1, c.label);
    assert.deepEqual(ownLegs(c.rows[0]), serverLegs(c.moves.groups[0]), `${c.label}: legs`);
    assert.notEqual(parseMoves(c.moves), null, `${c.label}: parseMoves`);
  }
});

test("with zap_token: each zap's ETH arrows, the same from the rows and from the groups", () => {
  const out = (raw, asset = "WETH") => ({ amounts: [`${raw} ${asset}`], outside: true });
  const counted = (raw, asset = "WETH") => ({ amounts: [`${raw} ${asset}`], outside: false });
  const want = {
    "zap ETH into pETH": { [PAID]: counted("100000000000000000000") },
    "zap pETH into ETH": { [GOT]: counted("167828428728537049") },
    "zap ETH into vpETH": { [PAID]: out(E(10)) },
    "zap ETH into svpETH, router": { [PAID]: out(E(10)) },
    "zap ETH into svpETH, minted": { [PAID]: out(E(10)) },
    // The USDp, GOLDp and POLAR zaps' 3000 paid and 700 received draw nothing.
    "pETH zap beside USDp zaps": { [PAID]: counted("100000000000000000000") },
    "pETH zap beside GOLDp zaps": { [PAID]: counted("100000000000000000000") },
    "pETH zap beside POLAR zaps": { [PAID]: counted("100000000000000000000") },
    // (a)-(d): the vpETH zap's ETH alone.
    "(a) ETH into vpETH and ETH into USDp": { [PAID]: out(E(10)) },
    "(b) ETH into vpETH and USDp into pETH": { [PAID]: out(E(10)) },
    "(c) vpETH into ETH and ETH into USDp": { [GOT]: out("4401469101358629512") },
    "(d) ETH into vpETH and ETH into USDp for another address": { [PAID]: out(E(10)) },
  };
  assert.deepEqual(Object.keys(want).sort(), SRV.cases.map((c) => c.label).sort());
  for (const c of SRV.cases) {
    const rows = byRows(c);
    const moves = byMoves(c);
    assert.equal(moves.totals, "ledger", c.label);
    assert.deepEqual(ethArrows(rows), want[c.label], `${c.label}: rows`);
    assert.deepEqual(ethArrows(moves), want[c.label], `${c.label}: groups`);
    assert.deepEqual(figures(moves), figures(rows), `${c.label}: rows equal groups`);
    assert.deepEqual(moves.rows, rows.rows, `${c.label}: the row's highlight`);
  }
});

test("without zap_token, the interim rule's four limits stand as 881 left them", () => {
  const paid = (f) => f.edges[PAID]?.amounts.map((a) => `${a.raw} ${a.asset}`) ?? [];
  const got = (f) => f.edges[GOT]?.amounts.map((a) => `${a.raw} ${a.asset}`) ?? [];
  const a = withoutZapToken(caseOf("(a) ETH into vpETH and ETH into USDp"));
  assert.deepEqual(paid(byRows(a)), [], "(a) rows: neither");
  assert.deepEqual(paid(byMoves(a)), [`${E(13)} WETH`], "(a) groups: both");
  const b = withoutZapToken(caseOf("(b) ETH into vpETH and USDp into pETH"));
  assert.deepEqual(paid(byRows(b)), [], "(b) rows: the vpETH zap's ETH dropped");
  assert.deepEqual(paid(byMoves(b)), [`${E(10)} WETH`], "(b) groups: drawn");
  const c = withoutZapToken(caseOf("(c) vpETH into ETH and ETH into USDp"));
  assert.deepEqual([paid(byRows(c)), got(byRows(c))], [[], []], "(c) rows: neither");
  assert.deepEqual([paid(byMoves(c)), got(byMoves(c))], [[], ["4401469101358629512 WETH"]], "(c) groups");
  const d = withoutZapToken(caseOf("(d) ETH into vpETH and ETH into USDp for another address"));
  assert.deepEqual(paid(byRows(d)), [`${E(13)} WETH`], "(d) rows: both");
  assert.deepEqual(paid(byMoves(d)), [`${E(13)} WETH`], "(d) groups: both");
  // The cases with one zap read as with the field.
  for (const label of ["zap ETH into vpETH", "zap ETH into svpETH, router", "pETH zap beside USDp zaps"]) {
    const x = caseOf(label);
    assert.deepEqual(ethArrows(byRows(withoutZapToken(x))), ethArrows(byRows(x)), label);
  }
});

test("legsToFlows: zap_token alone decides an uncounted leg, and noOutside reads only legs without it", () => {
  const usdp = SRV.deployment.usdp_stable_token;
  const leg = (zap_token, raw = 5n) => ({
    kind: "zap",
    dir: "out",
    token: CTX.weth.address,
    measure: "eth_leg",
    counts_eth: false,
    ...(zap_token === undefined ? {} : { zap_token }),
    raw,
  });
  const vpLine = { kind: "zap", dir: "in", token: "vpeth", measure: "line", effect: "acquisition", raw: 7n };
  const drawn = (legs, opts) =>
    legsToFlows(legs, CTX, opts)
      .filter((f) => f.edgeId === PAID)
      .map((f) => [String(f.raw), f.outside === true]);
  // vpETH and svpETH legs draw, with or without a vpETH line, and on a row
  // holding a swap leg.
  for (const t of ["vpeth", "svpeth"]) {
    assert.deepEqual(drawn([leg(t)]), [["5", true]], t);
    assert.deepEqual(drawn([leg(t)], { noOutside: true }), [["5", true]], `${t}, noOutside`);
  }
  // USDp, GOLDp, POLAR, pETH and fpETH legs marked uncounted never draw, even
  // beside a vpETH line.
  for (const t of [usdp, SRV.deployment.goldp_stable_token, SRV.deployment.share_system, "peth", "fpeth"])
    assert.deepEqual(drawn([vpLine, leg(t)]), [], t);
  assert.deepEqual(drawn([vpLine, leg("vpeth", 2n), leg(usdp, 3n)]), [["2", true]]);
  // A leg without the field beside one with it keeps the interim rule.
  assert.deepEqual(drawn([vpLine, leg("vpeth", 2n), leg(undefined, 3n)]), [
    ["2", true],
    ["3", true],
  ]);
  assert.deepEqual(drawn([vpLine, leg("vpeth", 2n), leg(undefined, 3n)], { noOutside: true }), [["2", true]]);
  // A counted leg draws whatever its zap_token.
  assert.deepEqual(drawn([{ ...leg("peth"), counts_eth: true }]), [["5", false]]);
});

test("rowLegs carries a line's zap_token onto its eth_leg, and none where the line has none", () => {
  const c = caseOf("(a) ETH into vpETH and ETH into USDp");
  const eth = (r) =>
    rowLegs(r, CTX)
      .legs.filter((l) => l.measure === "eth_leg")
      .map((l) => [l.counts_eth, l.zap_token, String(l.raw)]);
  assert.deepEqual(eth(c.rows[0]), [
    [false, "vpeth", E(10)],
    [false, SRV.deployment.usdp_stable_token, E(3)],
  ]);
  const bare = withoutZapToken(c).rows[0];
  assert.ok(rowLegs(bare, CTX).legs.every((l) => !("zap_token" in l)));
});

test("parseMoves accepts a string zap_token and refuses any other", () => {
  const good = caseOf("(a) ETH into vpETH and ETH into USDp").moves;
  assert.equal(parseMoves(good), good);
  const swap = (v) => ({
    ...good,
    groups: good.groups.map((g) => ({
      ...g,
      legs: g.legs.map((l) => (l.measure === "eth_leg" ? { ...l, zap_token: v } : l)),
    })),
  });
  assert.notEqual(parseMoves(swap("svpeth")), null);
  for (const bad of [null, 1, true, {}, ["vpeth"]]) assert.equal(parseMoves(swap(bad)), null, JSON.stringify(bad));
});
