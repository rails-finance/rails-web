// The MakerDAO ilk page (lib/makerdao/ilk-page.ts, ui-jobs 893): the path's ilk
// name, the ilk's Art out of the system read, and a vault's share of the ilk's
// debt at one head block.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { parseIlkParam, makerIlkHref, ilkArtFromDebt, ilkVaultShare, shareText } from "../../lib/makerdao/ilk-page.ts";

test("parseIlkParam takes an ilk name in the chain's capitals", () => {
  assert.equal(parseIlkParam("LSEV2-SKY-A"), "LSEV2-SKY-A");
  assert.equal(parseIlkParam("ETH-A"), "ETH-A");
  assert.equal(parseIlkParam("RWA009-A"), "RWA009-A");
});

test("parseIlkParam reads a lower-case or encoded segment as the same ilk", () => {
  assert.equal(parseIlkParam("eth-a"), "ETH-A");
  assert.equal(parseIlkParam("lsev2-sky-a"), "LSEV2-SKY-A");
  assert.equal(parseIlkParam("ETH%2DA"), "ETH-A");
});

test("parseIlkParam refuses what cannot be a bytes32 ilk name", () => {
  assert.equal(parseIlkParam(""), null);
  assert.equal(parseIlkParam("-ETH"), null);
  assert.equal(parseIlkParam("ETH A"), null);
  assert.equal(parseIlkParam("ETH/A"), null);
  assert.equal(parseIlkParam("%E0%A4%A"), null);
  assert.equal(parseIlkParam("A".repeat(33)), null);
  assert.equal(parseIlkParam("A".repeat(32)), "A".repeat(32));
});

test("makerIlkHref is the ilk page's path", () => {
  assert.equal(makerIlkHref("LSEV2-SKY-A"), "/ethereum/makerdao/ilks/LSEV2-SKY-A");
});

test("ilkArtFromDebt divides Art × rate by rate exactly", () => {
  const Art = BigInt("123456789012345678901234567");
  const rate = BigInt("1043210987654321098765432109");
  assert.equal(ilkArtFromDebt((Art * rate).toString(), rate.toString()), Art.toString());
  assert.equal(ilkArtFromDebt("100", "0"), null);
  assert.equal(ilkArtFromDebt("", "1"), null);
  assert.equal(ilkArtFromDebt("1.5", "1"), null);
});

test("ilkVaultShare is art ÷ Art, the rate cancelling", () => {
  const Art = "1000000000000000000000000"; // 1M wad
  assert.equal(ilkVaultShare("250000000000000000000000", Art), 0.25);
  assert.equal(ilkVaultShare(Art, Art), 1);
  assert.equal(ilkVaultShare("0", Art), 0);
  // Exact past a double's 53 bits: art and Art in the 1e27 range.
  const big = "987654321098765432109876543";
  const half = (BigInt(big) / BigInt(2)).toString();
  assert.ok(Math.abs(ilkVaultShare(half, big) - 0.5) < 1e-12);
});

test("ilkVaultShare equals vault debt over ilk debt at one rate", () => {
  const rate = BigInt("1081234567890123456789012345");
  const art = BigInt("31415926535897932384626");
  const Art = BigInt("271828182845904523536028747");
  const viaDebt = Number((art * rate * BigInt(10) ** BigInt(12)) / (Art * rate)) / 1e12;
  assert.equal(ilkVaultShare(art.toString(), Art.toString()), viaDebt);
});

test("ilkVaultShare declines what it cannot divide", () => {
  assert.equal(ilkVaultShare("1", "0"), null);
  assert.equal(ilkVaultShare(null, "1"), null);
  assert.equal(ilkVaultShare("1", null), null);
  assert.equal(ilkVaultShare("x", "1"), null);
});

test("shareText writes two decimals and never a false zero", () => {
  assert.equal(shareText(0.4712), "47.12%");
  assert.equal(shareText(0.00001), "<0.01%");
  assert.equal(shareText(0), "0.00%");
});
