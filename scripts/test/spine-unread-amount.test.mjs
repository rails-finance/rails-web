// On the timeline's spine an amount whose token's decimals were not read is a
// "—" beside the token's icon, its reason in the title and the accessible name.
// The other token's amount stands, and a leg of 0 draws nothing.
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
      file("scripts/test/spine-unread-amount.render.mjs"),
    ],
    { cwd: fileURLToPath(root), encoding: "utf8" },
  ),
);
const text = (html) => html.replace(/<span[^>]*hidden[^>]*>[^<]*<\/span>/g, "").replace(/<[^>]*>/g, " ");
const WHY = "Not stated: the decimals of WETH were not read. Reload to try again.";
const dashes = (html, why) => html.split(`aria-label="${why}" title="${why}"`).length - 1;

for (const [name, { read, unread }] of Object.entries(got.rows))
  test(`${name}: the unread amount is one "—" with the reason, and the other stands`, () => {
    assert.match(text(read), /2\.5/);
    assert.doesNotMatch(read, /—/);
    // The spoken legs too; the drawing's paths hold a 2.5 of their own.
    assert.doesNotMatch(unread.replace(/<svg.*?<\/svg>/g, ""), /2\.5/);
    assert.equal(text(unread).match(/—/g)?.length, 1);
    assert.equal(dashes(unread, WHY), 1);
    if (read.includes("700")) assert.match(text(unread), /700/);
  });
test("a leg of 0 draws no dash, and a contract that states none promises no reload", () => {
  assert.doesNotMatch(got.nothing, /—/);
  assert.equal(dashes(got.stated, "Not stated: the contract of WETH states no decimals."), 1);
});
