// The price chart's heading beside a pane: a series that draws a band names it,
// and says there is nothing to show only where it draws neither a level nor a
// band. The states are drawn in scripts/test/price-lines-heading.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/price-lines-heading.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("a series with a band and no level names the band once the reads have answered", () => {
  assert.match(got.banded, /data-flow-band-name=""[^>]*>.*Soft-liquidation bands/);
  assert.doesNotMatch(got.banded, /to show/);
  assert.doesNotMatch(got.banded, /data-flow-level-toggle/);
  // With no word from the page the band's own label names it.
  assert.match(got.unworded, /data-flow-band-name=""[^>]*>.*Band/);
});

test("the button asks for what the page's reads draw", () => {
  assert.match(got.unasked, /data-flow-level-toggle="ask"/);
  assert.match(got.unasked, /Show soft-liquidation bands.*Not loaded until you ask/);
  assert.match(got.bandless, /No soft-liquidation bands to show/);
});

test("a page that names nothing asks for the liquidation price", () => {
  assert.match(got.priceUnasked, /Show liquidation price.*Not loaded until you ask/);
  assert.match(got.priceNone, /No liquidation price to show/);
});

test("a series with fewer than two days to draw gives its figure and the reason in words", () => {
  assert.match(
    got.inWords,
    /Today's debt to collateral ratio is 45\.3%, the only day with a figure, so there is no line to draw\. No figure on 4 of the other days: sUSDe has no recent price\./,
  );
  assert.match(
    got.closedDay,
    /On \d+ \w+ '\d+ the WETH price was .*, the only day with a figure, so there is no line to draw\.$/,
  );
  assert.match(
    got.noDay,
    /No day has a figure for the debt to collateral ratio, so there is no line to draw\. No figure on any day: sUSDe has no recent price\./,
  );
  assert.match(got.unread, /No figure on any other day: not read yet\./);
  assert.equal(got.twoDays, null);
});

test("beside the words the day's liquidation line or band stands, or that it has none", () => {
  assert.match(got.levelled, /Liquidation line: 92\.0%\.$/);
  assert.match(got.levelless, /Liquidation line: —, none to show for today\.$/);
  assert.match(got.bandWords, /Band: 1,900.* → 1,700.*\.$/);
});
