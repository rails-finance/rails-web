// A Compound V3 withdrawal that states no balance after it: neither side of
// its sheet or its cells reads "None" or $0, its sentence names no lent
// balance, and the events around it keep theirs (ui-jobs 1310).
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
      "scripts/test/compound-v3-unread-card.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 },
  )
    .trim()
    .split("\n")
    .at(-1),
);
const NOT_READ = { none: "Not read" };

test("the sheet says the balance was not read, on both sides, whether or not the page asks again", () => {
  for (const { sides, risk } of [at.b30, at.ethereum]) {
    assert.deepEqual(
      sides.map((s) => s.total),
      [NOT_READ, NOT_READ],
    );
    assert.ok(risk.length > 0 && risk.every((r) => r.none === "Not read on this page"));
  }
});

const WHY = ["The event states no balance after it."];

test("with the history not read, the Debt cell says the debt was not read, and why", () => {
  for (const name of ["b30-failed", "supply-failed", "coll-failed"]) {
    const { sheet, cells } = at[name];
    assert.equal(sheet, null, name);
    assert.deepEqual([cells.debt.none, cells.debt.sub], ["Not read", WHY], name);
  }
});

test("a balance the event states still says what is owed, or None", () => {
  assert.equal(at["owes-failed"].cells.debt.after, "300");
  for (const name of ["b0-failed", "b60-failed"]) assert.equal(at[name].cells.debt.none, "None", name);
});

test("the sentence takes no part of an unread balance as lent, borrowed or repaid", () => {
  const said = (name) => at[name].said.L4.map((l) => l.text);
  const unread = "The account's base balance after it was not read.";
  assert.deepEqual(said("b30-failed"), ["The account withdrew 504,487 USDC from the USDC market.", unread]);
  assert.deepEqual(said("supply-failed"), ["The account supplied 200 USDC to the USDC market.", unread]);
});

test("the events before and after it keep their figures", () => {
  for (const [id, after] of [
    ["b0", "500,000"],
    ["b60", "100"],
  ]) {
    assert.equal(at[id].sides[0].total.text, `$${after}`);
  }
});
