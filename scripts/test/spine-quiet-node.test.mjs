// The rows that state something the account did not do (components/shared/spine-column.tsx, `QUIET_ICONS`;
// ui-jobs 1271): the glyph stands in the setting marks' disc, with no actor's badge, and what the row states
// (a rate, an arrow, the time left) stands past a spur. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const html = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/spine-quiet-node.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const discs = (s) => s.match(/data-spine-mark="/g)?.length ?? 0;
const spur = (s) => s.includes("data-pill-stub");

for (const [name, mark, glyph] of [
  ["rateFell", "market", 'data-spine-note-glyph="rate"'],
  ["rateHeld", "market", 'data-spine-note-glyph="rate"'],
  ["terms", "market", 'data-spine-note-glyph="terms"'],
  ["change", "protocol-change", 'data-spine-change-glyph="sliders"'],
  ["changeUp", "protocol-change", 'data-spine-change-glyph="sliders"'],
  ["cooldown", "cooldown", "data-spine-cooldown-glyph"],
  ["window", "live-window", "<svg"],
  ["bare", "market", 'data-spine-note-glyph="rate"'],
])
  test(`one disc holds the glyph, with no badge: ${name}`, () => {
    assert.equal(discs(html[name]), 1);
    assert.ok(html[name].includes(`data-spine-mark="${mark}"`));
    assert.ok(html[name].includes(glyph));
    assert.ok(!html[name].includes("data-spine-actor-badge"));
  });

test("what the row states stands past a spur; a row with nothing to state has the disc alone", () => {
  for (const name of ["rateFell", "changeUp", "cooldown"]) assert.ok(spur(html[name]), name);
  for (const name of ["rateHeld", "terms", "change", "window", "bare"]) assert.ok(!spur(html[name]), name);
  assert.match(html.rateFell, /5\.12%/);
  assert.match(html.cooldown, /6d 14h/);
});

test("a market row that moved tokens draws its flows", () => {
  assert.equal(discs(html.share), 0);
  assert.match(html.share, /1\.2K/);
});
