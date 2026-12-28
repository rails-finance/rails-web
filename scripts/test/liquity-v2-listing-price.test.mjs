// The Liquity V2 listing asks for each branch's price and shows the collateral
// in dollars at it, with the price and the time it was read in the title. A
// server that answers without the field leaves the row with no dollars.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-v2-listing-price.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

test("the collateral's dollars are the amount at the branch's price, and the title says when it was read", () => {
  assert.ok(got.priced.length > 0);
  for (const d of got.priced) {
    assert.equal(d.usd, "40005");
    assert.equal(d.text, "≈ $40K");
    assert.equal(
      d.title,
      "At $4,000.50 per wstETH, the branch's price in Liquity V2's price feed, read 28 Dec 2026 04:18 UTC.",
    );
  }
});

test("with no price kept the row says so, and never shows the value at the last event", () => {
  assert.ok(got.none.length > 0);
  for (const d of got.none) assert.deepEqual(d, { title: "The branch's price did not load.", usd: "none", text: "—" });
});

test("an answer without the field, and a closed Trove, draw no dollars", () => {
  assert.deepEqual(got.without, []);
  assert.deepEqual(got.closed, []);
});

test("the listing asks for the price, no other caller does, and the proxy passes on only livePrice=1", () => {
  assert.deepEqual(got.asked, ["1", null, "1", null, null]);
});
