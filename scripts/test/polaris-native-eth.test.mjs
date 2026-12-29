// On Polaris's pages the mark beside a figure is its name's: native ETH's
// beside "ETH", WETH's beside "WETH". Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { bundle, launch, openPage, REPO, shell } from "./dom-harness.mjs";

const R = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-native-eth.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const only = (marks, mark, what) => {
  assert.ok(marks.length > 0, `${what}: draws a mark`);
  assert.deepEqual([...new Set(marks)], [mark], what);
};

test("the native address is the one the shared icon knows", () => assert.equal(R.sentinel, true));

test("a pETH account's ETH figures draw ETH's mark", () => {
  only(R.card, "eth", "the card");
  only(R.places, "eth", "fpETH at the floor");
});

test("ETH in and ETH out count WETH too: each says ETH and draws no mark", () => {
  for (const said of R.headSays) assert.match(said, /^ETH (in|out) .*?1\.00 .*?ETH/);
  // Held at spot, held at the floor, the gap between them, the spot price and the floor price.
  assert.equal(R.headMarks, 5);
  assert.deepEqual([R.ethIn.open, R.ethOut.open], [[], []]);
  only(R.wethOnly.row, "weth", "a row paid only in WETH");
  only(R.wethOnly.open, "weth", "its open card");
  assert.match(R.wethOnlySays, /WETH paid 50 WETH ETH in 50 ETH /);
});

test("an event's ETH valuations draw ETH's mark", () => {
  assert.deepEqual(R.noEth, { row: [], open: [] }, "a row with no ETH draws none");
  for (const k of ["valuedThen", "valuedArrival"]) only(R[k].open, "eth", k);
});

test("a leg paid in ETH draws ETH's mark, and one paid in WETH draws WETH's", () => {
  for (const k of ["legNative", "legZero"]) for (const at of ["row", "open"]) only(R[k][at], "eth", `${k} ${at}`);
  for (const at of ["row", "open"]) only(R.legWeth[at], "weth", `legWeth ${at}`);
});

const browser = await launch();
const js = browser ? await bundle("polaris-no-record.dom.tsx") : null;
const PNG = readFileSync(path.join(REPO, "public/icons/tokens/eth.png"));
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

for (const [name, when] of [
  ["sample", "now"],
  ["repaid", "at a closed CDP's last event"],
])
  test(`a CDP page's ETH price draws ETH's mark, ${when}`, opts, async () => {
    const saved = JSON.parse(
      readFileSync(path.join(REPO, `scripts/fixtures/polaris-position-page/${name}.json`), "utf8"),
    );
    const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport: { width: 1280, height: 900 } });
    // A mark that does not load gives way to a letter.
    await page.route("**/*.png", (r) => r.fulfill({ contentType: "image/png", body: PNG }));
    const down = [502, { error: "down" }];
    await page.evaluate(
      ([a, s]) => window.t.mount(a, s),
      [{ timeline: down, positions: down, chain: [200, saved.chain] }, saved],
    );
    const price = page.locator('[data-latest-price="ETH"]').first();
    await price.waitFor({ state: "attached" });
    const html = await price.innerHTML();
    only(
      [...html.matchAll(/\/(w?eth)\.png/g)].map((m) => m[1]),
      "eth",
      name,
    );
    await ctx.close();
  });
