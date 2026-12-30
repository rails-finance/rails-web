// The receipts of MakerDAO, f(x) and Frankencoin open on words (rails-ops
// ui-jobs 1242) in the terms each one's pages use, and list the amounts their
// formulas name (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const MAKER = await import("../../lib/makerdao/receipt-notes.ts");
const FX = await import("../../lib/fx/receipt-notes.ts");
const ZCHF = await import("../../lib/frankencoin/receipt-notes.ts");
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");

/** Each family's note sets, and the words its reader never meets: another
 *  protocol's terms, and the names its contracts use. */
const FAMILIES = {
  makerdao: {
    notes: MAKER,
    never:
      /\b(ilks?|urns?|art|ink|Vat|Vow|Jug|Dog|Spotter|OSM|frob|grab|wad|ray|rad|par|mat|dust|chop|CDPs?|Troves?|loans?|positions?|LTV|LLTV|redemptions?|seized|holder)\b/i,
    // A LockStake vault owes USDS, so a vault's debt is named by neither token.
    tokens: { words: /\b(DAI|USDS)\b/, sets: ["MAKER_SYSTEM_NOTES", "MAKER_STUSDS_NOTES"], keys: ["targetSet"] },
  },
  fx: {
    notes: FX,
    never:
      /\b(Troves?|vaults?|CDPs?|health factor|collateral ratio|LLTV|normalized|raw|settled|socialized|slot|legs?|snapshot|xPOSITIONs?|debt ratio|bonus|stability fee|DAI|ZCHF|holder)\b/i,
  },
  frankencoin: {
    notes: ZCHF,
    never:
      /\b(Troves?|vaults?|CDPs?|health factor|LTV|LLTV|liquidat\w*|auctions?|dollars?|USD|slot|slice|leg|absolute|stability fee|DAI|fxUSD|ppm|minterReserve|FCS)\b/i,
  },
};

for (const [family, { notes, never, tokens }] of Object.entries(FAMILIES))
  test(`${family}'s notes are full sentences in its terms`, () => {
    for (const [name, set] of Object.entries(notes).filter(([n]) => n.endsWith("_NOTES")))
      for (const [key, { says, working }] of Object.entries(set)) {
        const at = `${name}.${key}: ${says}`;
        assert.match(says, /^[A-Z][^.]*\.( ([A-Z]|fxUSD )[^.]*\.)*$/, at);
        assert.doesNotMatch(`${says} ${working ?? ""}`, never, at);
        assert.doesNotMatch(says, /undefined|\s\s|, not /, at);
        if (tokens && !tokens.sets.includes(name) && !tokens.keys.includes(key))
          assert.doesNotMatch(says, tokens.words, at);
      }
  });

/** The formula's words are all rows, and each row has its value. */
const whole = (prov) => {
  assert.deepEqual(untracedInputs(prov.formula, prov.inputs), [], prov.formula);
  for (const row of prov.inputs) assert.ok(row.value, `${prov.formula}: ${row.label} has no value`);
};

test("MakerDAO's shares and sums list the amounts they are worked out from", async () => {
  const S = await import("../../lib/makerdao/system-provenance.ts");
  for (const prov of [
    S.ilkDebtTotalProv(80),
    S.ilkShareProv("ETH-A", "40", "100"),
    S.groupTotalProv("vaults", 20),
    S.groupShareProv("vaults", "60", "100"),
    S.userVaultShareProv(20, "60", "100"),
    S.reconcileProv(true, 80, { debts: "100", unbacked: "5", all: "105" }),
  ])
    whole(prov);
  assert.deepEqual(
    S.ilkShareProv("ETH-A", "40", "100").inputs.map((r) => r.value),
    ["40 DAI", "100 DAI"],
  );
  // The page keeps the yearly rate and the price; what they came from is a dash with its reason.
  for (const prov of [S.systemFeeProv("ETH-A"), S.systemOsmPriceProv("ETH-A", "ETH", null)]) {
    assert.match(prov.rule, /RAY/);
    assert.ok(prov.inputs.some((r) => r.label === "RAY" && r.value === "10^27"));
    for (const row of prov.inputs.filter((r) => r.value === "—"))
      assert.match(row.note, /is worked from it$|; not read$|not in this page's read$/);
  }
  const mat = S.systemOsmPriceProv("ETH-A", "ETH", "145%").inputs.find((r) => r.label === "mat");
  assert.equal(mat.value, "145%");
});

test("a MakerDAO figure's words follow what it was read from", async () => {
  const E = await import("../../lib/makerdao/event-provenance.ts");
  const U = await import("../../lib/makerdao/usd-receipt.ts");
  const V = MAKER.MAKER_VAULT_NOTES;
  assert.equal(E.vaultInkProv("ETH", 1, false, "chain").words, V.collateral);
  assert.equal(E.vaultInkProv("ETH", 1, false, "api").words, V.collateralLogged);
  assert.match(E.peakInkProv("ETH", undefined, true).words.says, /since the vault was last opened counts\.$/);
  assert.equal(E.peakInkProv("ETH").words.says, V.peakCollateral.says);
  const at = { symbol: "ETH", ink: 2, inkSource: "api", price: 100, priceBlock: 1, what: "x" };
  assert.equal(U.makerCollateralUsd(at).prov.words, MAKER.MAKER_EVENT_NOTES.heldUsd);
});

test("f(x)'s pool figures list the amounts they are worked out from", async () => {
  const S = await import("../../lib/fx/system-provenance.ts");
  const at = ["the wstETH pool", "0x1"];
  const checked = {
    totalDebtSharesRaw: "10",
    totalCollSharesRaw: "20",
    debtIndexMultiplier: 1.5,
    collIndexMultiplier: 2,
    totalRawDebtRaw: "15",
    totalRawCollRaw: "10",
  };
  for (const prov of [
    S.positionsMintedProv(...at, 40),
    S.treeNodesProv(...at, 90),
    S.indexIdentityProv(...at, checked),
    S.poolDebtRatioProv(...at, "0x2", { debt: 80, coll: 1, anchor: 100, sym: "stETH" }),
    S.tickDebtProv(...at, 5, "10", 1.5),
    S.tickCollProv(...at, 5, "20", "stETH", 2),
    S.tickRatioProv(...at, 5, { debt: 80, coll: 1, min: 90, sym: "stETH", oracle: "0x2" }),
    S.tickShareProv(...at, 5, { debt: 8, pool: 80 }),
    S.collOutsideLadderProv(...at, "stETH", { total: "20", ticks: "19", index: 2 }),
  ])
    whole(prov);
  assert.equal(S.positionsMintedProv(...at, 40).inputs[0].value, "41");
});

test("Frankencoin's reserve lists its two parts, and a figure's words follow what it is", async () => {
  const S = await import("../../lib/frankencoin/system-provenance.ts");
  const E = await import("../../lib/frankencoin/event-provenance.ts");
  whole(S.reserveIdentityProv("0x1", { equity: "6", minterReserve: "4" }));
  assert.notEqual(S.leadrateProv("0x1", true).words, S.leadrateProv("0x1").words);
  assert.match(S.leadrateProv("0x1", true).via, /nextRatePPM/);

  const N = ZCHF.FRANKENCOIN_EVENT_NOTES;
  assert.equal(E.beforeProv("price", "WETH", {}, null, true).words, N.priceJustBefore);
  assert.equal(E.beforeProv("price", "WETH", {}).words, N.priceLast);
  assert.equal(E.beforeProv("minted", "WETH", {}).words, N.owedLast);
  const SALE = ZCHF.FRANKENCOIN_SALE_NOTES;
  assert.equal(E.challengeFigureProv("size", "averted", "WETH", {}).words, SALE.averted);
  assert.equal(E.challengeFigureProv("size", "started", "WETH", {}).words, SALE.posted);
  // Only an opening's term has no sentence of its own: its caller names the term.
  assert.equal(E.challengeReceiptProv("openTerms", "WETH", {}, "1").words, undefined);
});

test("MakerDAO: a ratio's change names the change, and leftover collateral is said to be where it is", async () => {
  const E = await import("../../lib/makerdao/event-provenance.ts");
  const N = MAKER.MAKER_EVENT_NOTES;
  const change = E.eventChangeProv("Collateral ratio change", "210%", "180%");
  assert.equal(change.words, N.changeAtPrice);
  assert.deepEqual(
    change.inputs.map((r) => [r.label, r.value]),
    [
      ["after", "210%"],
      ["before", "180%"],
    ],
  );
  // Clipper credits it unlocked; LockStake's engine locks it back, less its fee.
  const { returnedProv } = await import("../../lib/makerdao/life.ts");
  for (const [credited, relocked] of [
    [E.auctionProv("leftover", {}), E.auctionProv("leftover relocked", {})],
    [returnedProv([], "ETH"), returnedProv([], "SKY", false, true)],
  ]) {
    assert.match(credited.words.says, /credited to the vault as unlocked collateral, for the owner to withdraw\.$/);
    assert.match(relocked.words.says, /takes its exit fee from it and locks the rest in the vault\.$/);
  }
});
