// A past event does not say the account owed nothing where the live read finds
// a debt the events do not show (components/shared/unlisted-debt-context.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/unlisted-debt-sheet.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("with a debt the events miss, the figures against debt read — and open the reason", () => {
  assert.equal(got.repaid.split("No debt").length - 1, 2, "how far collateral can fall, and the limit used");
  assert.ok(!got.repaidUnlisted.includes("No debt"));
  // Those two and the debt side's total.
  assert.equal((got.repaidUnlisted.match(/>—</g) ?? []).length - (got.repaid.match(/>—</g) ?? []).length, 3);
});

test("an event that leaves a debt the events show reads as it did", () => {
  assert.equal(got.owingUnlisted, got.owing);
});

const unseen = (sheet, keys, noun) => {
  const why = `The ${noun} now owes a debt its events do not show. What it owed after this event is not known.`;
  assert.deepEqual([sheet.debt, sheet.amount, sheet.tip], [{ none: "—" }, null, why]);
  for (const k of keys) assert.deepEqual(sheet[k], { none: "—", why, change: null }, k);
};

test("Aave V3: the debt, health and limits read — where the events miss a debt", () => {
  const { repaid, unlisted, chain, chainListed, owing, owingUnlisted } = got.aave;
  const keys = ["health-factor", "collateral-can-fall", "ltv", "borrowable"];
  assert.deepEqual([repaid.debt.text, repaid["collateral-can-fall"].none, repaid.ltv.text], ["$0", "No debt", "0.00%"]);
  unseen(unlisted, keys, "account");
  assert.deepEqual(chain, chainListed, "a read of the chain at the block, as SparkLend's are, has every debt");
  assert.equal(chain["collateral-can-fall"].none, "No debt");
  assert.deepEqual(owingUnlisted, owing, "an event that leaves a debt reads as it did");
});

test("Morpho: the debt, its LTV and the room to borrow read — where the events miss the debt", () => {
  const { repaid, unlisted, loading, owing, owingUnlisted } = got.morpho;
  const keys = ["ltv", "collateral-can-fall", "borrowable"];
  assert.deepEqual([repaid.ltv.none, repaid["collateral-can-fall"].none], ["No debt", "No debt"]);
  unseen(unlisted, keys, "position");
  unseen(loading, keys, "position");
  assert.deepEqual(unlisted.rate, repaid.rate, "the market's rate stands");
  assert.deepEqual(owingUnlisted, owing);
});
