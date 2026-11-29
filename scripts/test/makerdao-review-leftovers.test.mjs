// What review of ui-jobs 891–897 left (rails-ops ui-jobs 900): an autoline
// ilk's room to borrow bounded by one exec's lift, the system page's Drawable
// clamped by the Vat's room, the ilk page's receipt summaries in words, and the
// shared listing search's line for an ENS name with no address, on every
// listing that takes one. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { makerBorrowRoom, makerAutolineReach, makerCeilingSub } = await import("../../lib/makerdao/usd-receipt.ts");
const { borrowHeadroomProv } = await import("../../lib/makerdao/event-provenance.ts");
const { drawableRad } = await import("../../lib/makerdao/ceiling-state.ts");
const { availableProv } = await import("../../lib/makerdao/system-provenance.ts");
const ilkProv = await import("../../lib/makerdao/ilk-provenance.ts");
const { ensSearchMissNote, lookUpEnsSearch, parseListingSearch } = await import("../../lib/shared/listing-search.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

// ── 1. Autoline room ────────────────────────────────────────────────────────

// An ilk at 900 of debt, line 950, gap 100, maxLine 2,000; ttl 3,600 s, last lift at t = 1,000.
const auto = (at) => ({ gapDai: 100, ttlSeconds: 3600, lastIncAt: 1000, at });

test("900.1: one exec lifts the line to min(debt + gap, maxLine) once ttl has passed", () => {
  assert.deepEqual(makerAutolineReach(950, 2000, 900, auto(5000)), { reach: 1000, lift: 1000, liftReady: true });
  // Before ttl the line stands.
  assert.deepEqual(makerAutolineReach(950, 2000, 900, auto(2000)), { reach: 950, lift: 1000, liftReady: false });
  // The lift stops at maxLine.
  assert.equal(makerAutolineReach(950, 960, 900, auto(5000)).reach, 960);
  // A line above the lift is what a draw can take now.
  assert.equal(makerAutolineReach(1500, 2000, 900, auto(5000)).reach, 1500);
  // Without the gap and ttl the bound is maxLine.
  assert.equal(makerAutolineReach(950, 2000, 900, null).reach, 2000);
});

test("900.1: room to borrow on an autoline ilk is the line one draw can reach, not maxLine", () => {
  const ceilings = { line: 950, maxLine: 2000, ilkDebt: 900, systemLine: 1e9, systemDebt: 0 };
  const ready = makerBorrowRoom(1e6, 1.5, 10, { ...ceilings, autoline: auto(5000) });
  assert.equal(ready.bound, "ilk");
  assert.equal(ready.ilkRoom, 100);
  assert.deepEqual(ready.reach, { line: 1000, lift: 1000, liftReady: true, atMax: false });
  const waiting = makerBorrowRoom(1e6, 1.5, 10, { ...ceilings, autoline: auto(2000) });
  assert.equal(waiting.ilkRoom, 50);
  // The old bound, with no gap read.
  assert.equal(makerBorrowRoom(1e6, 1.5, 10, ceilings).ilkRoom, 1100);
  assert.equal(makerBorrowRoom(1e6, 1.5, 10, ceilings).reach.atMax, true);
});

test("900.1: the ceiling line names a lift, a wait and a reached maximum", () => {
  const sub = (room, atMax) => makerCeilingSub({ bound: "ilk", room, autoline: true, reach: { atMax } }, "ETH-A", 950);
  assert.equal(sub(100, false), "up to the ETH-A ceiling after one autoline lift");
  assert.equal(sub(0, false), "the ETH-A ceiling is full until the next autoline lift");
  assert.equal(sub(100, true), "up to the ETH-A autoline maximum");
  assert.equal(sub(0, true), "the ETH-A autoline maximum is reached");
  // Fixed lines keep their words.
  assert.equal(makerCeilingSub({ bound: "ilk", room: 0, autoline: false }, "ETH-A", 0), "the ETH-A ceiling is closed");
  assert.equal(makerCeilingSub({ bound: "ilk", room: 0, autoline: false }, "ETH-A", 5), "the ETH-A ceiling is full");
});

test("900.1: the receipt shows the current line beside maxLine, with the gap and ttl", () => {
  const p = borrowHeadroomProv("150%", {
    collateralUsd: "$1,000,000.00",
    debt: "10 DAI",
    result: "100 DAI",
    ceilings: {
      ilk: "ETH-A",
      bound: "ilk",
      ratioRoom: "666,656.67 DAI",
      ilkLine: {
        line: "950 DAI",
        ilkDebt: "900 DAI",
        room: "100 DAI",
        autoline: { maxLine: "2,000 DAI", gap: "100 DAI", ttl: "3,600 s", reach: "1,000 DAI", liftReady: true },
      },
    },
  });
  const rows = Object.fromEntries(p.inputs.map((i) => [i.label, i.value]));
  assert.equal(rows.line, "950 DAI");
  assert.equal(rows.maxLine, "2,000 DAI");
  assert.equal(rows.gap, "100 DAI");
  assert.equal(rows.ttl, "3,600 s");
  assert.equal(rows["reachable line"], "1,000 DAI");
  assert.equal(rows["reachable line − ilk debt"], "100 DAI");
  assert.match(p.formula, /reachable line − ilk debt/);
  assert.doesNotMatch(p.summary, /maxLine|`/);
});

// ── 6. The system page's Drawable ──────────────────────────────────────────

test("900.6: the system page's Drawable is held to Line − Vat.debt and never below 0", () => {
  const RAD = BigInt(10) ** BigInt(45);
  assert.equal(drawableRad(BigInt(500) * RAD, BigInt(200) * RAD), 200);
  assert.equal(drawableRad(BigInt(50) * RAD, BigInt(200) * RAD), 50);
  assert.equal(drawableRad(BigInt(-5) * RAD, BigInt(200) * RAD), 0);
  assert.equal(drawableRad(BigInt(50) * RAD, BigInt(-1) * RAD), 0);
  const p = availableProv("ETH-A", "500", "0", "200");
  assert.equal(p.formula, "max(0, min(line − debt, Line − Vat debt))");
  assert.deepEqual(
    p.inputs.map((i) => i.label),
    ["line", "debt", "Line − Vat debt"],
  );
});

// ── 7. The ilk page's summaries carry no field names ───────────────────────

test("900.7: the ilk page's receipt summaries are in words; field names stay on the via and input lines", () => {
  const via = "One read at block 1";
  const summaries = [
    ilkProv.ilkLineProv("ETH-A", "DAI", via),
    ilkProv.ilkDrawableProv({ ilk: "ETH-A", via, lineDai: "1", debtDai: "1", globalRoomDai: "1" }),
    ilkProv.ilkVaultShareProv({ ilk: "ETH-A", block: 1, artRaw: "1", ilkArt: "1", rate: "1" }),
    ilkProv.stusdsTotalAssetsProv({ address: "0x1", via, raw: "1" }),
    ilkProv.stusdsWithdrawableProv({
      address: "0x1",
      ilk: "LSEV2-SKY-A",
      via,
      depositsUsds: "1",
      debtUsds: "1",
      dueUsds: "1",
      raw: {
        timestamp: 1,
        totalSupply: "1",
        chi: "1",
        rho: 1,
        str: "1",
        Art: "1",
        rate: "1",
        duty: "1",
        jugRho: 1,
        due: "1",
      },
    }),
    ilkProv.stusdsRateProv({ address: "0x1", via, str: "1" }),
  ].map((p) => p.summary);
  for (const s of summaries) {
    assert.doesNotMatch(s, /`/, s);
    assert.doesNotMatch(s, /\b(chi|str|duty|Art|art|line|Line|rho|maxWithdraw|totalAssets|STUSDS)\b|\(\)/, s);
  }
});

// ── 4. The shared listing search: an ENS name with no address ─────────────

test("900.4: an ENS search with no address gets one line naming the name", () => {
  assert.equal(ensSearchMissNote("Nobody.eth", { address: null }), "nobody.eth does not resolve to an address.");
  assert.equal(
    ensSearchMissNote("nobody.eth", { address: null, failed: true }),
    "nobody.eth could not be looked up. Try again shortly.",
  );
  assert.equal(ensSearchMissNote("vitalik.eth", { address: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045" }), null);
  assert.equal(ensSearchMissNote("0xd8da6bf26964af9d7eed9e03e53415d37aa96045", { address: null }), null);
});

test("900.4: a name under 7 characters, which the search accepts and the resolver refuses, is answered without a request", async () => {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (String(url).includes("nobody")) return new Response(JSON.stringify({ address: null }), { status: 200 });
    if (String(url).includes("broken")) return new Response("", { status: 502 });
    if (String(url).includes("slow"))
      return new Response(JSON.stringify({ address: null, failed: true }), { status: 200 });
    return new Response(JSON.stringify({ address: "0xabc" }), { status: 200 });
  };
  try {
    for (const q of ["a.eth", "ab.eth"]) {
      assert.equal(parseListingSearch(q, false).kind, "ens");
      assert.equal(ensSearchMissNote(q, await lookUpEnsSearch(q)), `${q} does not resolve to an address.`);
    }
    assert.equal(asked.length, 0);
    assert.equal(
      ensSearchMissNote("nobody.eth", await lookUpEnsSearch("nobody.eth")),
      "nobody.eth does not resolve to an address.",
    );
    assert.match(ensSearchMissNote("broken.eth", await lookUpEnsSearch("broken.eth")), /could not be looked up/);
    assert.match(ensSearchMissNote("slowly.eth", await lookUpEnsSearch("slowly.eth")), /could not be looked up/);
    assert.equal(ensSearchMissNote("rune.eth", await lookUpEnsSearch("rune.eth")), null);
  } finally {
    globalThis.fetch = real;
  }
});

// Every listing that resolves an ENS search through lib/shared/listing-search
// renders through the shared listing page, which draws the line.
const ADOPTERS = [
  "components/protocol/alchemix/alchemix-listing.tsx",
  "components/protocol/alchemix/transmuter-listing.tsx",
  "components/protocol/alchemix/v2-listing.tsx",
  "app/(app)/ethereum/makerdao/(views)/makerdao-listing.tsx",
  "components/protocol/makerdao/makerdao-ilk-page.tsx",
  "app/(app)/ethereum/liquity-v1/(views)/stability-pool/sp-listing.tsx",
  "app/(app)/ethereum/liquity-v1/(views)/staking/staking-listing.tsx",
  "components/protocol/liquity/sp-deposit-listing.tsx",
  "app/(app)/sepolia/polaris/(views)/polaris-listing.tsx",
  "app/(app)/sepolia/polaris/(views)/reserve-loans/loan-listing.tsx",
  "app/(app)/sepolia/polaris/(views)/stability-pool/sp-listing.tsx",
  "app/(app)/ethereum/sky-savings/(views)/sky-savings-listing.tsx",
];

test("900.4: every adopter of the shared ENS search renders the shared listing page, which draws the line", () => {
  const page = readFileSync(`${ROOT}components/shared/chain-truth-listing-page.tsx`, "utf8");
  assert.match(
    page,
    /const ensMiss = useEnsSearchMiss\(filters\.q, !loading && error == null && shown\.length === 0\)/,
  );
  assert.match(page, /\?\?\s*ensMiss\s*\?\?/);
  for (const f of ADOPTERS) {
    const src = readFileSync(`${ROOT}${f}`, "utf8");
    assert.match(src, /<ChainTruthListingPage\b/, f);
  }
});
