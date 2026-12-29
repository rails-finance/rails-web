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
    assert.equal(d.title, "At $4,000.50 per wstETH, worked out from Chainlink's feeds, read 28 Dec 2026 04:18 UTC.");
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

test("the listing asks for the price, its draft count and other callers do not, and the proxy passes on only livePrice=1", () => {
  assert.deepEqual(got.asked, ["1", null, null, "1", null, null]);
});

test("a price read up to 10 minutes before the page carries no mark", () => {
  assert.deepEqual(got.recent.marks, []);
});

test("an older price carries the Old price mark, with the time it was read", () => {
  const d = new Date(got.old.at * 1000).toISOString();
  assert.ok(got.old.marks.length > 0);
  for (const m of got.old.marks) {
    assert.match(m, /^Old price: The wstETH price was read \d{1,2} \w{3} \d{4} \d\d:\d\d UTC\.$/);
    assert.ok(m.includes(d.slice(11, 16)));
  }
});

test("collateral sorts by its dollars, from an old link by token count too", () => {
  assert.deepEqual(got.sorts, [
    ["collUsd", "asc"],
    ["collUsd", "desc"],
    ["debt", "desc"],
  ]);
});
