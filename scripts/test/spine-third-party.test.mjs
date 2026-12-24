// A third party's act on the spine (components/shared/spine-column.tsx, `externalParty`): the badge and the party
// ink stand beside what moved, a row with nothing to draw takes the person glyph, and a warning keeps its tone.
// The spine is .tsx and imports through `@/`, so the render runs in tsx (spine-third-party.render.mjs). A live
// position's rows are verify-external-spine.mjs's. Run: npm test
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
      "scripts/test/spine-third-party.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const BADGE = 'data-spine-actor-badge="third-party"';
const PERSON = 'stroke="var(--color-pink-500)"';
const inkOf = (s) => s.match(/data-spine-dotted="([^"]*)"/)?.[1] ?? null;

for (const name of ["noTokens", "emptyTokens"]) {
  test(`a third party's row with nothing moved draws the person glyph alone: ${name}`, () => {
    assert.ok(html[name].includes(PERSON), "the person glyph");
    assert.ok(!html[name].includes(BADGE), "and no badge over it");
  });
}

test("a third party's row keeps what moved, under the badge and the party ink", () => {
  assert.ok(html.flow.includes(BADGE), "the badge");
  assert.ok(!html.flow.includes(PERSON), "no person glyph in the node's place");
  assert.match(html.flow, /1\.2K/, "the amount");
  assert.equal(inkOf(html.flow), "party");
});

test("the row's check and the third party's badge stand together", () => {
  assert.ok(html.check.includes(BADGE));
  assert.match(html.check, /background-color:var\(--color-positive\)/);
});

test("a liquidation keeps its critical ink over the party's", () => {
  assert.equal(inkOf(html.liquidation), "critical");
  assert.ok(!html.liquidation.includes(PERSON));
});

test("an owner's row has no badge and no dotted ink", () => {
  assert.ok(!html.owner.includes(BADGE));
  assert.equal(inkOf(html.owner), null);
  assert.match(html.owner, /1\.2K/);
});

test("a row with a word that moves nothing keeps its glyph on the spine", () => {
  const well = (s) => s.match(/<div[^>]*data-spine-node=""[^>]*>.*?<\/svg>/)?.[0] ?? "";
  assert.match(well(html.wordHandover), /lucide-key-round/);
  assert.match(well(html.wordNothing), /lucide-circle-equal/);
  assert.ok(well(html.wordParty).includes(PERSON), "the person glyph");
  assert.match(well(html.wordWarning), /<svg/);
});

test("a row with a word and a flow, or a setting's mark, draws no glyph besides", () => {
  assert.ok(html.wordFlow.includes("data-spine-junction"));
  assert.ok(html.wordMark.includes('data-spine-mark="emode"'));
  for (const s of [html.wordFlow, html.wordMark]) assert.doesNotMatch(s, /<div[^>]*data-spine-node/);
});
