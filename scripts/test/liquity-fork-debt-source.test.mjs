// A Liquity V2 fork's debt figure is the act's TroveOperation move
// (debtFromOperation), or the net change (after − before) where no
// TroveOperation matched the event. Each receipt over that figure says which:
// the per-event receipt by its event, a sum by how many of its events fell
// back. The rows are built in scripts/test/liquity-fork-debt-source.render.mjs,
// run through tsx because the timeline modules import through `@/`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-fork-debt-source.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const FALLBACK = /no TroveOperation matched/i;

test("a matched event's receipt names debtFromOperation", () => {
  const { fromOperation, prov } = OUT.matched;
  assert.equal(fromOperation, true);
  assert.match(prov.via, /_debtChangeFromOperation/);
  assert.equal(prov.inputs[0].note, "_debtChangeFromOperation");
  assert.equal(prov.inputs[0].value, "-100");
  assert.doesNotMatch(prov.summary, FALLBACK);
});

test("an unmatched event's receipt names after − before and says no TroveOperation matched", () => {
  const { fromOperation, prov } = OUT.unmatched;
  assert.equal(fromOperation, false);
  assert.equal(prov.formula, "debt after − debt before");
  assert.deepEqual(
    prov.inputs.slice(0, 2).map((i) => [i.label, i.value]),
    [
      ["debt after", "2,850"],
      ["debt before", "2,900"],
    ],
  );
  assert.match(
    prov.summary,
    /No TroveOperation matched this event, so this net change stands in for the debt the act moved\./,
  );
  assert.equal(prov.summary.match(/TroveOperation/g).length, 1, "one clause");
});

test("a redemption run with one fallback among its events says so, with the count", () => {
  const { mixed } = OUT.run;
  assert.equal(mixed.totalDebt, 150);
  assert.equal(mixed.debtNetCount, 1);
  assert.match(
    mixed.note,
    /\(debtFromOperation\)\. In 1 of them no TroveOperation matched, so it counts the net change \(after − before\)\.$/,
  );
});

test("a redemption run with no fallback names debtFromOperation only", () => {
  const { matched } = OUT.run;
  assert.equal(matched.debtNetCount, 0);
  assert.equal(
    matched.note,
    "Each redemption counts the debt its TroveOperation log says it cleared (debtFromOperation).",
  );
});

test("a lifetime debt flow with one fallback states the count, and its formula and via match the legs", () => {
  const { redeemed } = OUT.lifetime;
  assert.ok(redeemed, "the redeemed-debt line renders");
  assert.match(
    redeemed.summary,
    /In 1 of these events no TroveOperation matched, so it counts the net change \(after − before\)\./,
  );
  assert.equal(
    redeemed.formula,
    "Σ (debtFromOperation, or after − before where no TroveOperation matched) over this flow's events",
  );
  assert.match(redeemed.via, /_debtChangeFromOperation, else TroveUpdated deltas/);
});

test("a lifetime debt flow with no fallback names debtFromOperation only", () => {
  const { repaid } = OUT.lifetime;
  assert.ok(repaid, "the repaid line renders");
  assert.doesNotMatch(repaid.summary, FALLBACK);
  assert.equal(repaid.formula, "Σ debtFromOperation over this flow's events");
  assert.doesNotMatch(repaid.via, /else/);
});
