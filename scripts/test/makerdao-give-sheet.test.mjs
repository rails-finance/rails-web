// A Maker vault's ownership transfer draws the vault it handed over: both balances, moved by nothing.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/makerdao-give-sheet.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a transfer's sheet states the collateral and the debt it left as they were", () => {
  const said = out.give.sides.flatMap((s) => s.said);
  assert.equal(said.length, 4);
  for (const s of said) {
    assert.match(s, /A transfer changes the owner and moves no (collateral|debt)/);
    assert.doesNotMatch(s, /this frob|after − change/);
  }
  for (const s of out.give.sides) delete s.said;
  assert.deepEqual(out.give, {
    sides: [
      { side: "collateral", rows: 0, before: "100", after: "100", total: "$200,000" },
      { side: "debt", rows: 0, before: "121,158.21", after: "121,158.21", total: "$121,158" },
    ],
    panels: ["risk", "limits"],
  });
});

test("a transfer whose balances did not load draws no sheet", () => assert.equal(out.unread, null));
