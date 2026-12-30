// On a Lido transaction of several transfers, the stake before it, the rows and
// the stake after it add up, on each transfer's sheet and on their group's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { txs, selfGroup, unrated, ownUnrated } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/lido-sheet-adds-up.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 26 },
  ),
);

/** A printed exact figure in wei, signed as its text is. */
const wei = (value, text = "") => {
  const [whole, part = ""] = value.replace(/[,+\u2212-]/g, "").split(".");
  const n = BigInt(whole + part.padEnd(18, "0"));
  return text.startsWith("\u2212") ? -n : n;
};
/** What the rows moved in ETH: stETH as it stands, wstETH by its worth. */
const movedOf = (rows) =>
  rows.filter((r) => r.symbol !== "wstETH" && !/interest/.test(r.key)).reduce((t, r) => t + wei(r.value, r.text), 0n);
// What stake-after.ts allows for rounding, a row (ROUNDING_WEI).
const close = (a, b, rows, what) => {
  const off = a > b ? a - b : b - a;
  assert.ok(off <= 10n * BigInt(rows + 1), `${what}: ${a} against ${b}, ${off} wei apart`);
};

test("before, the rows and after add up on every transfer's sheet", () => {
  assert.ok(txs.length > 20, `${txs.length} transactions of several transfers`);
  for (const t of txs)
    for (const [i, s] of t.sheets.entries()) {
      assert.ok(s, `${t.tx} has a sheet`);
      close((s.before ? wei(s.before) : 0n) + movedOf(s.rows), wei(s.after), t.moved.length, `${t.tx} transfer ${i}`);
    }
});

test("a wrap's two legs cancel, each on a row", () => {
  const wraps = txs.filter((t) => t.moved.every((m) => /wrapped/.test(m.kind)));
  assert.ok(wraps.length > 5);
  for (const t of wraps)
    for (const s of t.sheets) {
      close(movedOf(s.rows), 0n, 2, t.tx);
      assert.equal(s.rows.filter((r) => /in 1 other transfer$/.test(r.label)).length, 1);
    }
});

test("a transaction's group counts each transfer once", () => {
  for (const t of txs)
    close(
      movedOf(t.group.rows),
      t.moved.reduce((a, m) => a + BigInt(m.wei), 0n),
      t.moved.length,
      `${t.tx} group`,
    );
  const five = txs.find((t) => t.moved.length === 5);
  assert.deepEqual(five.group.rows.at(-1).text, "\u22125,000");
});

test("a transfer to self is on its sheet and in no group's sum", () => {
  const { sheets, moves, group, sent } = selfGroup;
  assert.equal(sheets[0].rows.find((r) => r.key.startsWith("moved-")).text, "0.5");
  assert.ok(moves.length > 0 && moves.every((m) => m === 0), JSON.stringify(moves));
  assert.equal(sent.direction, "out");
  assert.equal(movedOf(group.rows), -BigInt(sent.amount), JSON.stringify(group.rows));
});

test("the other transfers' worth counts those a report rates and says how many are left out", () => {
  const [moved, worth] = unrated.one;
  assert.match(moved.label, / in 3 other transfers$/);
  assert.equal(worth.label, "Worth in ETH, 1 transfer left out");
  assert.equal(worth.text, "+2.3");
  assert.match(worth.says, /One that no report rates is left out\.$/);
  assert.match(
    worth.summary,
    /The shares of 2 transfers, .* No report rates one more transfer, left out of the sum\.$/,
  );
  // Its parts are every transfer it stands for: a group counts the one left out.
  assert.deepEqual([worth.inputs, worth.parts], [2, 3]);
  assert.deepEqual([unrated.none[1].label, unrated.none[1].text], ["Worth in ETH", "+2.3"]);
  assert.equal(unrated.all.length, 2);
  assert.deepEqual([unrated.all[1].label, unrated.all[1].text, unrated.all[1].parts], ["Worth in ETH", "\u2014", 2]);
  assert.match(unrated.all[1].says, /^No oracle report rates the transaction's other transfers/);
  assert.equal(unrated.all[1].tip, unrated.all[1].says);
  assert.match(worth.tip, /^Those transfers' shares in ETH/);
});

test("a wstETH transfer no report rates says so in place of its worth, and its group says how many it leaves out", () => {
  assert.equal(ownUnrated.rows[1].text, "\u2014");
  assert.match(ownUnrated.rows[1].says, /^No oracle report rates this transfer/);
  assert.equal(ownUnrated.rows[1].tip, ownUnrated.rows[1].says);
  const [moved, worth] = ownUnrated.group;
  assert.match(moved.text, /^\u2212[\d.]+$/);
  assert.equal(worth.text, "\u2014");
  assert.equal(worth.says, "No oracle report rates these transfers, so their worth in ETH is not given.");
  const [, part] = ownUnrated.withRated;
  assert.deepEqual([part.text, part.symbol], ["\u22121.2", "ETH"]);
  assert.match(part.label, /, 2 transfers left out$/);
  assert.match(part.says, /2 that no report rates are left out\.$/);
});
