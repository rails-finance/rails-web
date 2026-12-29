// Every event with no amount stands in the disc on the unbroken line, on a row and on a group (ui-jobs 1295;
// components/shared/spine-column.tsx, `circledGlyph`). The kinds are read from the `SpineIcon` type, so a new one
// that draws a bare icon fails here. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = readFileSync(path.join(REPO, "components/shared/spine-column.tsx"), "utf8");
const union = source.slice(source.indexOf("export type SpineIcon ="), source.indexOf("export type SpineNoteGlyph"));
const ICONS = [...union.matchAll(/^ {2}\| "([a-z-]+)"/gm)].map((m) => m[1]);
/** Drawn with no disc: something done to the owner, a swap's arrows beside its amounts, and what is no event. */
const BARE = ["warning", "swap", "moment", "boundary", "none"];

const html = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/spine-circled-node.render.mjs",
      ...ICONS,
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const count = (s, re) => s.match(re)?.length ?? 0;
const disc = (s) => s.match(/<span[^>]*data-spine-mark="[^"]*"[^>]*>(.*?<\/svg>)/)?.[1];
const halo = (s) => s.includes("box-shadow:0 0 0 4px");

test("the kinds are read from the type", () => {
  assert.ok(ICONS.length >= 20, `${ICONS.length} kinds`);
  for (const icon of [...BARE, "handover", "mint", "custody"]) assert.ok(ICONS.includes(icon), icon);
});

for (const icon of ICONS.filter((i) => !BARE.includes(i)))
  test(`${icon} stands in one disc, on the unbroken line`, () => {
    for (const [where, s] of Object.entries(html.icons[icon])) {
      assert.equal(count(s, /data-spine-mark="/g), 1, `${where}: one disc`);
      assert.equal(count(s, /<svg/g), 1, `${where}: one glyph`);
      assert.ok(disc(s), `${where}: the glyph is in the disc`);
      assert.doesNotMatch(disc(s), /<circle[^>]*r="10"/, `${where}: no second circle`);
      assert.ok(!halo(s), `${where}: the line runs into the disc`);
    }
  });

test("a row with no amount and no icon of its own stands in the disc too", () => {
  for (const s of Object.values(html.noAmount)) assert.match(disc(s), /lucide-equal/);
  for (const s of Object.values(html.byOther)) assert.match(disc(s), /stroke="var\(--color-pink-500\)"/);
});

test("the warning triangle stays bare, and an amount draws no disc", () => {
  for (const s of [...Object.values(html.icons.warning), ...Object.values(html.amount)])
    assert.equal(count(s, /data-spine-mark="/g), 0);
  assert.ok(halo(html.icons.warning.word));
});
