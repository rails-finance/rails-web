// The Polaris CDP page's parts that need no browser: how far pETH can fall
// before the liquidation line, and the fixture switch with its files.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { polarisLiquidationLine } = await import("@/lib/polaris/liquidation-line");
const { POLARIS_PAGE_FIXTURE_NAMES, polarisFixtureEvents, polarisPageFixturePath, readPolarisPageFixture } =
  await import("@/lib/polaris/position-page-fixture");

const LOCAL = { NODE_ENV: "development" };
const read = (name, market, id) => readPolarisPageFixture(polarisPageFixturePath(name, LOCAL, REPO), market, id);

test("the fall to the line is 1 − 115% / ratio, with the price there", () => {
  const line = polarisLiquidationLine({ icr: 2.3, mcr: 1.15, pethInDebt: 8000 });
  assert.equal(line.state, "drop");
  assert.ok(Math.abs(line.drop - 0.5) < 1e-12);
  assert.ok(Math.abs(line.priceAt - 4000) < 1e-9);
});

test("at 115% the fall is none, and under it the line is past", () => {
  assert.deepEqual(polarisLiquidationLine({ icr: 1.15, mcr: 1.15, pethInDebt: null }), {
    state: "drop",
    drop: 0,
    priceAt: null,
  });
  assert.equal(polarisLiquidationLine({ icr: 1.1499, mcr: 1.15, pethInDebt: 1 }).state, "past");
});

test("another live minimum, or no ratio, states no fall", () => {
  assert.deepEqual(polarisLiquidationLine({ icr: 3, mcr: 1.2, pethInDebt: 1 }), { state: "other-minimum", mcr: 1.2 });
  assert.equal(polarisLiquidationLine({ icr: null, mcr: 1.15, pethInDebt: 1 }).state, "none");
  assert.equal(polarisLiquidationLine({ icr: 3, mcr: null, pethInDebt: 1 }).state, "none");
});

test("every fixture name has a file and every file a name", () => {
  const files = readdirSync(path.join(REPO, "scripts/fixtures/polaris-position-page")).map((f) => f.slice(0, -5));
  assert.deepEqual(files.sort(), [...POLARIS_PAGE_FIXTURE_NAMES].sort());
  for (const n of files) assert.ok(existsSync(polarisPageFixturePath(n, LOCAL, REPO)));
});

test("production and an unlisted name read no fixture", () => {
  assert.equal(polarisPageFixturePath("sample", { NODE_ENV: "production", VERCEL_ENV: "production" }, REPO), null);
  assert.equal(polarisPageFixturePath("../sample", LOCAL, REPO), null);
  assert.equal(polarisPageFixturePath(undefined, LOCAL, REPO), null);
});

test("a fixture answers for its CDP alone", async () => {
  const own = await read("sample", "usdp", "2420");
  assert.equal(own.rows.length, 43);
  assert.equal(await read("sample", "goldp", "2420"), null);
  assert.equal(await read("sample", "usdp", "2421"), null);
  assert.equal((await read("unread", "usdp", "2420")).chain, null);
});

test("the route's read gives no events for another CDP, and null without a fixture", async () => {
  const was = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  try {
    const at = (fixture) => Promise.resolve({ fixture });
    assert.equal(await polarisFixtureEvents(POLARIS_2026_08, at(undefined), "usdp", "2420"), null);
    assert.equal((await polarisFixtureEvents(POLARIS_2026_08, at("sample"), "usdp", "1")).events, null);
    const own = await polarisFixtureEvents(POLARIS_2026_08, at("sample"), "usdp", "2420");
    assert.equal(own.events.length, 43);
  } finally {
    if (was === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = was;
  }
});
