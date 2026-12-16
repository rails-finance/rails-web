// Liquity V2 and its forks leave the redemption fee in the Trove (bold TroveManager.sol, `_redeemCollateralFromTrove`:
// "leaving the fee in the Trove"), so the collateral a redemption takes is what left the Trove. The receipts and
// modals name it "taken from the Trove"; no string says the redeemers took it or were paid it.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const BANNED = /redeemers? took|they took|paid (to )?the redeemer/i;
const root = new URL("../../", import.meta.url).pathname;

const files = (dir, ext) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir), { recursive: true })
        .map(String)
        .filter((f) => ext.test(f))
        .map((f) => join(dir, f))
    : [];

test("no Liquity V2 or fork string says the redeemers took or were paid the collateral", () => {
  const scanned = [
    ...["liquity-v2", "liquity-fork", "asymmetry", "ebisu", "basedollar"].flatMap((d) =>
      files(`content/${d}`, /\.ya?ml$/),
    ),
    ...["liquity", "liquity-v2", "liquity-fork", "asymmetry", "ebisu", "basedollar"].flatMap((d) =>
      files(`lib/${d}`, /\.tsx?$/),
    ),
    ...readdirSync(join(root, "lib/shared"))
      .filter((f) => /^liquity.*\.tsx?$/.test(f))
      .map((f) => join("lib/shared", f)),
    ...["liquity", "liquity-family", "liquity-fork", "asymmetry", "ebisu", "basedollar"].flatMap((d) =>
      files(`components/protocol/${d}`, /\.tsx?$/),
    ),
  ];
  assert.ok(scanned.length > 30, `scanned ${scanned.length} files`);
  const hits = scanned.flatMap((f) =>
    readFileSync(join(root, f), "utf8")
      .split("\n")
      .flatMap((line, i) => (BANNED.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
  );
  assert.deepEqual(hits, []);
});
