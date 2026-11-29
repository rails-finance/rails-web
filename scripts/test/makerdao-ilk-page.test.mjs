// The MakerDAO ilk page (lib/makerdao/ilk-page.ts, ui-jobs 893): the path's ilk
// name, a vault's share of the ilk's debt, when the route is a 404, and the
// ceiling state (lib/makerdao/ceiling-state.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { parseIlkParam, makerIlkHref, ilkVaultShare, shareText, ilkRouteOutcome } from "../../lib/makerdao/ilk-page.ts";
import { ceilingStateOf, STUSDS_ILK } from "../../lib/makerdao/ceiling-state.ts";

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
  // Letters that upper-case to ASCII are not ASCII: "ı" → "I", "ß" → "SS".
  assert.equal(parseIlkParam("eth-ı"), null);
  assert.equal(parseIlkParam("ßky-a"), null);
  assert.equal(parseIlkParam(encodeURIComponent("eth-ı")), null);
  assert.equal(parseIlkParam("A".repeat(33)), null);
  assert.equal(parseIlkParam("A".repeat(32)), "A".repeat(32));
});

test("makerIlkHref is the ilk page's path", () => {
  assert.equal(makerIlkHref("LSEV2-SKY-A"), "/ethereum/makerdao/ilks/LSEV2-SKY-A");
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

test("ilkRouteOutcome: a 404 only where the Vat never inited the name", () => {
  assert.equal(ilkRouteOutcome(false, "unknown"), "not-found");
  assert.equal(ilkRouteOutcome(null, "unknown"), "not-found");
  // The index holds it and the Vat does not: a read to question, not a 404.
  assert.equal(ilkRouteOutcome(true, "unknown"), "error");
  // A failed read is never a 404, whatever the roster says.
  assert.equal(ilkRouteOutcome(false, "failed"), "error");
  assert.equal(ilkRouteOutcome(null, "failed"), "error");
  assert.equal(ilkRouteOutcome(true, "failed"), "error");
  // The chain knows it: the page, with an empty listing where nothing is indexed.
  assert.equal(ilkRouteOutcome(false, "ok"), "page");
  assert.equal(ilkRouteOutcome(null, "ok"), "page");
  assert.equal(ilkRouteOutcome(true, "ok"), "page");
});

test("ceilingStateOf: stUSDS's ilk is set by stUSDS only as a Vat ward naming it, with a line and no autoline", () => {
  const one = BigInt(1);
  const zero = BigInt(0);
  const on = { ward: true, ilk: STUSDS_ILK };
  const off = { ward: false, ilk: STUSDS_ILK };
  assert.equal(ceilingStateOf(STUSDS_ILK, false, one, one, on), "stusds");
  // stUSDS no longer a Vat ward: governance holds the line.
  assert.equal(ceilingStateOf(STUSDS_ILK, false, one, one, off), "fixed");
  // A ward that sets another ilk, or whose ilk is unread: governance holds this one.
  assert.equal(ceilingStateOf(STUSDS_ILK, false, one, one, { ward: true, ilk: "ETH-A" }), "fixed");
  assert.equal(ceilingStateOf(STUSDS_ILK, false, one, one, { ward: true, ilk: null }), "fixed");
  assert.equal(ceilingStateOf(STUSDS_ILK, true, one, one, on), "auto");
  assert.equal(ceilingStateOf(STUSDS_ILK, false, zero, one, on), "closed");
  assert.equal(ceilingStateOf(STUSDS_ILK, false, zero, zero, on), "dormant");
  assert.equal(ceilingStateOf("ETH-A", false, one, one, on), "fixed");
  assert.equal(ceilingStateOf("ETH-A", true, one, one, on), "auto");
  assert.equal(ceilingStateOf("ETH-A", false, zero, one, on), "closed");
});
