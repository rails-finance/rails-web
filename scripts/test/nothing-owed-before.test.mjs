// A borrow or a deposit where nothing stood before may follow an earlier loan
// repaid in full, so its sentence says what stood before, and calls none the
// first. A vault's opening is its first (content/makerdao/event-prose.yaml).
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
  assert.deepEqual(said, ["makerdao open.what_draw_plain"]);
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
    ["Borrowed 5,000 USDC from the Prime hub."],
    ["Borrowed 5,000 USDC. The position owed no USDC before this."],
    ["Borrowed 5,000 USDC."],
  ]);
});

test("Aave V4 calls a debt repaid in full, or a supply withdrawn whole, only where no other hub has the token", () => {
  const { repaid, withdrew, liquidated } = said();
  const cannot = "With no debt left, the position cannot be liquidated.";
  assert.deepEqual(repaid, {
    other: ["Repaid 5,025 USDC to the Prime hub.", "The position still owes 10,050 USDC to the Core hub."],
    otherAndGho: [
      "Repaid 5,025 USDC to the Prime hub.",
      "The position still owes 10,050 USDC to the Core hub, and its GHO debt remains.",
    ],
    two: ["Repaid 5,025 USDC to the Prime hub.", "The position still owes 10,150 USDC to the Core and Plus hubs."],
    unnamed: ["Repaid 5,025 USDC to the Prime hub.", "The position still owes 10,050 USDC to another hub."],
    none: ["Repaid 5,025 USDC, clearing the USDC debt in full.", cannot],
    unlisted: ["Repaid 5,025 USDC."],
  });
  assert.deepEqual(withdrew, {
    other: ["Withdrew 4.0002 wstETH to the wallet.", "The position still supplies 6.0003 wstETH to the Core hub."],
    none: ["Withdrew 4.0002 wstETH to the wallet.", "That was the whole wstETH supply on this spoke."],
    unlisted: ["Withdrew 4.0002 wstETH to the wallet."],
  });
  assert.deepEqual(liquidated.other.slice(1), ["The position still owes 10,050 USDC to the Core hub."]);
  assert.deepEqual(liquidated.none.slice(1), ["This cleared the USDC debt, the position's only debt."]);
});
