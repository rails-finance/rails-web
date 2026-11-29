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
const { availableProv, ceilingProv, ilkDebtProv, ilkDebtTotalProv, systemFeeProv } = await import(
  "../../lib/makerdao/system-provenance.ts"
);
const ilkProv = await import("../../lib/makerdao/ilk-provenance.ts");
const { ensMissLookup, ensSearchMissNote, lookUpEnsSearch, parseListingSearch } = await import(
  "../../lib/shared/listing-search.ts"
);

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

test("900.1: room to borrow on an autoline ilk is the line one draw can reach", () => {
  const ceilings = { line: 950, maxLine: 2000, ilkDebt: 900, systemLine: 1e9, systemDebt: 0 };
  const ready = makerBorrowRoom(1e6, 1.5, 10, { ...ceilings, autoline: auto(5000) });
  assert.equal(ready.bound, "ilk");
  assert.equal(ready.ilkRoom, 100);
  assert.deepEqual(ready.reach, {
    line: 1000,
    lift: 1000,
    liftReady: true,
    atMax: false,
    lifts: true,
    liftPending: false,
  });
  const waiting = makerBorrowRoom(1e6, 1.5, 10, { ...ceilings, autoline: auto(2000) });
  assert.equal(waiting.ilkRoom, 50);
  // The old bound, with no gap read.
  assert.equal(makerBorrowRoom(1e6, 1.5, 10, ceilings).ilkRoom, 1100);
  assert.equal(makerBorrowRoom(1e6, 1.5, 10, ceilings).reach.atMax, true);
});

test("900.1: a lift raises the global ceiling's room by as much as the ilk's", () => {
  const base = { line: 950, maxLine: 2000, ilkDebt: 900, systemLine: 1000, systemDebt: 960 };
  const ready = makerBorrowRoom(1e6, 1.5, 10, { ...base, autoline: auto(5000) });
  assert.equal(ready.systemLift, 50);
  assert.equal(ready.systemRoom, 90);
  assert.equal(ready.bound, "system");
  const waiting = makerBorrowRoom(1e6, 1.5, 10, { ...base, autoline: auto(2000) });
  assert.equal(waiting.systemLift, 0);
  assert.equal(waiting.systemRoom, 40);
});

test("900.1: the ceiling line names a lift only where one applies", () => {
  const SYS = { systemLine: 1e9, systemDebt: 0 };
  const sub = (line, ilkDebt, gapDai, at) => {
    const r = makerBorrowRoom(1e6, 1.5, 10, {
      line,
      maxLine: 2000,
      ilkDebt,
      ...SYS,
      autoline: { gapDai, ttlSeconds: 3600, lastIncAt: 1000, at },
    });
    return makerCeilingSub(r, "ETH-A", line);
  };
  // A lift applies: ttl has passed and debt + gap is above line.
  assert.equal(sub(950, 900, 100, 5000), "up to the ETH-A ceiling after one autoline lift");
  // Waiting on ttl with room under the line as it stands.
  assert.equal(sub(950, 900, 100, 2000), "up to the ETH-A ceiling");
  // Waiting on ttl with the line full: the lift will come.
  assert.equal(sub(900, 900, 100, 2000), "the ETH-A ceiling is full until the next autoline lift");
  // Line at or above debt + gap: no lift applies.
  assert.equal(sub(1500, 900, 100, 5000), "up to the ETH-A ceiling");
  assert.equal(sub(900, 900, 0, 5000), "the ETH-A ceiling is full");
  // The lift reaches maxLine, and a line at maxLine.
  assert.equal(sub(1950, 1950, 100, 5000), "up to the ETH-A autoline maximum");
  assert.equal(sub(2000, 2000, 100, 5000), "the ETH-A autoline maximum is reached");
  // A line above a maxLine governance lowered is the ceiling as it stands.
  assert.equal(sub(2500, 2400, 100, 5000), "up to the ETH-A ceiling");
  assert.equal(sub(2500, 2500, 100, 5000), "the ETH-A ceiling is full");
  // No gap read: the bound is maxLine.
  assert.equal(
    makerCeilingSub({ bound: "ilk", room: 5, autoline: true, reach: null }, "ETH-A", 950),
    "up to the ETH-A autoline maximum",
  );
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
  assert.equal(p.formula, "max(0, min(line − debt, Line − Vat.debt))");
  assert.deepEqual(
    p.inputs.map((i) => i.label),
    ["line", "debt", "Line − Vat.debt"],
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
    // The system lane's receipts the ilk page renders in its head.
    ilkDebtProv("ETH-A", "1", "1", "DAI", via),
    systemFeeProv("ETH-A", via),
    ceilingProv("ETH-A", "auto", via),
    ceilingProv("LSEV2-SKY-A", "stusds", via),
    ceilingProv("ETH-A", "fixed", via),
    ceilingProv("ETH-A", "closed", via),
    ilkDebtTotalProv(40),
  ].map((p) => p.summary);
  for (const s of summaries) {
    assert.doesNotMatch(s, /`/, s);
    assert.doesNotMatch(
      s,
      /\b(chi|str|duty|Art|art|line|Line|rho|maxWithdraw|totalAssets|STUSDS|ttl|maxLine|ilk|ray|rad|totalSupply|Due)\b|\(\)/,
      s,
    );
  }
});

// ── 4. The shared listing search: an ENS name with no address ─────────────

test("900.4: an ENS search with no address gets one line naming the name", () => {
  assert.equal(ensSearchMissNote("Nobody.eth", { address: null }), "nobody.eth resolves to no address.");
  assert.equal(
    ensSearchMissNote("nobody.eth", { address: null, failed: true }),
    "The ENS lookup for nobody.eth did not answer. Try again shortly.",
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
      assert.equal(ensSearchMissNote(q, await lookUpEnsSearch(q)), `${q} resolves to no address.`);
    }
    assert.equal(asked.length, 0);
    assert.equal(
      ensSearchMissNote("nobody.eth", await lookUpEnsSearch("nobody.eth")),
      "nobody.eth resolves to no address.",
    );
    assert.match(ensSearchMissNote("broken.eth", await lookUpEnsSearch("broken.eth")), /did not answer/);
    assert.match(ensSearchMissNote("slowly.eth", await lookUpEnsSearch("slowly.eth")), /did not answer/);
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
  assert.match(page, /const emptyNow = !shownLoading && !refreshing && error == null && shown\.length === 0;/);
  // An ownerSearch listing (ui-jobs 906) says it from its own lookup's answer.
  assert.match(page, /useEnsSearchMiss\(filters\.q, !ownerSearch && emptyNow\)/);
  assert.match(page, /const ensMiss = ownerSearch \? \(emptyNow \? gate\.note : null\) : ensMissSeparate;/);
  assert.match(page, /\?\?\s*ensMiss\s*\?\?/);
  for (const f of ADOPTERS) {
    const src = readFileSync(`${ROOT}${f}`, "utf8");
    assert.match(src, /<ChainTruthListingPage\b/, f);
  }
});

test("900.4: the empty page's lookup waits for the name to settle and asks once per name", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = [];
  const look = async (name, _base, signal) => {
    asked.push({ name, signal });
    return { address: null };
  };
  const l = ensMissLookup({ look });
  const notes = [];
  // Typing "nobody.eth" a key at a time: only the settled name is asked.
  for (const q of ["n.eth", "no.eth", "nob.eth", "nobo.eth", "nobod.eth", "nobody.eth"]) {
    l.ask(q, (n) => notes.push(n));
    t.mock.timers.tick(100);
  }
  assert.equal(asked.length, 0);
  t.mock.timers.tick(400);
  assert.deepEqual(
    asked.map((a) => a.name),
    ["nobody.eth"],
  );
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(notes, ["nobody.eth resolves to no address."]);
  // Asked again, the answer is kept: no second request.
  l.ask("nobody.eth", (n) => notes.push(n));
  assert.equal(asked.length, 1);
  assert.equal(notes.length, 2);
});

test("900.4: a lookup cancelled while in flight leaves no note", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let release;
  const look = (_name, _base, signal) =>
    new Promise((resolve) => {
      release = () => resolve(signal.aborted ? { address: null, failed: true } : { address: null });
    });
  const l = ensMissLookup({ look });
  const notes = [];
  l.ask("nobody.eth", (n) => notes.push(n));
  t.mock.timers.tick(400);
  l.cancel();
  release();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(notes, []);
});

test("900.1: where a lift applies, the receipt's global rows add it to Line", () => {
  const p = borrowHeadroomProv("150%", {
    collateralUsd: "$1,000,000.00",
    debt: "10 DAI",
    result: "90 DAI",
    ceilings: {
      ilk: "ETH-A",
      bound: "system",
      ratioRoom: "666,656.67 DAI",
      ilkLine: {
        line: "950 DAI",
        ilkDebt: "900 DAI",
        room: "100 DAI",
        autoline: {
          maxLine: "2,000 DAI",
          gap: "100 DAI",
          ttl: "3,600 s",
          reach: "1,000 DAI",
          liftReady: true,
          lifts: true,
        },
      },
      system: { line: "1,000 DAI", debt: "960 DAI", room: "90 DAI", lift: "50 DAI" },
    },
  });
  const rows = Object.fromEntries(p.inputs.map((i) => [i.label, i]));
  assert.equal(rows.lift.value, "50 DAI");
  assert.match(rows.lift.note, /Line − line \+ lineNew/);
  assert.equal(rows["Line + lift − Vat.debt"].value, "90 DAI");
  assert.match(p.formula, /Line \+ lift − Vat\.debt/);
  assert.match(p.summary, /raised by the same lift/);
});
