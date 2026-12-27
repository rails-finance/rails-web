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

/** The LTV a row prints, "—" where it states none. */
const ltv = (state, id) => /LTV (?:LTV )?(—|[\d.]+%)/.exec(words(card(state, id)))?.[1];

const SENTENCE =
  "Liquidation risk is not worked out for the Liquity V2 WETH Trove: its branch is shut down, and a liquidation there takes the contract's price, which this page does not read. It can still be liquidated.";

test("the shut-down V2 Trove is named in its section, and nowhere ranked", () => {
  const lines = [...got.shut.matchAll(/data-wallet-risk-unstated="">([^<]*)</g)].map((m) => words(m[1]));
  assert.deepEqual(lines, [SENTENCE]);
  assert.ok(words(section("shut", "liquity-v2")).includes(SENTENCE));
  assert.doesNotMatch(words(got.shut), /105\.0%|95\.2%/);
  assert.match(card("shut", "v2-shut"), /title="Shut down"/);
});

test("the shut-down Asymmetry Trove is first in its section and at risk", () => {
  const s = section("shut", "asymmetry");
  assert.match(words(s), /Riskiest first · 1 at risk/);
  assert.ok(s.indexOf('data-wallet-position="asym-shut"') < s.indexOf('data-wallet-position="asym-healthy"'));
  assert.match(card("shut", "asym-shut"), /title="Shut down, at risk"/);
  assert.match(card("shut", "asym-healthy"), /title="Open"/);
});

test("the fork's row prints the ratio it is ranked by, and the V2 row states neither ratio nor rate", () => {
  // A CR of 115% is an LTV of 1 ÷ 1.15.
  assert.equal(ltv("shut", "asym-shut"), "87.0%");
  assert.doesNotMatch(words(card("shut", "v2-shut")), /%/);
  assert.match(words(card("live", "v2-shut")), /%/);
});

test("on live branches no line prints, and the V2 Trove is ranked at the market's price", () => {
  assert.doesNotMatch(got.live, /data-wallet-risk-unstated/);
  assert.match(card("live", "v2-shut"), /title="At risk"/);
});

test("a protocol's page draws a table per kind of position, open rows before ended ones", () => {
  const page = got.kinds;
  assert.deepEqual(
    [...page.matchAll(/data-wallet-table="([^"]+)"/g)].map((m) => m[1]),
    ["liquity-v2", "liquity-v2-deposit"],
  );
  const troves = from(page, 'data-wallet-table="liquity-v2"', "data-wallet-table=");
  assert.match(words(troves), /Troves 4 Riskiest first · 1 at risk/);
  assert.deepEqual(
    [...troves.matchAll(/data-wallet-position="([^"]+)"/g)].map((m) => m[1]),
    ["risky", "safe", "passed", "ended"],
  );
  assert.deepEqual(
    ["risky", "safe", "passed", "ended"].map(
      (id) => /data-col="status".*?title="([^"]+)"/.exec(card("kinds", id))?.[1],
    ),
    ["At risk", "Open", "Sent to 0x9999…9999 on 11 Dec 2026.", "Closed"],
  );
  // The figure the rows are sorted by, at 3, 1.05 and no longer held.
  assert.deepEqual(
    ["risky", "safe", "passed"].map(
      (id) => /data-col="risk".*?<span(?: title="[^"]*")?>([^<]*)<\/span><\/td>/.exec(card("kinds", id))?.[1],
    ),
    ["95.2%", "33.3%", "—"],
  );
  // What a passed-on Trove holds is its new holder's.
  assert.doesNotMatch(words(card("kinds", "passed")), /BOLD/);
  assert.match(words(card("kinds", "ended")), /BOLD.*Peak debt/);
  // The wallet is the page's: no row names it.
  assert.doesNotMatch(troves, /data-wallet-label/);
});

test("a deposit whose read at head failed states its last recorded deposit and no pending collateral", () => {
  const [read, unread] = ["read", "unread"].map((id) => words(card("kinds", `deposit-${id}`)));
  assert.match(read, /31\.42K BOLD/);
  assert.match(read, /0\.4261 rETH/);
  assert.match(unread, /32\.05K BOLD/);
  assert.match(unread, /— rETH/);
});

test("a wallet's table leaves out a column none of its rows fills", () => {
  const troves = from(got.kinds, 'data-wallet-table="liquity-v2"', "data-wallet-table=");
  const deposits = from(got.kinds, 'data-wallet-table="liquity-v2-deposit"', "data-wallet-table=");
  assert.match(troves, /data-col="redemptions"/);
  assert.doesNotMatch(deposits, /data-col="redemptions"/);
  assert.doesNotMatch(
    from(got.unredeemed, 'data-wallet-table="liquity-v2"', "data-wallet-table="),
    /data-col="redemptions"/,
  );
});
