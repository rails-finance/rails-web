// The receipts of an asset page's figure where the token has no stored price
// (lib/shared/asset-explorer.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const { priceRows, rosterPages } = await import("../../lib/shared/asset-prices.ts");
const { cardFigureProv, SUPPLY_FORMULA } = await import("../../lib/shared/asset-explorer.ts");

const known = JSON.parse(
  readFileSync(new URL("../verify/fixtures/receipt-inputs-known.json", import.meta.url), "utf8"),
);

const figure = (from, extra = {}) => ({
  label: "Supply",
  amount: 1,
  unit: "ZCHF",
  asOf: null,
  title: "Every ZCHF on Ethereum",
  from,
  ...extra,
});

test("the Trove debt lists how many Troves it adds", () => {
  const p = cardFigureProv(
    figure({ kind: "troves", count: 1234, reads: 2, readAt: 1766654040 }, { label: "Trove debt", unit: "BOLD" }),
  );
  assert.match(p.summary, /^BOLD trove debt — every ZCHF on Ethereum\. The list states no block/);
  assert.deepEqual(untracedInputs(p.formula, p.inputs), []);
  assert.ok(p.inputs.some((i) => i.value.includes("1,234")));
  assert.ok(p.inputs.every((i) => i.value !== "—"));
  assert.ok(p.inputs.some((i) => i.value === "2 reads of the list, 25 Dec 2025, 09:14 UTC"));
});

test("a supply names the contract it is read from, or the index that adds its transfers", () => {
  const read = cardFigureProv(
    figure({ kind: "contract", name: "ZCHF", address: "0x1" }, { asOf: { block: 9, ts: 1 } }),
  );
  assert.equal(read.contract.address, "0x1");
  assert.deepEqual(read.source, { block: 9 });
  // The server sends no count and no dates: the receipt is short of them, says so, and is on the known list.
  const start = { kind: "anchored", block: 24000000, amount: "1,000.5" };
  const added = cardFigureProv(figure({ kind: "transfers", block: 24000100, start }));
  assert.equal(added.formula, SUPPLY_FORMULA);
  assert.ok(Object.values(known).flat().includes(SUPPLY_FORMULA));
  assert.deepEqual(added.source, { block: 24000100 });
  assert.equal(added.inputs[0].value, "1,000.5 ZCHF");
  assert.match(added.inputs[0].note, /totalSupply\(\) at block 24,000,000/);
  assert.match(added.summary, /without how many mints and burns it adds or their dates/);
  assert.ok(added.inputs.slice(1).every((i) => i.value === "—" && i.note));
});

test("the 30-day change is from the price nearest that day within a week, the earlier of two as near", () => {
  const token = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
  const answer = {
    readAt: {},
    native: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    assets: [
      {
        chain: 1,
        token,
        symbol: "WETH",
        underlying: null,
        wrapped: [],
        lines: [
          {
            oracle: { address: "0x1", name: "Chainlink ETH / USD", kind: "chainlink" },
            protocols: ["Spark"],
            series: [{ key: `spark:${token}`, protocol: "Spark", firstDay: 1, lastDay: null }],
          },
        ],
      },
    ],
  };
  const D = 20000;
  /** The row over prices on the days given, each price its days before the last. */
  const row = (...ago) => {
    const days = [...ago, 0].map((a) => [D - a, 100 + a]);
    const pages = rosterPages(answer.assets, answer.readAt, answer.native);
    return priceRows(pages, new Map([[`1|spark:${token}`, days]]), D).rows[0];
  };
  const from = (...ago) => {
    const r = row(...ago);
    return r.changeFrom ? D - r.changeFrom[0] : null;
  };
  assert.equal(from(31, 30, 29), 30);
  assert.equal(from(39, 28), 28);
  assert.equal(from(32, 28), 32);
  assert.equal(from(37), 37);
  assert.equal(from(23), 23);
  assert.equal(from(40, 22), null);
  assert.equal(row(40, 22).change, null);
  assert.equal(from(), null);
});
