// A position page whose server seeded the timeline beside a failed positions
// read (lib/shared/position-tail-page-data.ts, `positionsFailed`), on Aave V3
// and Compound V3, rendered on the server by positions-leg.render.mjs: the
// rows are drawn, the card slot above them holds the card's skeleton while
// the client reads the positions leg, and no "has no position" line stands.
// Once the client's read fails too, the slot is the index notice with Retry.
// A positions read that answered with no row keeps the page's empty line, and
// PWN's `?loan=` slices the rows while its roster is pending.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let raw = null;
const RAW = () =>
  (raw ??= JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/positions-leg.render.mjs",
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  ));

const rows = (html) => (html.match(/data-event-number="/g) ?? []).length;

for (const [name, key] of [
  ["Aave V3", "aaveV3"],
  ["Compound V3", "compoundV3"],
]) {
  test(`${name}: a failed positions read beside a seeded timeline draws the rows under the card slot`, () => {
    const html = RAW()[key];
    assert.equal(rows(html), RAW()[`${key}Rows`]);
    const slot = html.indexOf('data-positions-leg="pending"');
    assert.ok(slot >= 0, "the card slot holds the card's skeleton");
    assert.ok(slot < html.indexOf('data-event-number="'), "the slot stands above the rows");
    assert.doesNotMatch(html, /has no .{0,80}position/);
    assert.doesNotMatch(html, /data-index-down="empty"/, "the history slot states no outage");
  });
}

test("the card slot, once the client's positions read failed, is the index notice with Retry", () => {
  const html = RAW().failedSlot;
  assert.match(html, /data-positions-leg="failed"/);
  assert.match(html, /data-index-down="empty"/);
  assert.match(html, /The index did not answer\./);
  assert.match(html, />Retry<\/button>/);
});

test("a positions read that answered with no row keeps its line beside rows the timeline answered", () => {
  assert.match(RAW().compoundV3Empty, /has no .{0,80}position/);
  assert.doesNotMatch(RAW().compoundV3Empty, /data-positions-leg=/);
  assert.match(RAW().pwnEmpty, /No loan captured for this wallet\./);
  assert.doesNotMatch(RAW().pwnEmpty, /data-positions-leg=/);
});

test("PWN: with the roster pending, ?loan= slices the rows to that loan", () => {
  const html = RAW().pwnPendingLoan;
  // Loan 7's two rows of the three; loan 8's is left out.
  assert.equal(rows(html), 2);
  assert.match(html, /data-positions-leg="pending"/);
});
