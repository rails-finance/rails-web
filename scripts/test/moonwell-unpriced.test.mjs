// Moonwell on Ethereum where the oracle gives a market no price, the
// Comptroller returns an error, or the oracle's address changes or is not read:
// balances stay, and no credit limit or share is worked out over the priced
// markets alone. Made-up contract answers; no network. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const raw = execFileSync("npx", ["tsx", "scripts/test/moonwell-unpriced.render.mjs"], {
  encoding: "utf8",
  maxBuffer: 1 << 26,
  stdio: ["ignore", "pipe", "ignore"],
});
const got = JSON.parse(raw.slice(raw.lastIndexOf("OUT{") + 3));
const NO_LIMIT = ["collateralCapacityUsd", "healthFactor"];
const owed = (c) => c.chain.markets.filter((m) => m.borrowUnderlying > 0).map((m) => m.symbol);

test("every price present: one batch, the share and both figures as before", () => {
  const { chain, batches, overview, rows } = got.fine;
  assert.deepEqual(batches, [1, 1]);
  assert.equal(chain.gap, undefined);
  assert.match(overview, /Its credit remaining is 9\.7%/);
  assert.deepEqual(rows, [
    ["credit-limit", "$4.6K"],
    ["credit-remaining-usd", "$449.00"],
  ]);
});

for (const [name, sym] of [
  ["debtZero", "USDT"],
  ["debtReverts", "USDT"],
  ["collateralZero", "cbBTC"],
  ["emptyEntered", "USDC"],
])
  test(`${name}: the balances stay, and every withheld figure names ${sym}`, () => {
    const c = got[name];
    assert.equal(c.chain.chainStale, false);
    assert.deepEqual(c.chain.gap, { kind: "no-price", symbols: [sym] });
    for (const k of NO_LIMIT) assert.equal(c.chain[k], null, k);
    const why = `no oracle price for ${sym}`;
    assert.deepEqual(c.rows, [
      ["credit-limit", why],
      ["credit-remaining-usd", why],
    ]);
    assert.ok(c.overview.includes(why));
    assert.doesNotMatch(c.overview, /credit remaining is/);
    assert.ok(c.notice.includes(`no credit limit while ${sym} has no oracle price`));
    assert.ok(c.explained.includes(`no credit limit while ${sym} has no oracle price`));
    assert.ok(c.copied.includes(`— (${why})`));
    assert.doesNotMatch(c.notice + c.explained, /Reload/);
  });

test("a debt with no price shows its token amount, and no debt total", () => {
  assert.deepEqual(owed(got.debtZero).sort(), ["USDC", "USDT"]);
  assert.equal(got.debtZero.chain.debtValueUsd, null);
  assert.match(got.debtZero.overview, /3,005\.789698 USDT/);
  assert.match(got.debtZero.notice, /USDT has no oracle price now, so its side is shown in tokens/);
});

test("Base's share card states no figure over a gap, and no debt under a cent", () => {
  assert.equal(got.fine.share.find((s) => s.label === "Debt")?.value, "$4,194");
  assert.equal(got.debtZero.chain.debtValueUsd, null);
  for (const [name, c] of Object.entries(got)) if (c.chain.gap) assert.equal(c.share, null, name);
});

test("an entered market with nothing in it takes no side's total away", () => {
  const { chain, notice } = got.emptyEntered;
  assert.deepEqual(owed(got.emptyEntered), ["USDT"]);
  assert.ok(chain.collateralValueUsd > 5800 && chain.debtValueUsd > 3000);
  assert.doesNotMatch(notice, /shown in tokens/);
});

test("an error with every price present is the Comptroller's, with no reload offered", () => {
  const c = got.otherError;
  assert.deepEqual(c.chain.gap, { kind: "error" });
  assert.deepEqual(
    c.rows.map((r) => r[1]),
    Array(2).fill("the Comptroller returned an error"),
  );
  assert.match(c.notice, /returned an error for this account/);
  assert.doesNotMatch(c.notice + c.overview + c.copied, /no oracle price|Reload/);
});

test("another oracle in force: the prices are asked again of it", () => {
  assert.deepEqual(got.newOracle.batches, [2, 2]);
  assert.deepEqual(got.newOracle.prices, got.fine.prices);
  assert.equal(got.newOracle.chain.healthFactor, got.fine.chain.healthFactor);
  assert.equal(got.newOracle.overview, got.fine.overview);
});

for (const name of ["oracleUnread", "newOracleSilent"])
  test(`${name}: no price is taken from the written address, and none is called missing`, () => {
    const c = got[name];
    assert.deepEqual(c.chain.gap, { kind: "prices-unread" });
    assert.ok(Object.values(c.prices).every((p) => p === null));
    assert.ok(c.pricesUnread);
    assert.deepEqual(c.rows, [
      ["credit-limit", "oracle prices not read"],
      ["credit-remaining-usd", "$449.00"],
    ]);
    assert.match(c.notice, /prices were not read, so their sides are shown in tokens/);
    assert.match(c.notice, /Reload to try again/);
    assert.doesNotMatch(c.notice + c.overview + c.explained + c.copied, /no oracle price/);
  });
