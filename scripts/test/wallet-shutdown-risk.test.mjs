// The wallet page's risk over Troves on shut-down branches that can still be
// liquidated: a fork's keeps its rank and its at-risk word, a Liquity V2 one is
// named with the reason. The page is drawn from made-up positions by
// scripts/test/wallet-shutdown-risk.render.mjs, run through tsx. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/wallet-shutdown-risk.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const words = (html) =>
  html
    // A sign that follows a number's markup directly stands against it.
    .replace(/(?:<[^>]+>)+%/g, "%")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
/** The markup from `mark` to the next `end`, or to the page's end. */
const from = (html, mark, end) => {
  const at = html.indexOf(mark);
  assert.ok(at >= 0, `no ${mark}`);
  const stop = html.indexOf(end, at + mark.length);
  return html.slice(at, stop < 0 ? undefined : stop);
};
const section = (state, slug) => from(got[state], `data-wallet-section="${slug}"`, "data-wallet-section=");
const card = (state, id) => from(got[state], `data-wallet-position="${id}"`, "data-wallet-position=");
const tile = (state) => words(from(got[state], 'data-wallet-tile="risk"', "<p"));

/** The LTV a card prints, "—" where it states none. */
const ltv = (state, id) => /LTV (?:LTV )?(—|[\d.]+%)/.exec(words(card(state, id)))?.[1];

const SENTENCE =
  "Liquidation risk is not worked out for the Liquity V2 WETH Trove: its branch is shut down, and a liquidation there takes the contract's price, which this page does not read. It can still be liquidated.";

test("the shut-down V2 Trove is named under the tiles and in its section, and nowhere ranked", () => {
  const lines = [...got.shut.matchAll(/data-wallet-risk-unstated="">([^<]*)</g)].map((m) => words(m[1]));
  assert.deepEqual(lines, [SENTENCE, SENTENCE]);
  assert.ok(words(section("shut", "liquity-v2")).includes(SENTENCE));
  assert.doesNotMatch(words(got.shut), /105\.0% CR/);
  assert.match(card("shut", "v2-shut"), /title="Shut down"/);
});

test("the shut-down Asymmetry Trove is the closest to liquidation, first in its section and at risk", () => {
  assert.match(tile("shut"), /Closest to liquidation 115\.0% CR Asymmetry · tBTC Trove · Ethereum$/);
  const s = section("shut", "asymmetry");
  assert.match(words(s), /Riskiest first · 1 at risk/);
  assert.ok(s.indexOf('data-wallet-position="asym-shut"') < s.indexOf('data-wallet-position="asym-healthy"'));
  assert.match(card("shut", "asym-shut"), /title="Shut down, at risk"/);
  assert.match(card("shut", "asym-healthy"), /title="Open"/);
});

test("each card's ratio agrees with the ranking: the fork's prints it, the V2 one's is a dash", () => {
  // 115.0% CR in the tile is an LTV of 1 ÷ 1.15.
  assert.equal(ltv("shut", "asym-shut"), "87%");
  assert.equal(ltv("shut", "v2-shut"), "—");
  assert.match(ltv("live", "v2-shut"), /%$/);
});

test("on live branches no line prints, and the V2 Trove is ranked at the market's price", () => {
  assert.doesNotMatch(got.live, /data-wallet-risk-unstated/);
  assert.match(tile("live"), /105\.0% CR Liquity V2 · WETH Trove · Ethereum$/);
  assert.match(card("live", "v2-shut"), /title="At risk"/);
});
