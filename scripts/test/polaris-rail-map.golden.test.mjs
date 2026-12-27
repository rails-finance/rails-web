// The Polaris rail map's golden files (ui-jobs 875): the HTML of every
// server render (polaris-rail-map.render.mjs, and the GOLDp market and a
// market's ?tx map from polaris-rail-map.golden.render.mjs) and the models
// the page builds, recorded in scripts/fixtures/polaris-rail-map/ from the
// code before the rail map moved to lib/shared/rail-map. Every later change
// must leave them byte-identical; a deliberate change to the Polaris map
// rewrites them with GOLDEN_WRITE=1 npm test, in the commit that makes it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DIR = path.join(REPO, "scripts/fixtures/polaris-rail-map");
const WRITE = process.env.GOLDEN_WRITE === "1";

const run = (script) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "--tsconfig", "tsconfig.json", script],
      { cwd: REPO, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    ),
  );

const ssr = run("scripts/test/polaris-rail-map.render.mjs");
const extra = run("scripts/test/polaris-rail-map.golden.render.mjs");

// The closed line links to the new testnet once that is open
// (lib/polaris/testnet.ts); the recorded files are from before.
const NEXT = /<!-- --> <a [^>]*href="\/sepolia\/polaris-testnet">Open the new testnet<\/a>/g;

/** Each golden file's name and its text now. */
const files = [
  ...Object.entries(ssr).map(([k, html]) => [`${k}.html`, html.replace(NEXT, "")]),
  ...Object.entries(extra.html).map(([k, html]) => [`${k}.html`, html.replace(NEXT, "")]),
  ...Object.entries(extra.models).map(([k, m]) => [`model-${k}.json`, `${JSON.stringify(m, null, 1)}\n`]),
];

if (WRITE) {
  mkdirSync(DIR, { recursive: true });
  for (const [name, text] of files) writeFileSync(path.join(DIR, name), text);
}

for (const [name, text] of files)
  test(`golden: ${name} is byte-identical`, () => {
    const file = path.join(DIR, name);
    assert.ok(existsSync(file), `${name} is recorded`);
    assert.ok(readFileSync(file, "utf8") === text, `${name} differs from its golden file`);
  });

test("golden: the renders cover the overview, both markets, a gap, ?tx, a refusal and an unread answer", () => {
  for (const k of [
    "c513",
    "gap",
    "txZap",
    "txBoot",
    "txUnknown",
    "txGap",
    "marketUsdp",
    "gapMarketUsdp",
    "refused",
    "unread",
  ])
    assert.ok(k in ssr, k);
  assert.match(extra.html.marketGoldp, /data-rail-view="goldp"/);
});
