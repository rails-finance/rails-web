// MakerDAO's receipts open on words (rails-ops ui-jobs 1242) in the terms its
// pages use, and list the amounts their formulas name (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const MAKER = await import("../../lib/makerdao/receipt-notes.ts");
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
};

for (const [family, { notes, never, tokens }] of Object.entries(FAMILIES))
  test(`${family}'s notes are full sentences in its terms`, () => {
    for (const [name, set] of Object.entries(notes).filter(([n]) => n.endsWith("_NOTES")))
      for (const [key, { says, working }] of Object.entries(set)) {
        const at = `${name}.${key}: ${says}`;
        assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, at);
        assert.doesNotMatch(`${says} ${working ?? ""}`, never, at);
        assert.doesNotMatch(says, /undefined|\s\s|, not /, at);
        if (!tokens.sets.includes(name) && !tokens.keys.includes(key)) assert.doesNotMatch(says, tokens.words, at);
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
  for (const prov of [S.systemFeeProv("ETH-A"), S.systemOsmPriceProv("ETH-A", null)])
    for (const row of prov.inputs.filter((r) => r.value === "—"))
      assert.match(row.note, /read with this page|on this row/);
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
