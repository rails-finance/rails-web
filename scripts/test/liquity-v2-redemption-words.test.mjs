// Liquity V2 and its forks leave the redemption fee in the Trove (bold TroveManager.sol, `_redeemCollateralFromTrove`:
// "leaving the fee in the Trove"), so the collateral a redemption takes is what left the Trove. The receipts and
// modals name it "taken from the Trove"; no string says the redeemers took it or were paid it. f(x) stays out of scope:
// its "they took" lines are rebalances, the position's measured change.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BANNED = /redeemers? took|they took|paid (to )?the redeemer/i;
const root = new URL("../../", import.meta.url).pathname;

// Each root is asserted on its own, so a renamed or emptied directory fails here instead of thinning the scan.
const ROOTS = [
  ["content/liquity-v2", /\.ya?ml$/],
  ["lib/shared", /^liquity.*\.tsx?$/],
  ...["liquity", "liquity-v2", "liquity-fork", "asymmetry", "ebisu", "basedollar"].map((d) => [`lib/${d}`, /\.tsx?$/]),
  ...["liquity", "liquity-family", "liquity-fork", "asymmetry", "ebisu", "basedollar"].map((d) => [
    `components/protocol/${d}`,
    /\.tsx?$/,
  ]),
  ...["ethereum/liquity-v2", "ethereum/asymmetry", "ethereum/ebisu", "base/basedollar"].map((d) => [
    `app/(app)/${d}`,
    /\.tsx?$/,
  ]),
  ...["liquity-v2", "liquity-family", "asymmetry", "ebisu", "basedollar"].map((d) => [`app/api/chain/${d}`, /\.ts$/]),
];

const filesUnder = (dir, ext) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir), { recursive: true })
        .map(String)
        .filter((f) => ext.test(f))
        .map((f) => join(dir, f))
    : [];

/** The file as one line: line breaks, and the comment markers that open a wrapped comment line, become one space, so a
 *  phrase wrapped across lines still matches. */
const collapsed = (text) => text.replace(/\s*\n\s*(?:\/\/|\*(?!\/)|#)?\s*/g, " ").replace(/\s+/g, " ");

test("collapsed matching catches a phrase wrapped across comment lines", () => {
  assert.match(collapsed("// the collateral they\n// took from the trove"), BANNED);
  assert.match(collapsed(" *  the redeemers\n *  took it"), BANNED);
  assert.match(collapsed("paid the\n    redeemer"), BANNED);
});

for (const [dir, ext] of ROOTS) {
  test(`no string under ${dir} says the redeemers took or were paid the collateral`, () => {
    const scanned = filesUnder(dir, ext);
    assert.ok(scanned.length > 0, `${dir}: no files scanned`);
    const hits = scanned.flatMap((f) => {
      const text = collapsed(readFileSync(join(root, f), "utf8"));
      const m = text.match(new RegExp(`.{0,60}(?:${BANNED.source}).{0,60}`, "i"));
      return m ? [`${f}: ${m[0]}`] : [];
    });
    assert.deepEqual(hits, []);
  });
}
