// The words an Aave V3 or SparkLend figure's receipt opens with (rails-ops
// ui-jobs 1242, lib/aave-family/receipt-notes.ts): each is full sentences with
// no value in them, names neither protocol, and is on some figure; a note picked
// by a case is picked by the condition its figure uses. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as N from "../../lib/aave-family/receipt-notes.ts";
import { registerAppResolver } from "../lib/app-resolver.mjs";
import { PRICE_NOTES, VAULT_SUPPLY_NOTES, eventNotes } from "../../lib/shared/event-notes.ts";

registerAppResolver();

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const FILES = [
  ...["event", "position", "market-note"].map((f) => `lib/aave-v3/${f}-provenance.ts`),
  "lib/aave-v3/card-deployment.tsx",
  "lib/aave-v3/usd-receipt.ts",
  "lib/aave-family/receipt-notes.ts",
  "lib/aave-family/last-life.ts",
  "lib/aave-family/unlisted-debt.ts",
  ...["event", "position"].map((f) => `lib/spark/${f}-provenance.ts`),
  ...["market", "reserve-reads"].map((f) => `lib/shared/aave-${f}-provenance.ts`),
  "lib/aave-family/deficit-sources.ts",
  "lib/shared/sheet-usd-rows.ts",
  "components/shared/price-basis.tsx",
  "components/shared/product/supplied-by-vaults.tsx",
  ...["family-cells", "family-sheet", "family-emode-switch-card", "v3-position-state"].map(
    (f) => `components/protocol/aave-v3/aave-${f}.tsx`,
  ),
  ...["aave-v3", "spark"].flatMap((p) => [
    `components/protocol/${p}/positions-table.tsx`,
    `components/wallet/tables/${p}.ts`,
  ]),
];
// PRICE_NOTES is every family's, and two of its sentences are on Liquity's figures alone.
const sources = [...FILES, "lib/liquity/trove-page-words.tsx"].map(read).join("\n");
const shared = Object.keys(eventNotes("aaveFamily"));

const holds = ({ says, working }, at) => {
  assert.match(says, /^[A-Z][^.]*\.( [A-Z][^.]*\.)*$/, `${at}: ${says}`);
  assert.doesNotMatch(`${says} ${working ?? ""}`, /undefined|\s\s|[\d$Σ]|\w\(|\b(Aave|Spark\w*|aToken|spToken)\b/, at);
  // The Liquity family's measures and fee, which no Aave V3 or SparkLend position has.
  assert.doesNotMatch(says, /Trove|collateral(ization)? ratio|total ratio|borrowing fee|one-off fee/i, at);
  assert.ok(says.split(/\. /).length <= 2, `${at} runs past two sentences`);
};

test("every note is one or two sentences with no value or protocol in it, and some figure uses it", () => {
  for (const [set, notes] of Object.entries({ ...N, PRICE_NOTES, VAULT_SUPPLY_NOTES }).filter(([name]) =>
    name.endsWith("_NOTES"),
  ))
    for (const [key, note] of Object.entries(notes)) {
      holds(note, `${set}.${key}`);
      if (set === "AAVE_EVENT_NOTES" && shared.includes(key)) continue;
      assert.match(sources, new RegExp(`\\b[A-Z_]+\\.${key}\\b`), `${set}.${key} is on no figure`);
    }
});

test("a balance's words follow its side, its moment and whether interest is in it", () => {
  const said = new Set();
  for (const side of ["supply", "debt"])
    for (const when of ["before", "after"]) {
      for (const step of ["event", "transaction"]) {
        const n = N.balanceNote(side, when, step);
        holds(n, `${side} ${when} ${step}`);
        assert.match(
          n.says,
          new RegExp(`${when === "before" ? `just before this ${step}` : `once this ${step} was done`}`),
        );
        said.add(n.says);
      }
      const p = N.principalNote(side, when);
      holds(p, `${side} ${when} principal`);
      assert.match(p.says, /Interest is not in it\./);
      said.add(p.says);
    }
  assert.equal(said.size, 12);
});

test("the account's figures say what they leave out, and the LTV lists both sides", async () => {
  const P = await import("../../lib/aave-v3/event-provenance.ts");
  const { AAVE_ACCOUNT_NOTES: A } = await import("../../lib/aave-family/receipt-notes.ts");
  const at = { blockNumber: 9 };
  const total = (what, poolRevision) => P.accountTotalProv(what, "after", at, { base: "1", poolRevision }).words;
  assert.equal(total("collateral", 9), A.collateralTotalCounted);
  assert.equal(total("collateral", 10), A.collateralTotal);
  assert.equal(total("collateral", null), A.collateralTotal);
  assert.equal(total("debt", 9), A.debtTotal);
  // Each protocol's spelling of the mode.
  const max = (pool) => P.accountRatioProv("ltv", "after", { ...at, pool }, { bps: 1, emode: true }).words.says;
  assert.match(max(undefined), /E-Mode category takes/);
  assert.match(max({ name: "SparkLend" }), /E-mode category takes/);
  const S = await import("../../lib/spark/position-provenance.ts");
  assert.match(S.accountDataProv("Max LTV", "ltv").words.says, /E-mode category takes/);
  assert.equal(S.accountDataProv("Debt", "totalDebtBase").words, N.ACCOUNT_WORDS.totalDebtBase);
  const ltv = P.currentLtvProv("after", at, { debtUsd: 500, collateralUsd: 2000 });
  const value = (label) => ltv.inputs.find((i) => i.label === label).value;
  assert.deepEqual([value("debt"), value("collateral")], ["$500.00", "$2,000.00"]);
});
