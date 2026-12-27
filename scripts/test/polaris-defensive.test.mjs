// Defensive mode's 150% gates opens only (ui-jobs 1024; rails-ops
// TO-DO-polaris-scoping.md §5, "Modes, per market"): the floor every surface
// states and compares against is MCR (115%) in both modes, and 150% appears
// only as what a new position needs to open in defensive mode. The floor line
// (lib/polaris/ratio-format.ts) is tested directly; the card, the listing row,
// the notice, the markets view and the export render the defensive-market
// fixture (polaris-defensive.fixture.mjs) through polaris-defensive.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFENSIVE_ICR } from "./polaris-defensive.fixture.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { polarisFloorLine, polarisFloorWords, POLARIS_DEFENSIVE_FLOOR_NOTE } = await import(
  pathToFileURL(path.join(REPO, "lib/polaris/ratio-format.ts")).href
);

const READ = { defensiveMode: false, mcr: 1.15, defensiveMcr: 1.5 };

test("polarisFloorLine, normal mode: MCR, no note", () => {
  const line = polarisFloorLine(READ);
  assert.equal(line.mcr, 1.15);
  assert.equal(line.defensive, false);
  assert.equal(line.mode, null);
  assert.equal(line.text, "Minimum ratio 115%");
});

test("polarisFloorLine, defensive mode: still MCR, with the defensive-mode note", () => {
  const line = polarisFloorLine({ ...READ, defensiveMode: true });
  assert.equal(line.mcr, 1.15);
  assert.equal(line.defensive, true);
  assert.equal(line.floor, "Minimum ratio 115%");
  assert.equal(line.mode, POLARIS_DEFENSIVE_FLOOR_NOTE);
  assert.equal(line.text, `Minimum ratio 115% · ${POLARIS_DEFENSIVE_FLOOR_NOTE}`);
  assert.doesNotMatch(line.text, /150/);
});

test("polarisFloorWords and a missing read", () => {
  assert.equal(polarisFloorWords(1.15, false).text, "Minimum ratio 115%");
  assert.equal(polarisFloorWords(1.155, false).floor, "Minimum ratio 115.5%");
  assert.equal(polarisFloorLine(null), null);
  assert.equal(polarisFloorLine(undefined), null);
});

const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/polaris-defensive.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&rsquo;/g, "'")
    .replace(/\s+/g, " ");

test("the fixture's CDP sits between the two lines", () => {
  assert.ok(DEFENSIVE_ICR > 1.15 && DEFENSIVE_ICR < 1.5, String(DEFENSIVE_ICR));
});

test("the card and the listing row compare against MCR in defensive mode", () => {
  assert.equal(R.detailMcr, 1.15);
  assert.equal(R.rowMcr, 1.15);
  for (const k of ["card", "row"]) {
    const t = text(R[k]);
    assert.match(t, new RegExp(`Minimum ratio 115% · ${POLARIS_DEFENSIVE_FLOOR_NOTE}`), k);
    assert.doesNotMatch(t, /Minimum ratio 150/, k);
    assert.doesNotMatch(t, /Below the minimum ratio/, k);
    assert.match(R[k], /data-figure="defensive-mode"/, k);
  }
  // The 130% ratio is not drawn red.
  assert.doesNotMatch(R.card, /text-red-500[^>]*>130/);
});

test("the notice: 150% is the open gate, and 130% is over the liquidation line", () => {
  const t = text(R.notice);
  assert.doesNotMatch(t, /anyone can liquidate/);
  assert.match(
    t,
    /Defensive mode is on: borrowing, withdrawing and closing with debt are blocked\. A new position needs 150% to open/,
  );
});

test("the markets view: the minimum stays 115%, with the open gate as its note", () => {
  const t = text(R.markets);
  assert.match(t, /Minimum ratio 115% a new position needs 150% to open/);
  assert.doesNotMatch(t, /Minimum ratio 150/);
  assert.doesNotMatch(t, /minimum rises/);
});

test("a failed DEFENSIVE_MODE_MCR() read leaves the markets view's open-gate note out", () => {
  const t = text(R.marketsNoGate);
  assert.match(t, /Minimum ratio 115%/);
  assert.doesNotMatch(t, /needs 0% to open/);
  assert.doesNotMatch(t, /a new position needs 0/);
});

test("a failed MCR() read leaves the export's minimum out of the collateral ratio line", () => {
  const line = R.markdownNoMcr.split("\n").find((l) => l.startsWith("- **Collateral ratio:**"));
  assert.ok(line, "the collateral ratio line is present");
  assert.doesNotMatch(line, /minimum/);
  assert.doesNotMatch(R.markdownNoMcr, / 0%/);
  const withMcr = R.markdown.split("\n").find((l) => l.startsWith("- **Collateral ratio:**"));
  assert.match(withMcr, /\(minimum 115(\.00)?%\)/);
});

test("the export and the receipts name MCR() as the floor", () => {
  assert.match(
    R.markdown,
    /\*\*Market mode:\*\* defensive — minimum ratio 115%; borrowing, withdrawing and closing with debt are blocked, and a new position needs 150% to open/,
  );
  assert.match(R.markdown, /\*\*Collateral ratio:\*\* 130\.0% \(minimum 115%\)/);
  assert.match(R.mcrReceipt.via, /· MCR\(\) @ head/);
  assert.match(R.mcrReceipt.summary, /DEFENSIVE_MODE_MCR\(\) \(150%\)/);
  assert.match(R.modeReceipt.summary, /borrowing, withdrawing and closing with debt are blocked/);
});

test("a market figure that was not read is said to be, and none reads as zero", () => {
  const { collUsd, card, notice, markdown } = R.unread;
  assert.equal(collUsd, null);
  assert.match(notice, /Whether the market is in defensive mode was not read\./);
  assert.match(markdown, /Interest rate in force:\*\* not read \(not read primary \+ not read safety\)/);
  assert.match(markdown, /Market mode:\*\* not read; reserve-to-debt ratio not read/);
  assert.match(markdown, /bonding curve not read × ETH\/USD not read/);
  for (const said of [text(card), text(notice), markdown])
    assert.doesNotMatch(said, /(?<![\d.])0(\.0+)?%|\$0\b|NaN|null/);
});

test("with the feed's price unread, what needs it is not stated and the other prices are", () => {
  assert.equal(R.noFeed.equity, null);
  assert.ok(R.noFeed.collUsd > 0);
  assert.match(
    R.noFeed.markdown,
    /pETH price \(protocol feed\):\*\* not read — bonding curve [\d.]+ ETH per pETH × ETH\/USD \$[\d,.]+/,
  );
  assert.doesNotMatch(R.noFeed.markdown, /Equity at the feed/);
});
