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

test("Fluid: an ordinary token with no decimals read has no amount on the card, the overview or the exports", () => {
  const { read, supply, closed } = got.fluid;
  assert.deepEqual(read.amounts, ["2.5", "91234", "3.5", "91234"]);
  assert.deepEqual(supply.amounts, ["unread", "91234", "unread", "91234"]);
  assert.deepEqual(
    [read.named, supply.named],
    [
      [[], []],
      [["WBTC"], ["WBTC"]],
    ],
  );
  assert.deepEqual(supply.flagged, [[true, false], [true]]);
  assert.deepEqual([read.life.peakCollateral, supply.life.peakCollateral, supply.life.peakDebt], [3.5, null, 91234]);
  swaps({ read: read.card, unread: supply.card }, "2.5", "— WBTC");
  swaps({ read: read.first, unread: supply.first }, "2.5", "— WBTC");
  swaps({ read: closed.read.first, unread: closed.unread.first }, "3.5", "— WBTC");
  swaps({ read: read.share, unread: supply.share }, "2.5", "— WBTC");
  swaps({ read: read.markdown, unread: supply.markdown }, "2.5", "not loaded");
  assert.match(closed.unread.markdown, /\| not loaded \| −91,234 \| 0 \| 0 \|/);
  assert.match(read.title, /\d/);
  assert.doesNotMatch(supply.title, /\d/);
  // The side that was read keeps its figures, and none is the raw amount.
  for (const said of [supply.card, supply.first, supply.markdown]) {
    assert.match(said, /91[,.]2/);
    assert.doesNotMatch(said, /0\.0{5,}\d|NaN|unread/);
  }
});
test("Fluid: a pool-share side is at 18 decimals, a type the page does not know is unread, and a real 0 stands", () => {
  assert.deepEqual([got.fluid.share.supply, got.fluid.share.borrow], ["2.5", "1"]);
  assert.deepEqual(got.fluid.shareEvents, [null, null]);
  // The page matches native ETH by the address it gives the leg.
  assert.deepEqual(got.fluid.eth, [{ address: `0x${"e".repeat(40)}`, label: "ETH", noReload: true }]);
  assert.deepEqual([got.fluid.unknownType.supply, got.fluid.unknownType.borrow], ["unread", "0"]);
  assert.deepEqual(got.fluid.closed.unread.amounts.slice(0, 2), ["0", "0"]);
});
test("Dolomite: a market the roster does not hold is named as unread, and its title states no amount", () => {
  assert.deepEqual([got.dolomite.read.named, got.dolomite.unread.named], [0, 1]);
  assert.match(got.dolomite.read.title, /7\.25/);
  assert.doesNotMatch(got.dolomite.unread.title, /7/);
  // Amount, balance after, interest and par after in the copied markdown.
  assert.match(got.dolomite.read.row, /\| 7\.25 WETH \|/);
  assert.match(got.dolomite.unread.row, /( \| not loaded){4} \|/);
});
test("a vault holding with no share decimals states no shares and no value, and keeps its share of the vault", () => {
  swaps(got.vault, "7.25", "— stkGHO");
  assert.match(got.vault.read, /\$7\.31/);
  assert.doesNotMatch(got.vault.unread, /\$/);
  assert.match(got.vault.unread, /50(\.0+)?%/);
});

test("Fluid: a liquidated position dashes the interest, the debt cleared and the peak of a debt token with no scale", () => {
  const { debt, read, unread } = got.fluid.swept;
  assert.match(read, new RegExp(`[\\d.K]+ ${debt}`));
  assert.doesNotMatch(unread, new RegExp(`\\d[.\\dK]* ${debt}`));
  assert.equal(unread.match(new RegExp(`— ${debt}`, "g")).length, 4);
  assert.match(unread, /2\.56 ETH/);
});
