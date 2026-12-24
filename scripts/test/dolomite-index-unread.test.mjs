// A Dolomite market whose interest index was not read: its balance and debt
// are a dash whose receipt says so, and every total they feed is missing. A
// read that did not answer at all is the same, and so are rows built with no read
// asked for: none draws the par in the balance's place.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { read, failed, down } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/dolomite-index-unread.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);
const words = (t) => t.replace(/\s+/g, " ");
const says = (page) => page.receipts.filter((s) => /interest index was not read/.test(s)).length;

test("an index that was read gives par × index, and the side's dollars", () => {
  assert.equal(read.index, "1250000000000000001");
  assert.deepEqual(read.legs, [
    ["12500000000000000010", false],
    ["25000000000000000020", false],
    ["4500000000000000003", false],
    ["6000000000000000004", false],
  ]);
  assert.match(words(read.card.text), /Collateral \$75\.00 /);
  assert.match(words(read.card.text), /Debt \$21\.00 /);
  assert.equal(says(read.card), 0);
  assert.deepEqual(read.share, [{ label: "Collateral", value: "$25" }]);
  assert.ok(read.rate.avg);
});

test("a failed index leaves the amounts it scales missing, and the other market's as read", () => {
  assert.equal(failed.index, null);
  assert.deepEqual(failed.legs, [
    [null, true],
    ["25000000000000000020", false],
    [null, true],
    ["6000000000000000004", false],
  ]);
  assert.match(words(failed.card.text), /Collateral — AAA .*25\.00 .*Debt — AAA .*6\.00 /);
  assert.doesNotMatch(failed.card.text, /\$/);
  assert.ok(says(failed.card) >= 2);
  assert.match(words(failed.single.text), /Collateral — AAA /);
  assert.doesNotMatch(failed.single.text, /10\.00|\(par\)|\$/);
  assert.ok(says(failed.single) >= 1);
  assert.match(failed.markdown, /\*\*AAA \(market 0\):\*\* — AAA \(the market's interest index was not read\)/);
  assert.match(failed.markdown, /\*\*BBB \(market 1\):\*\* 25 BBB/);
  assert.deepEqual(failed.share, []);
  assert.equal(failed.rate, null);
});

test("the account's live balance replaces the dash", () => {
  assert.deepEqual(failed.live, [["12500000000000000000", false]]);
});

test("a market read with no answer at all is a dash on every line, and the share image has no figure", () => {
  assert.deepEqual(down.legs, Array(4).fill([null, true]));
  assert.match(words(down.single.text), /Collateral — AAA /);
  assert.doesNotMatch(down.single.text, /10\.00|\(par\)|\$/);
  assert.ok(says(down.single) >= 1);
  assert.deepEqual(down.share, []);
});

test("one leg unread, the share image states no figure for its side", () => {
  assert.deepEqual(failed.shareTwo, []);
  assert.deepEqual(
    read.shareTwo.map((s) => s.label),
    ["Collateral", "Debt"],
  );
});

test("rows built with no read asked for are dashes, and never the par", () => {
  assert.deepEqual(read.unasked, [[null, true]]);
  assert.deepEqual(read.storedWithout, [[null, true]]);
  assert.deepEqual(read.storedWith, [[`11${"0".repeat(18)}`, false]]);
});
