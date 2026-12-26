// Outside the event sheet, an amount whose token's decimals were not read
// prints "—" with why, and nothing worked out from it shows a number: the
// closed positions' explanations, the overview's peak and seized collateral,
// the PWN loan book, an event's chart legs and ledger, and its browser title.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const file = (p) => fileURLToPath(new URL(p, root));
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      file("node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      file("tsconfig.json"),
      file("scripts/test/unread-decimals-surfaces.render.mjs"),
    ],
    { cwd: fileURLToPath(root), encoding: "utf8" },
  ),
);
/** `figure` stands where every token was read, `dash` where one was not. */
const swaps = ({ read, unread }, figure, dash) => {
  assert.ok(read.includes(figure), `${figure} is not in: ${read}`);
  assert.ok(!unread.includes(figure), `${figure} is still in: ${unread}`);
  assert.ok(unread.includes(dash), `${dash} is not in: ${unread}`);
};

test("Aave V3's closed explanation dashes the peak with no scale, and states the others", () => {
  swaps(got.aave, "12.5 WETH", "— WETH and 700 DAI supplied and owed 9,000 USDC");
});
test("Compound V3's closed explanation and overview dash the peak and the seized collateral", () => {
  swaps(got.compound, "7.25 WETH", "up to — WETH of collateral");
  swaps(got.seized, "held 7.25 WETH", "held — WETH against 5.0K USDC");
  swaps(got.seized, "27.50 WETH", "took. — WETH");
  assert.ok(got.seized.unread.includes("40.4K USDC"), "the debt cleared is in the base token, which was read");
});
test("PWN's explanation dashes the side with no scale, and no interest is worked out from it", () => {
  swaps({ read: got.pwn.read, unread: got.pwn.collateral }, "released 2.5 PT", "released — PT");
  swaps({ read: got.pwn.read, unread: got.pwn.credit }, "advanced 4,700 USDC", "advanced — USDC");
  for (const figure of ["4,800.438", "100.438", "2.137%"]) assert.ok(!got.pwn.credit.includes(figure), figure);
});
test("the PWN loan book dashes all three of the token's sums", () => {
  assert.match(got.book.read, /50\.00 .*50\.00 .*50\.21/);
  assert.equal(got.book.unread.match(/— USDC/g)?.length, 3);
  assert.doesNotMatch(got.book.unread, /\d\.\d/);
});
test("an event's chart leg carries no amount, and its side's ledger says why it is left out", () => {
  assert.equal(got.legs.read[0].amount, 30);
  const [leg] = got.legs.unread;
  assert.deepEqual([leg.usd, "amount" in leg, leg.unread.label], [null, false, got.legs.token]);
  assert.equal(got.ledger, `Not stated: the decimals of ${got.legs.token} were not read. Reload to try again.`);
});
test("only an amount a reload can read says to reload", () => {
  assert.deepEqual(got.tips, [
    "Not stated: the decimals of WETH were not read. Reload to try again.",
    "Not stated: the contract of WETH states no decimals.",
  ]);
});
test("an event's browser title is its name alone", () => {
  for (const [family, { read, unread }] of Object.entries(got.titles)) {
    assert.match(read, /\d/, family);
    assert.doesNotMatch(unread, /\d/, family);
    assert.ok(unread.length > 0, family);
  }
});
