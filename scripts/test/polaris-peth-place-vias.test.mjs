// lib/polaris/peth-provenance.ts — the via lines of the receipts the Polaris
// places section (C24·polaris) and the map's boxes' "now" lines share
// (ui-jobs 899): each names the log and field, or the head calls, its figure
// comes from, after the custody segment the receipt drops. The receipts
// import through `@/`, so they run in tsx (polaris-peth-place-vias.render.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { via, checks } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-place-vias.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const LEAD = "GET /api/polaris/peth/<address>";
// What the receipt shows: the via less its first " · " segment
// (components/shared/provenance.tsx).
const shown = (v) => v.split(" · ").slice(1).join(" · ");

const WANT = {
  pethHeld: "balanceOf(address) @ head",
  fpethHeld: "balanceOf(address) @ head",
  vpethHeld: "balanceOf(address) @ head",
  svpethHeld: "balanceOf(address) @ head",
  svpethVpeth: "convertToAssets(balanceOf(address)) @ head",
  pethSpot: "balanceOf(address) and currentPrice() @ head",
  pethFloor: "balanceOf(address) and floorPrice() @ head",
  fpethFloor: "balanceOf(address) and floorPrice() @ head",
  cdp: "CDPUpdated · _newColl",
  cdpTotal: "CDPUpdated · _newColl",
  cdpTotalStored: "CDPUpdated · _newColl",
  sp: "DepositUpdated · _stashedBcTokens",
  spTotal: "DepositUpdated · _stashedBcTokens",
  spTotalStored: "DepositUpdated · _stashedBcTokens",
  loan: "LoanOpened.fpCollateral and LoanAdjusted.collChange",
  loanTotal: "LoanOpened.fpCollateral and LoanAdjusted.collChange",
  loanTotalStored: "LoanOpened.fpCollateral and LoanAdjusted.collChange",
  lpTotal: "balanceOf(address), totalSupply() and balances(0) or getReserves() @ head",
  lpCurve: "balanceOf(address), totalSupply() and balances(0) @ head",
  lpPolar: "balanceOf(address), totalSupply() and getReserves() @ head",
  lpWeth: "balanceOf(address), totalSupply() and getReserves() @ head",
};

test("every place receipt's via: the custody lead, then the figure's log and field or head calls", () => {
  assert.deepEqual(Object.keys(via).sort(), Object.keys(WANT).sort());
  for (const [k, v] of Object.entries(via)) {
    assert.equal(v, `${LEAD} · ${WANT[k]}`, k);
    assert.equal(shown(v), WANT[k], k);
  }
});

test("no place receipt's via names a stored table, the batching tool or the stored ledger", () => {
  for (const [k, v] of Object.entries(via)) assert.doesNotMatch(shown(v), /polaris_|Multicall3|stored ledger/, k);
});

test("the CDP and deposit check lines name the log's field", () => {
  assert.equal(checks.cdp, "To check: open the transaction and read CDPUpdated's _newColl.");
  assert.equal(checks.sp, "To check: open the transaction and read DepositUpdated's _stashedBcTokens.");
});
