// A liquidation's fee on its card (ui-jobs 1341), Aave V3 and SparkLend: the
// index's mark names the transfer, so the card, the copy, the title, the Type
// filter and the flow sums agree with its liquidation loaded or not. With it
// not loaded, no word sends a reader to a card the page does not hold.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const savedOf = (f) => JSON.parse(readFileSync(path.join(REPO, `scripts/verify/fixtures/${f}-flow-legs.json`), "utf8"));
const FAMILIES = { "aave-v3": savedOf("aave-v3"), spark: savedOf("spark") };
const TREASURY = {
  "aave-v3": "0x464c71f6c2f760dda6093dcb91c24c39e5d6e18c",
  spark: "0xb137e7d16564c81ae2b0c8ee6b55de81dd46ece5",
};

/** A saved fee, and its liquidation where `loaded`. */
const rowsOf = (family, { mark, loaded }) => {
  const all = FAMILIES[family].cases.flatMap((c) => c.rows);
  const fee = all.find((r) => r.action === "transfer_out" && r.counterparty?.toLowerCase() === TREASURY[family]);
  const liquidation = all.find((r) => r.action === "liquidation" && r.tx_hash === fee.tx_hash);
  const { liquidation_fee: _, ...bare } = fee;
  return [mark == null ? bare : { ...bare, liquidation_fee: mark }, ...(loaded ? [liquidation] : [])];
};
const KINDS = [true, false, null].flatMap((mark) => [true, false].map((loaded) => ({ mark, loaded })));
const CASES = Object.keys(FAMILIES).flatMap((family) => KINDS.map((o) => [family, o]));
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      ...["--require", "./scripts/test/yaml-require.cjs", "--import", "tsx", "--no-warnings"],
      "scripts/test/liquidation-fee-card.render.mjs",
    ],
    {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 1e8,
      input: JSON.stringify({
        cases: CASES.map(([family, o]) => ({ family, rows: rowsOf(family, o) })),
        metas: Object.values(FAMILIES).flatMap((f) => Object.entries(f.tokens)),
      }),
    },
  ),
);
const read = (family, mark, loaded) =>
  out[CASES.findIndex(([f, o]) => f === family && o.mark === mark && o.loaded === loaded)];

/** What every surface says of a fee, and of a plain transfer to the treasury. */
const isFee = (r, yes) => {
  assert.equal(/protocol fee/.test(r.title), yes, r.title);
  assert.equal(/protocol fee/.test(r.heading), yes, r.heading);
  assert.equal(/protocol fee/.test(r.card), yes, r.card);
  assert.equal(/protocol fee/.test(r.copied.join(" ")), yes, r.copied.join(" "));
  assert.deepEqual(r.copied, r.drawn);
};

for (const family of Object.keys(FAMILIES)) {
  test(`${family}: a fee the index marks reads as one, its liquidation loaded or not`, () => {
    for (const loaded of [true, false]) {
      const r = read(family, true, loaded);
      isFee(r, true);
      // The sheet's row names the fee as the card's head does.
      assert.match(r.card, /Collateral( WETH)?Liquidation protocol fee/);
      assert.doesNotMatch(r.card, /transfer(red)? out/i);
      assert.equal(r.key, "liquidation_fee");
      assert.equal(r.exported, "Liquidation protocol fee");
      assert.deepEqual(r.legs, ["liquidatedCollateral"]);
    }
  });

  test(`${family}: with its liquidation not loaded, a fee's words stand alone`, () => {
    const r = read(family, true, false);
    assert.equal(r.copied.length, 1, r.copied.join(" "));
    assert.match(r.copied[0], /treasury as a liquidation's protocol fee\.$/);
    assert.doesNotMatch(r.card, /the liquidation[’']s|the liquidation in the same transaction/i);
    assert.match(read(family, true, true).copied[0], /treasury as the liquidation's protocol fee\.$/);
    assert.match(read(family, true, true).card, /the liquidation[’']s card/i);
  });

  test(`${family}: a transfer the index marks as no fee stays a transfer`, () => {
    for (const loaded of [true, false]) {
      const r = read(family, false, loaded);
      isFee(r, false);
      assert.equal(r.key, "transfer_out");
      assert.equal(r.exported, "Transferred out");
      assert.deepEqual(r.legs, ["transferredOut"]);
    }
  });

  test(`${family}: without a mark, a liquidation loaded beside it makes a fee`, () => {
    isFee(read(family, null, true), true);
    isFee(read(family, null, false), false);
  });

  test(`${family}: the flows take off what the balance fell by, however the fee is filed`, () => {
    const [fee, liquidation] = rowsOf(family, { mark: true, loaded: true });
    const near = (n, raw) => assert.ok(Math.abs(n / (Number(raw) / 1e18) - 1) < 1e-9, `${n} against ${raw}`);
    for (const mark of [true, null]) {
      near(read(family, mark, true).taken, BigInt(fee.chain_supply_before) - BigInt(liquidation.chain_supply_after));
      near(read(family, mark, false).taken, BigInt(fee.chain_supply_before) - BigInt(fee.chain_supply_after));
    }
  });
}
