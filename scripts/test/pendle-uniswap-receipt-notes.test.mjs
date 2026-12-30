// The words a Pendle, Uniswap or PancakeSwap figure's receipt opens with
// (rails-ops ui-jobs 1242, lib/pendle/receipt-notes.ts and
// lib/uniswap/receipt-notes.ts): each is full sentences with no value in them,
// keeps to its protocol's terms, and is on some figure; a note picked by a case
// is picked by the condition its figure uses; and the rows give what the
// formula names (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as PENDLE from "../../lib/pendle/receipt-notes.ts";
import * as UNI from "../../lib/uniswap/receipt-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const read = (dir) =>
  readdirSync(new URL(dir, root))
    .filter((f) => /\.tsx?$/.test(f) && f !== "receipt-notes.ts")
    .map((f) => readFileSync(new URL(`${dir}/${f}`, root), "utf8"))
    .join("\n");

const FAMILIES = [
  // Pendle's docs: PT, YT, LP and SY by name, a maturity, a market.
  [PENDLE, "pendle", /\bexpir|\bprincipal token|\byield token|\bvault\b|dollar|Trove|\bcollateral\b|\bdebt\b/i],
  // Uniswap's docs: a position with a range and liquidity, a pool, a hook.
  [UNI, "uniswap", /\btick|\bsqrt|dollar|Trove|\bcollateral\b|\bdebt\b|\bvault\b|\bmarket\b|\bmint/i],
];

test("every note is one or two sentences in its protocol's terms, and some figure uses it", () => {
  for (const [sets, dir, never] of FAMILIES) {
    const sources = read(`lib/${dir}`) + read(`components/protocol/${dir}`);
    for (const [set, notes] of Object.entries(sets))
      for (const [key, { says, working }] of Object.entries(notes)) {
        const at = `${set}.${key}`;
        assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${says}`);
        assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(/, at);
        assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
        assert.doesNotMatch(says, never, at);
        const picked = set === "PENDLE_MARKET_NOTES" && ["active", "matured"].includes(key);
        assert.ok(picked || sources.includes(at), `${at} is on no figure`);
      }
  }
});

const row = (info, label) => info.inputs.find((i) => i.label === label)?.value;
const page = JSON.parse(readFileSync(new URL("scripts/fixtures/pendle-position-page/sample.json", root), "utf8")).data;

test("a Pendle value's rows multiply to the figure, and a total's add up to it", async () => {
  const P = await import("../../lib/pendle/provenance.ts");
  const { units, assetDecimals } = await import("../../lib/pendle/format.ts");
  const p = page.positions[0];
  const dec = assetDecimals(p.tokens);
  const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
  for (const [leg, key] of [
    ["PT", "pt"],
    ["YT", "yt"],
    ["LP", "lp"],
  ]) {
    const info = P.valueProv(leg, p.tokens, page.block, false, p);
    assert.equal(info.words, PENDLE.PENDLE_POSITION_NOTES.value);
    assert.deepEqual(
      info.inputs.map((i) => i.label),
      [`${leg} balance`, `${leg} mark`, "SY exchange rate"],
    );
    near(
      info.inputs.reduce((x, i) => x * Number(i.value), 1),
      units(p.value.asset[key], dec),
    );
  }
  const total = P.valueProv("total", p.tokens, page.block, false, p);
  near(
    total.inputs.reduce((x, i) => x + Number(i.value), 0),
    units(p.value.asset.total, dec),
  );
  const unread = P.valueProv("PT", p.tokens, page.block, false, {
    ...p,
    balances: { ...p.balances, pt: null },
    marks: { ...p.marks, syToAsset: null },
  });
  assert.equal(row(unread, "PT balance"), "not read");
  assert.equal(row(unread, "SY exchange rate"), "not read");
});

test("a rate between tokens of different decimals is per whole token", async () => {
  const P = await import("../../lib/pendle/provenance.ts");
  const tok = (decimals) => ({ address: "0x1", symbol: "T", decimals });
  const t = {
    market: tok(18),
    sy: tok(18),
    pt: tok(6),
    yt: tok(6),
    yieldToken: tok(18),
    asset: { ...tok(6), type: "token", syDecimals: 18 },
    expiry: 1,
  };
  const marks = {
    source: "routerstatic-spot",
    twapSeconds: 900,
    ptToSy: "900000000000000000000000000000",
    ytToSy: null,
    lpToSy: null,
    syToAsset: "1100000",
  };
  const info = P.priceProv("PT", marks, t, 1, false);
  assert.equal(Number(row(info, "PT mark")), 0.9);
  assert.equal(Number(row(info, "SY exchange rate")), 1.1);
  assert.equal(info.words, PENDLE.PENDLE_MARKET_NOTES.price);
  const said = (m, expired, leg = "PT") => P.priceProv(leg, { ...marks, ...m }, t, 1, expired).words;
  assert.equal(said({ source: "oracle-twap" }, false), PENDLE.PENDLE_MARKET_NOTES.priceAverage);
  assert.equal(said({}, true), PENDLE.PENDLE_MARKET_NOTES.priceMaturedPt);
  assert.equal(said({}, true, "YT"), PENDLE.PENDLE_MARKET_NOTES.priceMaturedYt);
  assert.equal(said({}, true, "LP"), PENDLE.PENDLE_MARKET_NOTES.price);
});

test("a Pendle figure picks its words by the case it draws", async () => {
  const P = await import("../../lib/pendle/provenance.ts");
  const N = PENDLE.PENDLE_POSITION_NOTES;
  const p = page.positions[0];
  const t = p.tokens;
  assert.equal(P.valueProv("PT", t, 1, true, p).words, N.valueMaturedPt);
  assert.equal(P.valueProv("YT", t, 1, true, p).words, N.valueMaturedYt);
  assert.equal(P.valueProv("LP", t, 1, true, p).words, N.value);
  assert.equal(P.entryApyProv({ ...p.apy.entry, unpriced: 0 }, t).words, N.fixedApy);
  assert.equal(P.entryApyProv({ ...p.apy.entry, unpriced: 2 }, t).words, N.fixedApyShort);
  assert.equal(P.flowProv("a", 1).words, N.flow);
  assert.equal(P.flowProv("a", 1, true).words, N.flowInAsset);
  const b = { kind: "unrouted-in", leg: "pt", balance: "5", routerNet: "3", amount: "2", block: 1 };
  const moved = P.boundaryProv(b, 0);
  assert.deepEqual([row(moved, "PT balance"), row(moved, "net through the routers")], ["5", "3"]);
});

test("what was received less what was paid is what the chart holds after an event", async () => {
  const { pendleAfter } = await import("../../components/protocol/pendle/read-after.ts");
  const { pendleFlows } = await import("../../lib/pendle/flow-timeline.ts");
  const p = page.positions[0];
  const rows = page.timeline.filter((r) => r.market === p.tokens.market.address);
  const model = pendleFlows(p, rows, page);
  assert.ok(model.drawn.length > 0);
  let seen = 0;
  for (const id of model.after.keys()) {
    const read = pendleAfter(model, id);
    for (const side of Object.values(read.sides)) {
      const [got, paid] = side.prov.inputs.map((i) => Number(i.value));
      assert.ok(Math.abs(got - paid - (side.assets[0]?.amount ?? 0)) < 1e-9);
      seen++;
    }
  }
  assert.ok(seen > 0);
});

test("a Uniswap event's price and a V4 event's fees say how they were found", async () => {
  const U = await import("../../lib/uniswap/provenance.ts");
  const E = UNI.UNI_EVENT_NOTES;
  const c = {
    p: {
      id: "1",
      version: "v4",
      protocol: "uniswap",
      chainId: 1,
      base: { symbol: "ETH" },
      quote: { symbol: "USDC" },
      pool: "0x1234567890",
    },
    r: {
      token0: { symbol: "ETH", address: "0x0000000000000000000000000000000000000000", decimals: 18 },
      token1: { symbol: "USDC", address: "0x2", decimals: 6 },
      tickLower: 1,
      tickUpper: 2,
      head: { block: 9, time: 9 },
      then: { block: 1, time: 1 },
    },
  };
  const at = (over) =>
    U.uniEventProv("price", { kind: "increase", block: 5, txHash: "0x", v4: null, price: null, ...over }, [], c).words;
  assert.equal(at({ price: { at: "near", block: 4, time: 4, sqrt: 1 }, v4: {} }), E.priceNear);
  assert.equal(at({ price: { at: "event", block: 5, time: 5, sqrt: 1 }, v4: {} }), E.priceBefore);
  assert.equal(at({ kind: "collect" }), E.priceInBlock);
  assert.equal(at({}), E.priceWorked);
  const v4 = (over, part, e = {}) =>
    U.v4EventProv(
      {
        n: 1,
        kind: "decrease",
        block: 5,
        liquidity: "1",
        amount0: "0",
        amount1: "0",
        ...e,
        v4: {
          price: { source: "slot0", block: 4, sqrtPriceX96: "1", tick: 1 },
          feesSplit: "exact",
          fees0: "0",
          fees1: "0",
          callerDelta0: null,
          ...over,
        },
      },
      [],
      c,
      part,
    ).words;
  assert.equal(v4({}, "moved"), E.movedV4);
  assert.equal(v4({ hookDelta: "0x1" }, "moved"), E.movedHook);
  assert.equal(v4({}, "fees"), E.feesV4);
  assert.equal(v4({ feesSplit: "unknown", fees0: null }, "fees"), E.feesUnknown);
  assert.equal(v4({}, "fees", { blockFees: { events: 2, carries: true, carrier: 1 } }), E.feesBlock);
});

test("a Uniswap total says which price it used, what it lacks and where it stops", async () => {
  const { uniTotals } = await import("../../lib/uniswap/position-events.ts");
  const note = (over) => UNI.uniTotalNote({ priced: true, near: false, short: false, tail: false, ...over }).says;
  const said = new Set();
  for (const priced of [true, false])
    for (const near of [true, false])
      for (const short of [true, false])
        for (const tail of [true, false]) {
          const says = note({ priced, near, short, tail });
          assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)?$/, says);
          assert.doesNotMatch(says, /undefined|\s\s|[\d$]/);
          assert.equal(/were not read/.test(says), tail);
          assert.equal(/short by fees/.test(says), short);
          assert.equal(/pool's price/.test(says), priced);
          said.add(says);
        }
  assert.equal(said.size, 12);
  const event = (at) => ({
    kind: "increase",
    moved: { base: 1, quote: 1 },
    fees: { base: 0, quote: 0 },
    price: at && { value: 2, at },
  });
  const added = (...at) => uniTotals(at.map(event)).added;
  assert.equal(added("event", "event").near, false);
  assert.equal(added("event", "near").near, true);
  assert.equal(added("event", null).value, null);
});
