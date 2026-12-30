// The words an Aave V4 or Aave vault figure's receipt opens with (rails-ops
// ui-jobs 1242, lib/aave-v4/receipt-notes.ts, lib/aave-vaults/receipt-notes.ts):
// each is full sentences with no value in them, keeps to V4's terms, and is on
// some figure; a note picked by a case is picked by the condition its figure
// uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import * as V4 from "../../lib/aave-v4/receipt-notes.ts";
import * as VAULTS from "../../lib/aave-vaults/receipt-notes.ts";

registerAppResolver();

const root = new URL("../../", import.meta.url);
const under = (dir) =>
  readdirSync(new URL(dir, root), { withFileTypes: true })
    .filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
    .map((f) => readFileSync(new URL(`${dir}/${f.name}`, root), "utf8"));
const sources = [
  "lib/aave-v4",
  "lib/aave-vaults",
  "components/protocol/aave-v4",
  "components/aave-v4",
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

test("every note is one or two sentences with no value in it, and some figure uses it", () => {
  for (const [set, notes] of [...sets(V4), ...sets(VAULTS)])
    for (const [key, note] of Object.entries(notes)) {
      holds(note, `${set}.${key}`);
      if (set !== "V4_PARAM_NOTES" && set !== "SHARES_MOVED_NOTES")
        assert.ok(sources.includes(`${set}.${key}`), `${set}.${key} is on no figure`);
    }
});

test("V4's notes keep V4's terms", () => {
  // V4 has spokes and hubs in place of a Pool, a collateral factor in place of
  // a liquidation threshold, no efficiency mode, and "Interest charged" for a
  // debt's interest (rails-ops standards/lexicon.md).
  for (const [set, notes] of sets(V4))
    for (const [key, { says }] of Object.entries(notes))
      assert.doesNotMatch(
        says,
        /\bPool\b|liquidation threshold|efficiency|collateral switch|interest accrued|accrued interest|\bPM\b|Trove/i,
        `${set}.${key}`,
      );
});

test("the notes the shared vault card and flows draw name no protocol", () => {
  for (const set of ["VAULT_FLOW_NOTES", "VAULT_EVENT_NOTES"])
    for (const [key, { says }] of Object.entries(VAULTS[set]))
      assert.doesNotMatch(says, /Aave|Umbrella|sGHO|MetaMorpho|Yearn/, `${set}.${key}`);
});

test("a debt's balance at an event says the premium is apart, and a supply's does not", () => {
  const said = new Set();
  for (const when of ["before", "after"]) {
    const [supply, debt] = ["supply", "debt"].map((s) => V4.v4BalanceNote(s, when));
    holds(supply, `supply ${when}`);
    holds(debt, `debt ${when}`);
    assert.match(debt.says, /premium/);
    assert.doesNotMatch(supply.says, /premium/);
    said.add(supply.says).add(debt.says);
  }
  assert.equal(said.size, 4);
});

const figures = {
  block: 100,
  paused: false,
  hubDrawn: 30,
  liquidity: 70,
  spokeBorrowed: 20,
  drawCap: 40,
  raw: { hub: {} },
};
const names = { symbol: "WETH", spoke: "Main", hub: "Core" };

test("a setting's words follow the setting, and a paused row says whether where it is not", async () => {
  const { headParamProv } = await import("../../lib/aave-v4/market-provenance.ts");
  const of = (param, f = figures) => headParamProv(f, "spoke", `WETH ${param}`, "call()", "what it is", names).words;
  for (const [param, note] of Object.entries(V4.V4_PARAM_NOTES))
    assert.equal(of(param, { ...figures, paused: true }), note, param);
  assert.equal(of("paused"), V4.V4_MARKET_NOTES.pausedWhether);
});

test("a usage ratio lists the two amounts it divides, and one not read says so", async () => {
  const P = await import("../../lib/aave-v4/market-provenance.ts");
  const rows = (p) => p.inputs.map((i) => `${i.label} ${i.value}`);
  const c = { chainId: 1, block: 100 };
  assert.deepEqual(rows(P.utilizationProv(figures, names)), ["drawn 30 WETH", "liquidity 70 WETH"]);
  assert.deepEqual(rows(P.creditUsedProv(figures, names)), ["owed 20 WETH", "draw cap 40 WETH"]);
  const of = { borrowed: 5, most: null, symbol: "GHO" };
  assert.deepEqual(rows(P.storedRatioProv("credit used", "GHO", c, of)), ["owed 5 GHO", "draw cap not read"]);
  assert.deepEqual(rows(P.storedRatioProv("utilization", "GHO", c, { ...of, most: 8 })), [
    "borrowed 5 GHO",
    "supplied 8 GHO",
  ]);
});

test("a peak that skipped an unpriced moment says it can be higher", async () => {
  const { aaveV4PeakReceipt } = await import("../../lib/aave-v4/usd-receipt.ts");
  const peak = { block: 100, legs: [{ symbol: "WETH", amount: 2, price: 1500, priceBlock: 99 }] };
  const words = (side, skipped) => aaveV4PeakReceipt("Peak", side, { ...peak, skipped }).prov.words;
  const N = V4.V4_POSITION_NOTES;
  assert.equal(words("supply", false), N.peakCollateral);
  assert.equal(words("debt", false), N.peakDebt);
  assert.equal(words("supply", true), N.peakCollateralPart);
  assert.equal(words("debt", true), N.peakDebtPart);
  assert.equal(aaveV4PeakReceipt("Peak", "debt", peak).usd, 3000);
});

test("a vault position's value multiplies out to its dollars, the wrapper's price among its rows", async () => {
  const P = await import("../../lib/aave-vaults/vault-provenance.ts");
  const c = { vault: "0x1", censusBlock: 100 };
  const v = {
    usdE8: "4200000000",
    pricedBlock: 100,
    oracle: "0x2",
    pricedAsset: "0x3",
    oraclePriceE8: "100000000",
    asset: "0x4",
    assetSymbol: "waUSDC",
    assetDecimals: 6,
    shareUnitAssets: "1050000",
    underlyingUnitAssets: null,
    underlyingDecimals: null,
  };
  const n = (i) => Number(i.value.replace(/[$,]|\s.*/g, ""));
  const product = (p) => p.inputs.reduce((a, i) => a * n(i), 1);
  const plain = P.aaveVaultValueUsdProv(c, v, 18, "40");
  assert.equal(plain.words, VAULTS.VAULT_HOLDER_NOTES.worth);
  assert.equal(product(plain), 42);
  const through = P.aaveVaultValueUsdProv(
    c,
    { ...v, underlyingUnitAssets: "1200000", underlyingDecimals: 6 },
    18,
    "40",
  );
  assert.equal(through.words, VAULTS.VAULT_HOLDER_NOTES.worthThrough);
  assert.ok(Math.abs(product(through) - 50.4) < 1e-9);
  assert.match(P.aaveVaultValueUsdProv(c, { ...v, assetDecimals: null }, 18, "40").inputs[1].value, /raw units$/);
  assert.equal(P.aaveVaultUnpricedProv(c, v).words, undefined);
});

test("a holder's balance before a row is the balance after less what moved", async () => {
  const P = await import("../../lib/aave-vaults/vault-timeline-provenance.ts");
  const row = P.vaultTimelineBalanceBeforeProv(
    { blockNumber: 100 },
    { balanceAfter: "7000000", sharesDelta: "-3000000", shareDecimals: 6 },
  );
  const [after, moved] = row.inputs.map((i) => Number(i.value));
  assert.equal(after - moved, 10);
});
