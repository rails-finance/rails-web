// A closed group's legs (lib/shared/run-legs.ts): one a side for each asset,
// with an asset that moved both ways on both, and a net said to be one.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { bothWaysOf, eachWay, runLegs } from "../../lib/shared/run-legs.ts";

const shape = (legs) => legs.map((l) => [l.symbol, l.direction, l.side ?? null, l.value, l.net ?? false]);

test("each asset has a leg on the side it moved to, the collateral's first", () => {
  const legs = runLegs([
    { verb: "Borrowed", value: 7000, symbol: "USDC" },
    { verb: "Supplied", value: 2.5, symbol: "wstETH" },
  ]);
  assert.deepEqual(shape(legs), [
    ["wstETH", "right", "collateral", 2.5, false],
    ["USDC", "left", "debt", 7000, false],
  ]);
});

test("Maker's generated DAI goes to the wallet, in the debt's strand", () => {
  assert.deepEqual(shape(runLegs([{ verb: "Generated", value: 500, symbol: "DAI" }])), [
    ["DAI", "left", "debt", 500, false],
  ]);
});

test("an asset that moved both ways has its two sums", () => {
  const usdc = { verb: "Net borrowed", value: 70000, symbol: "USDC" };
  const bothWays = { in: { verb: "repaid", value: 22000 }, out: { verb: "borrowed", value: 92000 } };
  assert.deepEqual(shape(runLegs([{ ...usdc, bothWays }])), [
    ["USDC", "right", "debt", 22000, false],
    ["USDC", "left", "debt", 92000, false],
  ]);
});

test("the panel states both amounts of a net, the larger first, and any other sum as it is", () => {
  const wsteth = { verb: "Supplied", value: 2.5, symbol: "wstETH", provWhat: "Supplied", count: 2 };
  const bothWays = { in: { verb: "repaid", value: 22000 }, out: { verb: "borrowed", value: 92000 } };
  const usdc = { verb: "Net borrowed", value: 70000, symbol: "USDC", provWhat: "Net borrowed", count: 4, bothWays };
  const said = eachWay([wsteth, usdc]);
  assert.equal(said[0], wsteth);
  assert.deepEqual(
    said.slice(1).map((s) => [s.verb, s.value, s.provWhat, s.count]),
    [
      ["Borrowed", 92000, "Borrowed", undefined],
      ["Repaid", 22000, "Repaid", undefined],
    ],
  );
});

test("a net whose two sums are not held is one leg that says so", () => {
  assert.deepEqual(shape(runLegs([{ verb: "Net borrowed", value: 70000, symbol: "USDC" }])), [
    ["USDC", "left", "debt", 70000, true],
  ]);
});

test("sums of one asset and direction add up, and one of zero has no leg", () => {
  const legs = runLegs([
    { verb: "Repaid", value: 3, symbol: "USDC" },
    { verb: "Repaid", value: 4, symbol: "USDC" },
    { verb: "Borrowed", value: 0, symbol: "GHO" },
  ]);
  assert.deepEqual(shape(legs), [["USDC", "right", "debt", 7, false]]);
});

test("the two sums come from the group's flows, only where they make its net", () => {
  const leg = { verb: "Net borrowed", asset: "0xA0", amount: "70", symbol: "USDC" };
  const flows = (borrowed, repaid) => [{ key: "0xa0", legs: { borrowed, repaid } }];
  assert.deepEqual(bothWaysOf(leg, flows("92", "22")), {
    in: { verb: "repaid", amount: "22" },
    out: { verb: "borrowed", amount: "92" },
  });
  assert.equal(bothWaysOf(leg, flows("93", "22")), null);
  assert.equal(bothWaysOf(leg, null), null);
  assert.equal(bothWaysOf({ ...leg, verb: "Borrowed" }, flows("92", "22")), null);
});
