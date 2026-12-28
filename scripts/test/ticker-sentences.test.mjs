// A sentence names an asset by its ticker, with no icon (components/shared/in-sentence.tsx): the summary of every
// family's position page, on each of its fixtures, and what the shared amount and icon components draw in a sentence.
// The families are the shared page's (`MOVED`, scripts/check-shared-pages.mjs). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

/** The wallet holds nothing on the spoke, so its page has no overview. */
const NO_OVERVIEW = "ethereum/aave-v4/spoke/[spoke]/[wallet] acting";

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
    assert.equal(summaries.length, name === NO_OVERVIEW ? 0 : 1);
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
  };
  for (const [part, said] of Object.entries(words)) {
    assert.equal(got.shared[part].sentence, said, part);
    assert.equal(got.shared[part].explanation, said, part);
    assert.match(got.shared[part].figure, /\[icon\]/, part);
  }
});
