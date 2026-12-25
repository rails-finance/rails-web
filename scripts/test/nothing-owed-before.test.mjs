// A borrow or a deposit where nothing stood before may follow an earlier loan
// repaid in full, so its sentence says what stood before, and calls none the
// first. A vault's opening is its first (content/makerdao/event-prose.yaml);
// Moonwell, on Base alone, keeps its sentence.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
const FIRST = /\bfirst (?:\{\w+\} )?(?:debt|borrow|loan|deposit|collateral)\b|\b(?:position|account)'s first\b/;

test("no event sentence calls a debt or a deposit the first from a zero before it", () => {
  const said = [];
  for (const family of readdirSync("content", { withFileTypes: true })) {
    if (!family.isDirectory()) continue;
    const { templates = [] } = parseContent(readFileSync(`content/${family.name}/event-prose.yaml`, "utf8"));
    for (const t of templates)
      for (const [id, s] of Object.entries(t.sentences ?? {}))
        if (FIRST.test(s.text)) said.push(`${family.name} ${id}`);
  }
  assert.deepEqual(said, ["makerdao open.what_draw_plain", "moonwell borrow.what_first"]);
});

const said = () =>
  JSON.parse(
    execFileSync(
      process.execPath,
      ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/nothing-owed-before.render.mjs"],
      { encoding: "utf8" },
    ),
  );

test("Frankencoin and Fluid say what stood before a debt drawn again", () => {
  const { zchf, fluid } = said();
  assert.deepEqual(zchf, [
    ["Minted 5,000.00 ZCHF against the collateral. The position owed nothing before this."],
    ["Minted 5,000.00 ZCHF more against the collateral."],
  ]);
  assert.match(fluid[0], /taking the debt from nothing to /);
  assert.match(fluid[1], /taking the debt to /);
});

test("Aave V4 calls a token not owed before only where no other hub was owed it", () => {
  assert.deepEqual(said().hubs, [
    "Borrowed 5,000 USDC.",
    "Borrowed 5,000 USDC. The position owed no USDC before this.",
    "Borrowed 5,000 USDC.",
  ]);
});
