/* SparkLend: the act that leaves an account holding and owing nothing says it
 * closed the position. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/spark-closing-prose.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("each act that can empty an account says it closed the position", () => {
  for (const key of ["withdraw", "gateway", "transfer", "repay", "liquidation"]) {
    assert.equal(got[key].at(-1), "hf.closed", key);
    assert.ok(!got[key].includes("hf.none"), key);
  }
  assert.match(JSON.stringify(got.words), /This closed the position: the account holds nothing and owes nothing\./);
});

test("an account that still holds something is not closed", () => {
  assert.ok(!got.stillSupplies.includes("hf.closed"));
  assert.equal(got.debtCleared.at(-1), "hf.none");
});

test("a supply, or an act whose account was not read, does not say it", () => {
  assert.ok(!got.supply.includes("hf.closed"));
  assert.ok(!got.unread.includes("hf.closed"));
});

test("an event says what else its transaction did, with who sent it where that was not the owner", () => {
  assert.ok(!got.alone.some((t) => /transaction/.test(t)), JSON.stringify(got.alone));
  assert.equal(got.besideBorrow[1], "The same transaction also borrowed USDS.");
  assert.equal(got.withdrawn[1], "The same transaction also repaid USDS.");
  assert.equal(
    got.byOther[1],
    "Another account sent this for the owner, which needs no approval. The transaction also borrowed USDS.",
  );
});

test("a fall to liquidation is rounded down to a tenth of a percent", () => {
  // A health factor of 3 leaves 66.67% and one of 1.5 leaves 33.33%.
  assert.equal(got.fall, "Collateral value could now fall 66.6% against the debt before liquidation, up from 33.3%.");
  // 1.25 leaves a hair under 20% as a float, which must not print as 19.9%.
  assert.equal(got.exactFall, "Collateral value could now fall 50% against the debt before liquidation, up from 20%.");
});
