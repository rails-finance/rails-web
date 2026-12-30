// The receipts the overview tips list under their words: each names its own
// deployment's contracts, Moonwell's collateral factor reads as it did before
// Compound V2 shared its builder, with its words added, and a figure whose value has no recorded
// source gets no receipt. Built in scripts/test/tip-receipts.render.mjs, run
// through tsx because the builders import through `@/`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMPTROLLER_POSITION_NOTES } from "../../lib/comptroller/receipt-notes.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/tip-receipts.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("Moonwell's collateral factor receipt reads as it did before the shared builder", () => {
  const { words, ...receipt } = got.moonwell;
  assert.equal(words.says, COMPTROLLER_POSITION_NOTES.factor.says);
  assert.deepEqual(receipt, {
    kind: "chain",
    pclass: "state",
    verify: { kind: "recompute", text: "Re-run the Comptroller.markets eth_call against any node" },
    summary:
      "WETH collateral factor — the Comptroller's markets entry for the WETH market, read at the latest block: the share of an entered supply's oracle value the account may borrow against, and the line it is liquidated at.",
    contract: { name: "Comptroller", address: got.addresses.moonwellComptroller },
    via: "GET /api/chain/moonwell/position · Comptroller.markets(mToken).collateralFactorMantissa @ head",
  });
  assert.match(got.moonwellStamped.via, /block 24,000,000/);
});

test("Compound V2's collateral factor names Compound's Comptroller and the market's cToken", () => {
  assert.equal(got.compoundV2.contract.address, got.addresses.compoundComptroller);
  assert.notEqual(got.addresses.compoundComptroller.toLowerCase(), got.addresses.moonwellComptroller.toLowerCase());
  assert.match(got.compoundV2.via, /^GET \/api\/chain\/compound-v2\/position · Comptroller\.markets\(cToken\)/);
  assert.deepEqual(got.compoundV2.inputs[0].contract, { name: "cDAI", address: got.addresses.cdai });
  assert.equal(got.moonwell.inputs, undefined);
});

test("Liquity V2's Max LTV cites BorrowerOperations' immutable MCR, with no block", () => {
  const weth = got.mcr["liquity-v2"].WETH;
  assert.equal(weth.prov.contract.name, "BorrowerOperations");
  assert.equal(weth.prov.contract.address, "0x372abd1810eaf23cb9d941bbe7596dfb2c46bc65");
  assert.equal(weth.prov.formula, "1 ÷ MCR");
  assert.match(weth.prov.summary, /^Max LTV, 90\.91% — 1 ÷ the MCR of 110%/);
  assert.match(weth.prov.summary, /sets MCR once, in its constructor/);
  assert.equal(weth.prov.source, undefined);
});

test("Asymmetry's MCR is dated by the recorded read and claims no fixed value", () => {
  const b = got.mcr.asymmetry.tBTC.prov;
  assert.equal(b.contract.address, "0xda9af112edfd837eebc1780433481426a52556e0");
  assert.equal(b.source.block, 26_399_084);
  assert.match(b.summary, /Read at block 26,399,084\.$/);
  assert.doesNotMatch(b.summary, /constructor|cannot change/);
  for (const [sym, x] of Object.entries(got.mcr.asymmetry))
    assert.match(x.prov.contract.address, /^0x[0-9a-f]{40}$/, sym);
});

test("Basedollar's MCR gets no receipt: its read is dated by a day, with no block", () => {
  for (const [sym, x] of Object.entries(got.mcr.basedollar)) assert.equal(x.prov, null, sym);
});

test("Ebisu's MCR names the branch manager and the log that set it; a branch with no recorded log has none", () => {
  const weeth = got.mcr.ebisu.weETH.prov;
  assert.equal(weeth.contract.name, "EbisuBranchManager");
  assert.equal(weeth.contract.address, "0xc0b550a3c6b81521da89562dac10f331d7d3de40");
  assert.equal(weeth.kind, "chain");
  assert.equal(weeth.source.block, 24_160_712);
  assert.match(weeth.summary, /^Minimum collateral ratio, 120% — /);
  assert.equal(got.mcr.ebisu.WBTC.prov.source.block, 24_160_701);
  for (const sym of ["sUSDe", "LBTC", "stcUSD"]) assert.equal(got.mcr.ebisu[sym].prov, null, sym);
});

test("Lido Lend's LLTV names the core and states no creation block", () => {
  assert.equal(got.lidoLend.contract.address, "0x026a770badc7126c7252ef8d407e5b9c56147491");
  assert.equal(got.lidoLend.source, undefined);
  assert.doesNotMatch(got.lidoLend.summary, /block/);
  assert.equal(got.lidoLend.inputs[1].value, "980000000000000000");
});
