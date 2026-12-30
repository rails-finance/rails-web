// The words a Compound V3, Compound V2 or Moonwell figure's receipt opens with
// (rails-ops ui-jobs 1242, lib/compound/receipt-notes.ts,
// lib/comptroller/receipt-notes.ts): each is full sentences with no value in
// them, keeps to the protocol's terms, and is on some figure; a note picked by
// a case is picked by the condition its figure uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as COMET from "../../lib/compound/receipt-notes.ts";
import * as COMPTROLLER from "../../lib/comptroller/receipt-notes.ts";
import * as SHARED from "../../lib/shared/event-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const under = (dir) =>
  readdirSync(new URL(dir, root), { withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && f.name !== "receipt-notes.ts")
    .map((f) => readFileSync(new URL(`${dir}/${f.name}`, root), "utf8"));
const sources = [
  "lib/compound",
  "lib/compound-v2",
  "lib/moonwell",
  "lib/comptroller",
  "lib/shared",
  "components/protocol/compound",
  "components/protocol/compound-v2",
  "components/protocol/moonwell",
  "components/shared",
  "components/wallet/tables",
]
  .flatMap(under)
  .join("\n");

const sets = (m) => Object.entries(m).filter(([name, v]) => name.endsWith("_NOTES") && typeof v === "object");
const holds = ({ says, working }, at) => {
  assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${says}`);
  assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(/, at);
  assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
};
const shared = new Set(Object.keys(SHARED.eventNotes("comet")));

test("every note is one or two sentences with no value in it, and some figure uses it", () => {
  for (const [set, notes] of [...sets(COMET), ...sets(COMPTROLLER)])
    for (const [key, note] of Object.entries(notes)) {
      holds(note, `${set}.${key}`);
      if (set === "COMET_EVENT_NOTES" && shared.has(key)) continue;
      assert.ok(sources.includes(`${set}.${key}`), `${set}.${key} is on no figure`);
    }
  for (const [key, note] of Object.entries(SHARED.ROW_PRICE_NOTES)) {
    holds(note, `ROW_PRICE_NOTES.${key}`);
    assert.ok(sources.includes(`ROW_PRICE_NOTES.${key}`), `ROW_PRICE_NOTES.${key} is on no figure`);
  }
});

test("the notes keep each protocol's terms", () => {
  // An account in a market, in all three. V3 has no market tokens and says
  // "liquidation point"; V2 and Moonwell share their sentences, so neither
  // brand, neither token and neither name for the limit is in them.
  const either = /\bPool\b|liquidation threshold|health factor|efficiency|Trove|\bposition\b|absorb|\bwallet\b/i;
  for (const [set, notes] of [...sets(COMET), ...sets(COMPTROLLER)])
    for (const [key, { says }] of Object.entries(notes)) assert.doesNotMatch(says, either, `${set}.${key}`);
  for (const [set, notes] of sets(COMET))
    for (const [key, { says }] of Object.entries(notes))
      assert.doesNotMatch(says, /market's tokens|credit limit|oracle|\bComet\b/i, `${set}.${key}`);
  for (const [set, notes] of sets(COMPTROLLER))
    for (const [key, { says }] of Object.entries(notes))
      assert.doesNotMatch(
        says,
        /cToken|mToken|Compound|Moonwell|Comptroller|liquidation (point|line)|price feed gives/,
        `${set}.${key}`,
      );
});

test("a base balance's words follow its side, its moment and whether interest is in it", () => {
  const said = new Set();
  for (const swept of [false, true])
    for (const when of ["before", "after"]) {
      for (const side of ["lend", "borrow"]) {
        const n = COMET.cometBaseNote(side, when, swept);
        holds(n, `${side} ${when} ${swept}`);
        assert.equal(/Interest is not in it/.test(n.says), swept);
        said.add(n.says);
      }
      const signed = COMET.cometSignedNote(when, swept);
      holds(signed, `signed ${when} ${swept}`);
      said.add(signed.says);
    }
  assert.equal(said.size, 12);
});

test("a side's worth says when, and a total that leaves an asset out says so", async () => {
  const { sideTotals } = await import("../../lib/shared/sheet-usd-rows.ts");
  const { replayNotes } = await import("../../lib/shared/replay-totals.ts");
  const said = new Set();
  for (const side of ["supply", "debt"])
    for (const when of ["last", "before", "after"])
      for (const step of ["event", "transaction"]) {
        const n = SHARED.sideWorthNote(side, when, step);
        holds(n, `${side} ${when} ${step}`);
        holds(SHARED.leavesOutUnpriced(n), `${side} ${when} ${step}, part`);
        said.add(n.says);
      }
  assert.equal(said.size, 12);
  assert.equal(
    replayNotes("debt")("at the last event").words.says,
    SHARED.sideWorthNote("debt", "last", "transaction").says,
  );

  const eth = { symbol: "ETH", amount: 1, price: 2000 };
  const odd = { symbol: "ODD", amount: 5, price: null, noPrice: "none" };
  const of = (xs) => sideTotals("collateral", { before: xs, after: xs }, [], replayNotes("collateral"));
  const whole = of([eth]);
  const part = of([eth, odd]);
  assert.equal(whole.before.info.words.says, SHARED.sideWorthNote("supply", "before", "transaction").says);
  assert.equal(whole.after.info.words.says, SHARED.sideWorthNote("supply", "after", "transaction").says);
  assert.match(part.after.info.words.says, /An asset with no price is not in it\.$/);
  // A total not worked out has no words over its reason.
  assert.equal(part.after.partial.whole.info.words, undefined);
});

test("a peak that counts from the last opening says so, with interest or without", async () => {
  const { peakSince } = await import("../../lib/shared/peak-since.ts");
  const P = COMET.COMET_POSITION_NOTES;
  const C = COMPTROLLER.COMPTROLLER_POSITION_NOTES;
  for (const words of [P.peakLent, P.peakOwed, P.peakCollateral, P.peakLentSwept, C.peakSupplied, C.peakOwed]) {
    const base = { kind: "chain", summary: "s", words };
    const since = peakSince(base, 1600000000);
    assert.match(since.words.says, / since it was last opened, taken after /);
    holds(since.words, words.says);
    assert.equal(since.inputs.at(-1).label, "counted from");
    assert.equal(peakSince(base, undefined).words, words);
  }
});

const comet = { comet: "0x1", marketLabel: "USDC", blockNumber: 100 };

test("V3's figures pick their words by the side and the case they draw", async () => {
  const P = await import("../../lib/compound/event-provenance.ts");
  const E = COMET.COMET_EVENT_NOTES;
  const N = COMET.COMET_POSITION_NOTES;
  const swept = { ...comet, source: "sweep" };
  assert.equal(P.baseDeltaProv("USDC", "supply", comet).words, E.supplied);
  assert.equal(P.baseDeltaProv("USDC", "withdraw", comet).words, E.withdrawn);
  assert.equal(P.transferBaseProv("USDC", "in", comet).words, E.received);
  assert.equal(P.transferCollateralProv("WETH", "out", comet).words, E.collateralSent);
  for (const [fn, when] of [
    [P.baseAfterProv, "after"],
    [P.baseBeforeProv, "before"],
  ])
    for (const [coords, isSwept] of [
      [comet, false],
      [swept, true],
    ]) {
      assert.deepEqual(fn("USDC", coords, "borrow").words, COMET.cometBaseNote("borrow", when, isSwept));
      assert.deepEqual(fn("USDC", coords, "lend").words, COMET.cometBaseNote("lend", when, isSwept));
      assert.deepEqual(fn("USDC", coords).words, COMET.cometSignedNote(when, isSwept));
    }
  assert.equal(P.peakBaseProv("USDC", "borrow", swept).words, N.peakOwedSwept);
  assert.equal(P.peakBaseProv("USDC", "lend", comet).words, N.peakLent);
  const kept = { seizedUsd: "$1", creditedUsd: "$2" };
  assert.equal(P.absorbKeptProv(comet, { ...kept, short: true }).words, E.reservesPaid);
  assert.equal(P.absorbKeptProv(comet, { ...kept, short: false }).words, E.penalty);
  const factor = { value: "80%", readBlock: 99 };
  assert.equal(P.absorbFactorProv("WETH", "liquidate factor", comet, factor).words, E.liquidateFactor);
  assert.equal(P.absorbFactorProv("WETH", "liquidation factor", comet, factor).words, E.creditFactor);
});

test("V2's and Moonwell's supplies multiply out from their rows, and an amount a row lacks says so", async () => {
  const V2 = await import("../../lib/compound-v2/event-provenance.ts");
  const MW = await import("../../lib/moonwell/event-provenance.ts");
  const product = (p) => p.inputs.slice(-2).reduce((a, i) => a * BigInt(i.value), 1n) / 10n ** 18n;
  const tokens = "500000000000";
  const rate = "200000000000000000000000000";
  const v2 = { cTokensBefore: tokens, cTokensAfter: tokens, exchangeRate: rate, supplyAfter: "100000000000000000000" };
  const mw = { mTokensBefore: tokens, mTokensAfter: tokens, exchangeRateRaw: rate, supplyAfter: v2.supplyAfter };
  for (const [P, raw, t] of [
    [V2, v2, "cDAI"],
    [MW, mw, "mDAI"],
  ]) {
    assert.equal(product(P.supplyAfterProv("DAI", t, {}, raw)), BigInt(raw.supplyAfter));
    assert.equal(product(P.supplyBeforeProv("DAI", t, {}, raw)), BigInt(raw.supplyAfter));
    for (const row of P.supplyAfterProv("DAI", t, {}, {}).inputs.slice(-2)) {
      assert.equal(row.value, undefined);
      assert.match(row.note, /not on this row$/);
    }
  }
});

test("V2's seized tokens say the protocol burns a part only where it does", async () => {
  const V2 = await import("../../lib/compound-v2/event-provenance.ts");
  const E = COMPTROLLER.COMPTROLLER_EVENT_NOTES;
  const of = (share) => V2.seizeTokensProv("cDAI", {}, "1", share).words;
  assert.equal(of(true), E.tokensSeizedShared);
  assert.equal(of(false), E.tokensSeized);
  assert.equal(of(undefined), E.tokensSeized);
  assert.match(E.tokensSeizedShared.says, /burns a part/);
  assert.doesNotMatch(E.tokensSeized.says, /burn/);
  assert.equal(V2.seizeLegProv("cDAI", "seize_burn", {}).words, E.seizedByProtocol);
});

test("a verdict's words follow the side of the line the account is on", async () => {
  const V2 = await import("../../lib/compound-v2/position-provenance.ts");
  const MW = await import("../../lib/moonwell/position-provenance.ts");
  const N = COMPTROLLER.COMPTROLLER_POSITION_NOTES;
  assert.equal(V2.comptrollerVerdictProv("Account liquidity", false).words, N.room);
  assert.equal(V2.comptrollerVerdictProv("Past the line", true).words, N.past);
  assert.equal(MW.comptrollerVerdictProv("Credit remaining", false).words, N.room);
  assert.equal(MW.comptrollerVerdictProv("Credit remaining", true).words, N.shortfall);
});

const family = {
  name: "Compound V2",
  chainId: 1,
  comptroller: "0x1",
  token: "cToken",
  period: "block",
  oracleName: "Oracle",
  lane: "markets",
  rateYear: null,
  apy: { steps: 365, formula: "f", source: "s", href: null, compounding: "c" },
};
const coords = { blockNumber: 100, symbol: "DAI" };

test("a market's words follow its case: priced, capped, paused, and its rate model's shape", async () => {
  const P = await import("../../lib/comptroller/markets-provenance.ts");
  const N = COMPTROLLER.COMPTROLLER_MARKET_NOTES;
  assert.equal(P.cmSummaryValueProv(family, coords, "supplied", []).words, N.suppliedAll);
  assert.equal(
    P.cmSummaryValueProv(family, coords, "borrowed", [{ symbol: "ODD", amount: 1 }]).words,
    N.borrowedPriced,
  );
  assert.equal(P.cmAvailableProv(family, coords, true).words, N.availableWorth);
  assert.equal(P.cmAvailableProv(family, coords, false).words, N.available);
  assert.equal(P.cmCapProv(family, coords, "supply", "closed").words, N.capClosed);
  assert.equal(P.cmCapProv(family, coords, "borrow", "none").words, N.capNone);
  assert.equal(P.cmCapProv(family, coords, "borrow", "used", { amount: 1, cap: 2 }).words, N.capBorrow);
  assert.equal(P.cmPauseProv(family, coords, "supply", true).words, N.supplyPaused);
  assert.equal(P.cmPauseProv(family, coords, "borrow", false).words, N.borrowOpen);
  assert.equal(P.cmRateTermProv(family, coords, "multiplier", true).words, N.rateSlope);
  assert.equal(P.cmRateTermProv(family, coords, "multiplier", false).words, N.rateSlopeBelow);
  const rows = (m) => P.cmCurveProv(family, coords, m).inputs.map((i) => `${i.label} ${i.value ?? ""}`.trim());
  const line = { base: 0.02, multiplier: 0.1, jump: null, kink: null, reservesInUtil: false };
  assert.deepEqual(rows({ ...line, shape: "linear" }), ["U", "base 2%", "multiplier 10%"]);
  assert.deepEqual(rows({ ...line, shape: "jump", kink: 0.8, jump: null }), [
    "U",
    "base 2%",
    "multiplier 10%",
    "kink 80%",
    "jump not read",
  ]);
});
