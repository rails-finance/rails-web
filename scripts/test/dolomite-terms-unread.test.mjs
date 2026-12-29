// A Dolomite risk term whose call did not answer is missing: a dash, or the
// sentence that needs it says so. It is never 0%, "Normal" or "no premium".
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
      "scripts/test/dolomite-terms-unread.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .at(-1),
);
const PART = /The live read left out part of this account's risk terms/;

test("every call answered: a true zero premium and a Normal status are stated", () => {
  const { chain, notice, markdown, markets, page } = at.read;
  assert.equal(chain.balances[0].marginPremium, 0);
  assert.equal(chain.accountStatusLabel, "Normal");
  assert.doesNotMatch(notice, /not read|left out/);
  assert.match(markdown, /\(getAccountStatus\):\*\* Normal/);
  assert.match(markdown, /margin premium 0%/);
  assert.deepEqual([markets.summary.closing, markets.summary.withPremium], [0, 0]);
  assert.match(page, /115\.0% no margin premium/);
  assert.match(page, /5\.0% no spread premium/);
});

test("the stored status", () => {
  const { chain, notice, markdown } = at.status;
  assert.deepEqual([chain.accountStatus, chain.accountStatusLabel], [null, null]);
  assert.match(notice, /Dolomite's stored status for the account was not read\./);
  assert.match(markdown, /\(getAccountStatus\):\*\* — \(not read\)/);
});

test("the account's line: the core's getter, else the override or the global one, else a dash", () => {
  assert.equal(at.forAccount.chain.requiredCollateralization, 1.15);
  const x = at.override;
  assert.equal(x.chain.requiredCollateralization, null);
  assert.equal(x.chain.override.active, null);
  assert.ok(x.hasRisk, "the ratio was read, so it is still stated");
  assert.match(x.rows, /Liquidates on a drop of — Liquidation line — Liquidates at a debt of — /);
  assert.ok(x.receipts.every((s) => /`getMarginRatioForAccount` gave no answer/.test(s)));
  assert.match(x.notice, PART);
  assert.match(x.markdown, /— minimum collateralisation; whether an account override applies was not read/);
  assert.match(at.overrideAlone.tips, /plus a liquidation spread that was not read/);
});

test("the liquidation spread", () => {
  assert.match(at.under.behind, /plus at least 5%/);
  assert.equal(at.spread.chain.liquidationSpread, null);
  assert.match(at.spread.behind, /plus a liquidation spread that was not read/);
  assert.doesNotMatch(at.spread.notice + at.spread.behind + at.spread.tips, /at least 0%/);
  assert.equal(at.spread.markets.risk.liquidationSpread, null);
  assert.doesNotMatch(at.spread.page, / 0%|0\.0% (no|\+)/);
});

test("the margin ratio: the markets page has no read, and the account keeps the core's own line", () => {
  assert.equal(at.ratio.chain.marginRatio, null);
  assert.equal(at.ratio.chain.requiredCollateralization, 1.15);
  assert.ok(at.ratio.markets.stale);
});

test("the earnings rate: no supply rate", () => {
  assert.ok(at.read.chain.balances[0].supplyAprPct > 0);
  assert.ok(at.earnings.chain.balances.every((b) => b.supplyAprPct === null));
  assert.ok(at.earnings.markets.rows.every((m) => m.supplyAprPct === null && m.borrowAprPct > 0));
  assert.match(at.read.notice, /earn up to/);
  assert.doesNotMatch(at.earnings.notice, /earn up to/);
  assert.match(
    at.earnings.notice,
    /The supply rate of TKN was not read, so what the supplied markets earn is not stated\./,
  );
});

test("the premiums, and whether a market is closing", () => {
  const { chain, notice, markdown, markets, page } = at.premium;
  assert.equal(chain.balances[0].marginPremium, null);
  assert.match(notice, PART);
  assert.match(markdown, /margin premium —/);
  assert.equal(markets.summary.withPremium, null);
  assert.ok(markets.rows.every((m) => m.minCollateralization === null));
  assert.doesNotMatch(page, /no margin premium/);
  assert.match(page, /— carry a margin premium/);
  assert.ok(at.spreadPremium.markets.rows.every((m) => m.liquidationSpread === null));
  assert.doesNotMatch(at.spreadPremium.page, /no spread premium/);
  assert.equal(at.closing.markets.summary.closing, null);
  assert.match(at.closing.page, /— closed to new borrowing/);
  assert.match(at.closing.page, /closing: not read/);
  assert.match(at.closing.marketsMarkdown, /\(closing: not read\)/);
  assert.match(at.closing.markdown, /closing: not read/);
  assert.doesNotMatch(at.read.page + at.read.markdown + at.read.marketsMarkdown, /closing: not read/);
});
