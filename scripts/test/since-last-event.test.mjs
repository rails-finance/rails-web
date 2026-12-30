// A line that adds, today, an amount no event records states it on its receipt
// (ui-jobs 1320): what its events add up to and what came since add up to the
// line's figure, and an earlier day has no such row. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { lineReceipts, modelsSinceLast } from "../lib/built-receipts.mjs";

const { SINCE_LAST } = await import("../../lib/shared/sum-receipt.ts");
const { formatUsdValue } = await import("../../lib/utils/format.ts");
const models = await modelsSinceLast();
const number = (v) => Number(v.replace(/[^\d.]/g, ""));
const rowOf = (prov, label) => prov.inputs?.find((r) => r.label === label);

test("every family that adds such an amount is here", () => {
  assert.deepEqual(
    [...new Set(models.map((m) => m.name))],
    [
      "Liquity V2 deposit",
      "fork deposit",
      "Liquity V1 deposit",
      "Polaris deposit",
      "Polaris loan",
      "Polaris CDP",
      "LlamaLend",
      "PWN",
      "Trove",
    ],
  );
});

for (const { name, model } of models)
  test(`${name}: the rows add up to the line today, and an earlier day has no row since`, () => {
    const pending = new Set(model.live.pending.map((p) => p.bucket));
    const today = lineReceipts(model).filter((l) => pending.has(l.seg.key));
    assert.equal(new Set(today.map((l) => l.seg.key)).size, pending.size);
    for (const { seg, unit, prov, tokens } of today) {
      assert.ok(tokens.length > 0);
      // Each of these lines is of one token, whose receipt has the same rows.
      for (const t of tokens) assert.deepEqual(t.prov.inputs, prov.inputs, `${seg.label} in ${t.symbol}`);
      const since = rowOf(prov, SINCE_LAST);
      const events = rowOf(prov, "recorded at events");
      const sum = number(since.value) + (events ? number(events.value) : 0);
      const figure = unit ? seg.value / 10 ** (unit.scale ?? 0) : number(formatUsdValue(seg.value));
      assert.ok(Math.abs(sum - figure) < (unit ? 2e-6 : 0.011), `${seg.label}: ${sum} is not ${figure}`);
      assert.match(since.note, /^(read at block [\d,]+(, at the price now)?|worked out from the loan's terms)$/);
      assert.match(prov.summary, /added up, with what came since the last one\./);
      // The count is of the events alone.
      assert.equal(events == null, rowOf(prov, "events added").value === "0", seg.label);
    }
    for (const { prov } of lineReceipts(model, model.liveStop - 1)) {
      assert.equal(rowOf(prov, SINCE_LAST), undefined);
      assert.doesNotMatch(prov.summary, /since the last one/);
    }
  });

test("the saved V2 deposit's yield, by hand: 381.50 from three events and 118.65 since", () => {
  const { model } = models[0];
  const { prov } = lineReceipts(model).find((l) => l.seg.label === "BOLD yield paid in");
  assert.deepEqual(
    prov.inputs.map((r) => [r.label, r.value]),
    [
      ["events added", "3"],
      ["first", "31 Aug 2026"],
      ["last", "16 Nov 2026"],
      ["recorded at events", "381.5 BOLD"],
      [SINCE_LAST, "118.65 BOLD"],
    ],
  );
});

test("where the page did not read what came since, the row says why", async () => {
  const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
  const { spDepositFlows } = await import("../../lib/liquity-v2/sp-flow-timelines.ts");
  const { readFileSync } = await import("node:fs");
  const f = JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-sp-page/open.json", import.meta.url), "utf8"));
  const o = { open: true, now: null, nowSec: f.capturedAt, liquidations: null };
  const model = buildFlowModel(spDepositFlows(f.collateralType, [...f.timeline.rows].reverse(), o).timeline);
  const { prov } = lineReceipts(model).find((l) => l.seg.label === "BOLD yield paid in");
  const since = rowOf(prov, SINCE_LAST);
  assert.equal(since.value, "—");
  assert.match(since.note, /not read\.$/);
});
