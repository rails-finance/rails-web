// An overview's lifetime figures (seized, cleared, minted, paid, redeemed):
// each receipt states its rows' sum in every digit where the rows hold it, and
// says its last digits are approximate where they do not.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { v2Cut, ...families } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/exact-life.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  ),
);

/** Figures compared with their rows, and figures no read gives in full. */
const COUNTS = {
  fluid: [10, 0],
  llamalend: [9, 0],
  compoundV3: [2, 0],
  makerdao: [1, 1],
  alchemix: [12, 6],
  forks: [1, 0],
  liquityV1: [4, 2],
  liquityV2: [4, 1],
};

for (const [family, counts] of Object.entries(COUNTS))
  test(`${family}: a lifetime figure's receipt is its rows' sum, or says it is approximate`, () => {
    let compared = 0;
    let approximate = 0;
    for (const { name, figure, n, held, approximate: said, receipt, rows } of families[family]) {
      const at = `${name}, ${figure}`;
      assert.ok(
        Math.abs(Number(receipt) / 1e40 - n) <= (said ? 1e-4 : 1e-9 * Math.max(1, n)),
        `${at}: the receipt is the figure's`,
      );
      if (!held) assert.ok(said, `${at}: a number alone is marked`);
      if (said) approximate++;
      if (rows == null) continue;
      assert.equal(receipt, rows, at);
      assert.ok(!said, `${at}: a whole sum is not marked`);
      compared++;
    }
    assert.deepEqual([compared, approximate], counts);
  });

test("Alchemix: the saved positions' peak deposits", () => {
  assert.deepEqual(
    Object.fromEntries(families.alchemix.filter((r) => r.figure === "peakDeposit").map((r) => [r.name, r.n])),
    {
      "base-closed": 498.7593202533597,
      "base-open": 310441.1380631465,
      "base-repaid": 6000.677434704976,
      "closed-self-liquidated": 0.3897642018432465,
      "open-redeemed": 1719138.810384822,
      "open-repaid": 39.13480168252003,
    },
  );
});

test("Alchemix: a closed position's debt is what was paid and redeemed, to the contract's rounding", () => {
  const of = (name, figure) => BigInt(families.alchemix.find((r) => r.name === name && r.figure === figure).receipt);
  const WEI = BigInt(10) ** BigInt(22);
  for (const name of ["closed-self-liquidated", "base-closed"]) {
    const left = of(name, "minted") - of(name, "paid") - of(name, "redeemed");
    assert.ok(left >= -BigInt(2) * WEI && left <= BigInt(2) * WEI, `${name}: ${left / WEI} wei`);
  }
});

test("Liquity V2: a redemption without its integer leaves the page's sum", () => {
  assert.equal(v2Cut, null);
});
