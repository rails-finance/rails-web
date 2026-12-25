// One Compound V2 account with one call failing at a time: what the call
// answers is a dash whose receipt says it was not read, every figure that needs
// it is missing, and the page says neither "owes nothing" nor a health figure.
// A true zero keeps its 0.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const at = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/compound-v2-unread.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .at(-1),
);
const totals = ({ chain: c }) => [c.collateralValueUsd, c.collateralCapacityUsd, c.debtValueUsd, c.healthReplica];
const market = (x, key) => x.chain.markets.find((m) => m.market === key);
const says = (x, re) => x.unread.some((s) => re.test(s));
const PART = /The live read left out part of (\w+), so figures that need it show a dash/;
const noHealth = (x) => {
  assert.match(x.card, /Liquidation line used, explain — /);
  assert.match(x.card, /Liquidates on a drop of, explain — /);
  assert.match(x.first, /Its liquidation line used is — /);
  assert.match(x.markdown, /\*\*Liquidation line used:\*\* — /);
  assert.ok(says(x, /share of the liquidation line used was not worked out/));
};

test("every call answered: the figures as read", () => {
  const x = at.read;
  assert.deepEqual(totals(x), [20, 15, 5, 3]);
  assert.match(x.card, /Supplied, explain 20\.00 1,000 cDAI \$20\.00 Debt Debt, explain 5\.00 5 USDC \$5\.00/);
  assert.match(x.card, /Liquidation line used, explain 33\.3%/);
  assert.deepEqual(x.unread, []);
  assert.doesNotMatch(x.notice, PART);
  assert.deepEqual(x.listing.held, [[["DAI", 20]], [["USDC", 4]]]);
});

test("a supply balance: true zero, and not read", () => {
  assert.equal(market(at.zeroBalance, "dai"), undefined);
  assert.deepEqual(totals(at.zeroBalance), [0, 0, 5, 0]);
  assert.doesNotMatch(at.zeroBalance.notice, PART);

  const x = at.balance;
  assert.deepEqual([market(x, "dai").ctokenBalanceRaw, market(x, "dai").supplyUnderlying], [null, null]);
  assert.deepEqual(totals(x), [null, null, 5, null]);
  noHealth(x);
  assert.match(x.card, /Liquidation line, explain — /);
  assert.equal(x.notice.match(PART)[1], "DAI");
  assert.equal(x.now, null);
});

test("a debt: true zero, and not read", () => {
  assert.deepEqual(totals(at.zeroDebt), [20, 15, 0, null]);
  assert.match(at.zeroDebt.notice, /This position owes nothing/);

  const x = at.debt;
  assert.deepEqual([market(x, "usdc").borrowBalanceRaw, market(x, "usdc").borrowUnderlying], [null, null]);
  assert.deepEqual(totals(x), [20, 15, null, null]);
  noHealth(x);
  assert.match(x.card, /Debt Debt, explain — USDC /);
  assert.ok(says(x, /The USDC debt was not read\. The market's `borrowBalanceStored` gave no answer/));
  assert.match(x.first, /— USDC /);
  assert.match(x.first, /holds 20\.00 DAI of supplied assets ?\. Its USDC debt was not read\./);
  assert.match(x.markdown, /\*\*USDC \(cUSDC\):\*\* — \(borrowBalanceStored not read; 4 USDC at the last/);
  assert.equal(x.notice.match(PART)[1], "USDC");
  assert.doesNotMatch(x.notice + x.card + x.first, /owes nothing|No debt|Closed/);
});

test("an exchange rate: the supply and what needs it, on the page and the listing", () => {
  const x = at.rate;
  assert.deepEqual([market(x, "dai").exchangeRate, market(x, "dai").supplyUnderlying], [null, null]);
  assert.equal(market(x, "dai").ctokenBalanceRaw, "100000000000");
  assert.deepEqual(totals(x), [null, null, 5, null]);
  noHealth(x);
  assert.ok(says(x, /`exchangeRateStored` was not read/));
  for (const card of [x.card, x.listing.card]) {
    assert.match(card, /Supplied (Supplied, explain )?— DAI /);
    assert.doesNotMatch(card, /19\.00/);
  }
  assert.match(x.first, /— DAI /);
  assert.match(x.first, /owes 5\.00 USDC ?\. Its supplied DAI was not read\./);
  assert.deepEqual(x.listing.held[0], [["DAI", null]]);
  assert.deepEqual(x.listing.share, [{ label: "Debt", value: "$4" }]);
  assert.deepEqual(x.listing.shareByTransfer, []);
  assert.deepEqual(at.read.listing.shareByTransfer, ["Collateral"]);
  assert.match(x.markdown, /\*\*DAI \(cDAI\):\*\* — \(exchangeRateStored not read; 1,000 cDAI held\)/);
  assert.doesNotMatch(x.notice, /has no price/);
});

test("a collateral factor: the value stands, the line does not", () => {
  assert.deepEqual(totals(at.factor), [20, null, 5, null]);
  noHealth(at.factor);
  assert.doesNotMatch(at.factor.notice, /collateral factor is zero|counts toward the borrow limit/);
});

test("a debt not read in a market the account's events never name", () => {
  const x = at.elsewhere;
  assert.deepEqual(totals(x), [20, 15, null, null]);
  noHealth(x);
  assert.equal(x.notice.match(PART)[1], "ZRX");
  assert.doesNotMatch(x.notice, /owes nothing/);
});

test("the close factor and the incentive: what a liquidator may do is said only with both and every debt", () => {
  assert.match(at.past.notice, /can repay up to 50% of one borrowed market's debt/);
  assert.match(at.past.notice, /plus 8%/);
  for (const [k, field, line] of [
    ["pastClose", "closeFactor", /close factor — /],
    ["pastIncentive", "liquidationIncentive", /liquidation incentive —/],
  ]) {
    assert.equal(at[k].chain[field], null);
    assert.match(at[k].notice, /\$2 shortfall/);
    assert.doesNotMatch(at[k].notice, /can repay/);
    assert.match(at[k].markdown, line);
  }
  assert.match(at.pastDebt.notice, /\$2 shortfall/);
  assert.doesNotMatch(at.pastDebt.notice, /can repay/);
});
