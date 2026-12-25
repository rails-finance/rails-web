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

const whyIn = (symbol, noun = "account") =>
  `The latest read finds debt in ${symbol} that the ${noun}'s events do not show, and they do not say where it came from or when it began. So the whole debt here is not known.`;
const dashes = (html) => (html.match(/>—</g) ?? []).length;

test("Compound V2: with a debt the events miss, every figure against debt reads —", () => {
  assert.equal(got.repaid.split("No debt").length - 1, 2, "how far collateral can fall, and the limit used");
  for (const [was, now] of [
    [got.repaid, got.repaidUnlisted],
    [got.owing, got.owingUnlisted],
  ]) {
    assert.ok(!now.includes("No debt"));
    // How far collateral can fall, the limit used, the account's liquidity and the debt side's total.
    assert.equal(dashes(now) - dashes(was), 4);
  }
});

const unseen = (sheet, keys, why) => {
  assert.deepEqual([sheet.debt, sheet.amount, sheet.tip], [{ none: "—" }, null, why]);
  for (const k of keys) assert.deepEqual(sheet[k], { none: "—", why, change: null }, k);
};

test("Aave V3: the debt, health and limits read — where the events miss a debt", () => {
  const { repaid, unlisted, chain, chainListed, owing, owingUnlisted, owingOrdered, noAccount } = got.aave;
  const keys = ["health-factor", "collateral-can-fall", "ltv", "borrowable"];
  assert.deepEqual([repaid.debt.text, repaid["collateral-can-fall"].none, repaid.ltv.text], ["$0", "No debt", "0.00%"]);
  unseen(unlisted, keys, whyIn("DAI"));
  assert.deepEqual(unlisted.owed, []);
  assert.deepEqual(chain, chainListed, "a read of the chain at the block, as SparkLend's are, has every debt");
  assert.equal(chain["collateral-can-fall"].none, "No debt");
  // The debt the events do show keeps its row and its amount.
  assert.equal(owing["health-factor"].text, "2.49");
  for (const sheet of [owingUnlisted, owingOrdered]) {
    unseen(sheet, keys, whyIn("DAI"));
    assert.deepEqual([sheet.rows, sheet.owed], [owing.rows, [["USDC", owing.amount]]]);
  }
  unseen(noAccount, ["health-factor", "ltv"], whyIn("DAI"));
});

test("Morpho: the debt, its LTV and the room to borrow read — where the events miss the debt", () => {
  const { repaid, unlisted, loading, owing, owingUnlisted, loan } = got.morpho;
  const keys = ["ltv", "collateral-can-fall", "borrowable"];
  assert.deepEqual([repaid.ltv.none, repaid["collateral-can-fall"].none], ["No debt", "No debt"]);
  for (const sheet of [unlisted, loading]) {
    assert.match(sheet.tip, /the position's events do not show/);
    unseen(sheet, keys, sheet.tip);
  }
  assert.deepEqual(unlisted.rate, repaid.rate, "the market's rate stands");
  unseen(owingUnlisted, keys, whyIn(loan, "position"));
  assert.deepEqual([owingUnlisted.rows, owingUnlisted.owed], [owing.rows, [[loan, owing.amount]]]);
  assert.equal(owingUnlisted.before, "—", "nor is the whole debt before it known");
});

test("Compound V3: a row that states the base balance keeps its figures", () => {
  const { stated, replayed } = got.v3;
  assert.deepEqual(stated[1], stated[0]);
  unseen(replayed[1], ["collateral-can-fall", "limit-used"], replayed[1].tip);
  assert.deepEqual(
    replayed[1].owed.map((x) => x[1]),
    [replayed[0].amount],
  );
});

test("a group's 0 after its last event reads — for the debt the events miss, and stays for another", () => {
  assert.deepEqual(got.group.listed.after, { DAI: "0", USDC: "0", GHO: "20" });
  assert.deepEqual(got.group.unlisted, { total: "—", after: { DAI: "—", USDC: "0", GHO: "20" } });
  // The missing debt; another asset; a balance the events do show; one read at the block; a supply.
  assert.deepEqual(got.ends, [null, "0", "3", "0", "0"]);
});
