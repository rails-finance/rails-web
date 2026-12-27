// A Trove page's map strip reads the Trove's holder (ui-jobs 987): a closed
// or liquidated Trove's owner is the burn address, so the strip reads its
// last owner, as the page names it (lib/liquity/trove-holder.ts), never the
// zero address.
// Run: node --experimental-strip-types --no-warnings --test scripts/test/trove-strip-holder.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { troveHolder } from "../../lib/liquity/trove-holder.ts";

/** A liquidated Trove as the Trove read answers it: the NFT burnt, the
 *  owner the zero address, the holder in `lastOwner`. */
const LIQUIDATED = {
  id: "22412517865912344610666591322850826630726594253808037974356128721405243892759",
  status: "liquidated",
  owner: "0x0000000000000000000000000000000000000000",
  lastOwner: "0x7f3c9a1e5b2d4c6e8a0f1b3d5e7c9a2b4d6e8f01",
};

test("a liquidated Trove's strip reads its last owner, not the zero address", () => {
  assert.equal(troveHolder(LIQUIDATED).address, LIQUIDATED.lastOwner);
  assert.equal(troveHolder({ ...LIQUIDATED, owner: null }).address, LIQUIDATED.lastOwner);
  assert.equal(troveHolder({ ...LIQUIDATED, status: "active", owner: "0xAbC" }).address, "0xAbC");
  assert.equal(troveHolder(null).address, null);
});

// The first view draws the Trove's map, off production; the position page
// reads none until its Map tab opens, and the map reads the Trove's holder.
test("the Trove page loads its map in the first view only, from the holder", () => {
  const page = readFileSync(
    new URL("../../app/(app)/ethereum/liquity-v2/trove/[collateralType]/[troveId]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /detail \|\| !maps \|\| !mapped \|\| !tail\.trove\s+\? undefined\s+: loadLiquityTroveOne\(holder/);
  assert.match(page, /const maps = positionMapsShown\("liquity-v2"\);/);
  assert.match(page, /const holder = troveHolder\(tail\.trove\)\.address;/);
  assert.doesNotMatch(page, /owner \?\? tail\.trove\?\.lastOwner/);
});
