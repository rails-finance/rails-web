// A sentence names an asset by its ticker, with no icon (components/shared/in-sentence.tsx): the summary of every
// family's position page, on each of its fixtures, and what the shared amount and icon components draw in a sentence.
// The families are the shared page's (`MOVED`, scripts/check-shared-pages.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle, launch, openPage, shell } from "./dom-harness.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const run = (args, env) =>
  execFileSync(
    process.execPath,
    [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "--tsconfig", "tsconfig.json", ...args],
    {
      cwd: REPO,
      encoding: "utf8",
      // A fixture is read on a preview or in development.
      env: { ...process.env, NODE_ENV: "development", ...env },
      maxBuffer: 1 << 26,
    },
  );

const gate = readFileSync(path.join(REPO, "scripts/check-shared-pages.mjs"), "utf8");
const routes = [
  ...gate
    .split("const MOVED = {")[1]
    .split("\n};")[0]
    .matchAll(/^ {2}"([^"]+)": \{/gm),
].map((m) => m[1]);

const pages = run(
  ["--import", "./scripts/verify/lib/server-only-hook.mjs", "scripts/verify/verify-fixture-no-live-reads.ts"],
  { DRY: "1", FIXTURES: "" },
)
  .split("\n")
  .flatMap((line) => {
    const url = new URL(line.split(" ")[1] ?? "", "http://localhost");
    if (!url.searchParams.has("fixture") || url.searchParams.has("view")) return [];
    const at = url.pathname.slice(1).split("/");
    for (const route of routes) {
      const parts = route.split("/");
      if (parts.length !== at.length || !parts.every((p, i) => p.startsWith("[") || p === at[i])) continue;
      const params = Object.fromEntries(parts.flatMap((p, i) => (p.startsWith("[") ? [[p.slice(1, -1), at[i]]] : [])));
      const query = Object.fromEntries(url.searchParams);
      return [[`${route} ${query.fixture}`, route, params, query]];
    }
    return [];
  });

const got = JSON.parse(run(["scripts/test/ticker-sentences.render.mjs", JSON.stringify(pages)]));

test("every family's position page is drawn from a fixture", () => {
  assert.ok(routes.length >= 20, `${routes.length} routes`);
  assert.deepEqual(
    routes.filter((r) => !pages.some(([, route]) => route === r)),
    [],
  );
});

/** Pages with no overview: a wallet that holds nothing on the spoke, and the
 *  answers of an api that does not place each event, which draw the older page. */
const NO_OVERVIEW = new Set([
  "ethereum/aave-v4/spoke/[spoke]/[wallet] acting",
  "ethereum/balancer-v3/position/[pool]/[wallet] before",
  "ethereum/uniswap-v3/position/[id] untimed",
]);

test("every family's page says its summary on the server", () => {
  // A closed account's can wait for its history, which the browser reads.
  const said = new Set(got.pages.filter(([, [summary]]) => summary).map(([name]) => name.split(" ")[0]));
  assert.deepEqual(
    routes.filter((r) => !said.has(r)),
    [],
  );
});

for (const [name, summaries] of got.pages)
  test(`${name}: the summary holds no icon`, () => {
    assert.equal(summaries.length, NO_OVERVIEW.has(name) ? 0 : 1);
    for (const summary of summaries) assert.doesNotMatch(summary, /\[icon\]/);
  });

test("a summary names each amount's ticker", () => {
  const said = Object.fromEntries(got.pages.map(([name, [summary]]) => [name, summary]));
  const says = (name, words) => assert.ok(said[name].includes(words), `${name}: ${said[name]}`);
  says("ethereum/aave-v3/[wallet] reopened-open", "holds 5.00 WETH of collateral and 4.0K DAI of debt");
  says("ethereum/aave-v3/[wallet] closed", "At its peak it supplied 42.26 wstETH and owed 126.8K USDC.");
  says("ethereum/makerdao/[vault] liquidated", "held 100.00 ETH against 121.9K DAI of debt");
  says("ethereum/spark/[wallet] reopened-open", "holds 5.00 WETH of collateral and 4.0K DAI of debt");
});

test("the shared components draw the ticker in a sentence, and the icon beside a figure", () => {
  const words = {
    amount: "2.46 WETH",
    figure: "1.9K USDC",
    unit: "1.9K USDC",
    cluster: "WETH, USDC, DAI and WBTC",
    icon: "WETH",
    towed: "2.46 WETH",
    gap: "2.46 WETH",
    gapCluster: "$2.46 WETH and 0xa0b8…eb48",
    popover: "2.46 WETH",
  };
  for (const [part, said] of Object.entries(words)) {
    assert.equal(got.shared[part].sentence, said, part);
    assert.equal(got.shared[part].explanation, said, part);
    assert.match(got.shared[part].figure, /\[icon\]/, part);
  }
});

test("a no-break space holds a figure and its ticker together", () => {
  assert.deepEqual(got.kept, {
    amount: "2.46\u00a0WETH",
    figure: "1.9K\u00a0USDC",
    unit: "1.9K\u00a0USDC",
    towed: "2.46\u00a0WETH",
  });
});

test("a token with no symbol is named by its short address, and keeps its icon where it has neither", () => {
  for (const [part, said] of Object.entries(got.byAddress)) assert.equal(said, "2.46 0xa0b8…eb48", part);
  for (const [part, said] of Object.entries(got.unknown)) assert.match(said, /^2\.46 ?\[icon\]/, part);
});

test("a swap's row whose token has no symbol states the token's short address", () => {
  assert.match(got.rows, /Sold 2\.46.* WETHSold 2\.46.* 0xa0b8…eb48$/);
});

test("the event page's heading names the ticker, and the chip under it keeps its icon", () => {
  assert.equal(got.heading, "Supplied 2.46 WETH[icon]");
});

const browser = await launch();
const js = browser ? await bundle("ticker-sentences.dom.tsx") : null;
const opts = { skip: browser ? false : "Chromium did not start" };
test.after(() => browser?.close());

for (const [size, viewport, kind] of [
  ["desktop", { width: 1280, height: 900 }, "popover"],
  ["phone", { width: 390, height: 844 }, "sheet"],
])
  test(`${size}: a ticker in a sentence opens its asset's panel, by a press and by the keyboard`, opts, async () => {
    const { ctx, page } = await openPage(browser, { html: shell(""), js, viewport });
    const panel = page.locator(`[data-asset-popover-panel="${kind}"]`);
    for (const name of ["WETH", "USDC"]) {
      const ticker = page.getByRole("button", { name, exact: true });
      // Its name is the ticker, so the sentence reads as written.
      assert.equal(await ticker.getAttribute("aria-description"), `About ${name}`);
      assert.equal(await ticker.getAttribute("aria-haspopup"), "dialog");
      assert.equal(await ticker.locator("img, svg, [role='img']").count(), 0);
      await ticker.click();
      await panel.waitFor();
      assert.equal(await ticker.getAttribute("aria-expanded"), "true");
      assert.equal(
        await panel.locator('[data-asset-popover-line="figure"]').innerText(),
        name === "WETH" ? "2.456789 WETH" : "1,900.123456 USDC",
      );
      // The panel's own icon stays an icon.
      assert.equal(await panel.locator('[data-asset-popover-line="asset"] :is(img, svg, [role="img"])').count(), 1);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      for (const key of ["Enter", "Space"]) {
        await ticker.focus();
        await page.keyboard.press(key);
        await panel.waitFor();
        await page.keyboard.press("Escape");
        await panel.waitFor({ state: "detached" });
      }
    }
    // Inside another control it opens nothing and is no button of its own.
    assert.equal(await page.locator("#quiet").innerText(), "2.46\u00a0WETH");
    assert.equal(await page.locator("#quiet [role=button]").count(), 0);
    await ctx.close();
  });

test("a listing card's notice puts no control in the card's link", () => {
  assert.match(got.cardNotice.listing, /\u00a0(<!-- -->)?WETH/);
  assert.ok(!/role="button"|<button/.test(got.cardNotice.listing));
  assert.match(got.cardNotice.detail, /role="button"[^>]*>WETH/);
});

test("a capped health factor is words in a sentence and a figure on its own (ui-jobs 1325)", () => {
  assert.deepEqual(got.health, { capped: ["over 100", ">100"], plain: ["1.62", "1.62"] });
  for (const card of [
    "aave-v3/aave-v3-position-card",
    "aave-v4/aave-v4-spoke-card",
    "morpho/morpho-position-card",
    "spark/spark-position-card",
  ])
    assert.match(readFileSync(path.join(REPO, `components/protocol/${card}.tsx`), "utf8"), /<HealthFactorFigure hf=/);
});
