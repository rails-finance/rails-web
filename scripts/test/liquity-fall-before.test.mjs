// How far a Liquity V2 Trove's collateral could fall just before an event: on
// the debt it owed then, with the interest, management fee and redistribution
// no event had recorded, not on the previous event's debt (ui-jobs 1385).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { liquityEventProse } = await import("../../lib/liquity/event-prose.ts");
const { liquityEventSafety } = await import("../../lib/liquity/event-safety.ts");
const { batchRateDebtMove } = await import("../../lib/liquity/batch-rate-move.ts");

const FIXTURES = new URL("../fixtures/liquity-v2-trove-page/", import.meta.url);
const saved = readFileSync(new URL("redemptions.json", FIXTURES), "utf8");
const events = () => JSON.parse(saved).timeline.events;
const REPAID = "0xcd1f3236201c93db3538a67817bab50e41a2f3b5b08285b7be180a15e15d7c45_3";
const BATCHED = "0xeb864db32cb2ed37cb33de5cf2b89f7f48bf33586b4ea82485edc11cc662c65a_341";

/** What the event's page and its copy say, with the event's figures changed by
 *  `change`; the events are newest first. */
function said(id, change = () => {}, all = events()) {
  const at = all.findIndex((e) => e.id === id);
  const [event, previousEvent] = [all[at], all[at + 1]];
  const ctx = event.context.data;
  change(ctx, previousEvent.context.data);
  const prose = liquityEventProse({ ctx, event, previousEvent, currentEvent: event });
  return {
    fall: prose.L4.map((s) => s.text).find((t) => t.includes("to reach liquidation")) ?? null,
    ltv: prose.L2.lines.find((l) => l.startsWith("LTV")),
    sheetBefore: prose.L2.debt.before + prose.L2.accrual.total,
    safety: liquityEventSafety(ctx, previousEvent),
    served: ctx.stateAfter.collateralRatio,
  };
}
const wei = (n) => String(BigInt(Math.round(n * 1e6)) * 10n ** 12n);
const put = (at, key, n) => {
  at[key] = n;
  at.raw[key] = wei(n);
};
/** 100 WETH at $2,000, 100,000 BOLD at the previous event, and this act. */
const made =
  ({ debtAfter, debt = 0, fee = 0, redistDebt = 0, redistColl = 0, collAfter = 100 }) =>
  (ctx, previous) => {
    ctx.collateralPrice = 2000;
    for (const state of [previous.stateAfter, ctx.stateBefore]) {
      put(state, "debt", 100_000);
      put(state, "coll", 100);
    }
    put(ctx.stateAfter, "debt", debtAfter);
    put(ctx.stateAfter, "coll", collAfter);
    ctx.stateAfter.collateralRatio = ((collAfter * 2000) / debtAfter) * 100;
    put(ctx.troveOperation, "debtChangeFromOperation", debt);
    put(ctx.troveOperation, "debtIncreaseFromUpfrontFee", fee);
    put(ctx.troveOperation, "debtIncreaseFromRedist", redistDebt);
    put(ctx.troveOperation, "collIncreaseFromRedist", redistColl);
  };
const near = (got, want) => assert.ok(Math.abs(got - want) < 0.005, `${got} is not ${want}`);

test("a repayment counts the interest since the previous event, as the sheet's Before row does", () => {
  const got = said(REPAID);
  assert.equal(got.fall, "WETH would now need to fall 68% to reach liquidation, against 36% before.");
  assert.equal(got.ltv, "LTV: 57.61% → 28.22% (the first counts the interest since the last event)");
  near(got.safety.debtBefore, 587_963.5);
  near(got.sheetBefore, got.safety.debtBefore);
});

test("the upfront fee is the event's, so it is not in the debt before", () => {
  // 2,000 of interest, then 10,000 borrowed for a fee of 500: 43.9% before.
  const got = said(REPAID, made({ debtAfter: 112_500, debt: 10_000, fee: 500 }));
  near(got.safety.debtBefore, 102_000);
  assert.equal(got.fall, "WETH would now need to fall 38% to reach liquidation, against 43% before.");
  assert.equal(got.ltv, "LTV: 51.00% → 56.25% (the first counts the interest since the last event)");
});

test("debt and collateral passed from liquidated Troves were the Trove's before the event", () => {
  const got = said(
    REPAID,
    made({ debtAfter: 100_000, debt: -10_000, redistDebt: 10_000, redistColl: 2, collAfter: 102 }),
  );
  near(got.safety.debtBefore, 110_000);
  near(got.safety.collBefore, 102);
  assert.equal(got.fall, "WETH would now need to fall 46% to reach liquidation, against 40% before.");
  assert.equal(
    got.ltv,
    "LTV: 53.92% → 49.02% (the first counts the debt and collateral passed from liquidated Troves)",
  );
});

test("the copied LTV names the interest and what liquidations passed on, where the event has both", () => {
  // 3,000 of interest and 10,000 taken in with 2 WETH, then 10,000 repaid.
  const got = said(
    REPAID,
    made({ debtAfter: 103_000, debt: -10_000, redistDebt: 10_000, redistColl: 2, collAfter: 102 }),
  );
  near(got.safety.debtBefore, 113_000);
  assert.equal(got.fall, "WETH would now need to fall 44% to reach liquidation, against 39% before.");
  assert.equal(
    got.ltv,
    "LTV: 55.39% → 50.49% (the first counts the interest since the last event and the debt and collateral passed from liquidated Troves)",
  );
});

test("a delegated Trove owed the management fee before the event", () => {
  const got = said(BATCHED);
  assert.equal(got.fall, "WETH would now need to fall 63% to reach liquidation, against 67% before.");
  assert.match(got.ltv, /\(the first counts the interest and fees since the last event\)$/);
  near(got.sheetBefore, got.safety.debtBefore);
  // 90 BOLD more built up as interest and fee, all of it owed before the event.
  const more = said(BATCHED, (ctx) => {
    ctx.stateAfter.raw.debt = String(BigInt(ctx.stateAfter.raw.debt) + 90n * 10n ** 18n);
  });
  near(more.safety.debtBefore - got.safety.debtBefore, 90);
});

test("a small repayment after much interest reads as the safer position it left", () => {
  // 5,000 of interest, then 2,000 repaid: 42.25% before, 43.35% after. On the
  // previous event's debt the before was 45%, and the act read as a loss of room.
  const got = said(REPAID, made({ debtAfter: 103_000, debt: -2_000 }));
  assert.equal(got.fall, "WETH would now need to fall 43% to reach liquidation, against 42% before.");
});

test("an LTV that prints the same before and after is printed once", () => {
  // The owner changed the rate for no fee. The ratio worked from the log and
  // the index's differ in the last digit of the float alone.
  const page = JSON.parse(readFileSync(new URL("redeemed.json", FIXTURES), "utf8"));
  const id = page.timeline.events.find((e) => /^0xd6c2d162.*6161_4$/.test(e.id)).id;
  const got = said(id, undefined, page.timeline.events);
  assert.notEqual(got.safety.crBefore, got.served);
  assert.ok(Math.abs(got.safety.crBefore - got.served) < 1e-9);
  assert.equal(got.ltv, "LTV: 49.56%");
});

test("a delegate's early rate change counts the upfront fee it charged as the event's", () => {
  const all = events();
  const at = all.findIndex(
    (e, i) =>
      e.context.data.operation === "setBatchManagerAnnualInterestRate" &&
      !e.context.data.troveOperation &&
      batchRateDebtMove(e.context.data, all[i + 1], e)?.upfront === 0,
  );
  const [event, previousEvent] = [all[at], all[at + 1]];
  const ctx = event.context.data;
  const before = () => liquityEventSafety(ctx, previousEvent, event);
  const free = before();
  near(free.debtBefore, Number(ctx.stateAfter.raw.debt) / 1e18);
  // The same change a day after the last event, with 700 BOLD more of debt.
  event.timestamp = previousEvent.timestamp + 86_400;
  ctx.stateAfter.raw.debt = String(BigInt(ctx.stateAfter.raw.debt) + 700n * 10n ** 18n);
  const { upfront } = batchRateDebtMove(ctx, previousEvent, event);
  assert.ok(upfront > 600, String(upfront));
  near(before().debtBefore, Number(ctx.stateAfter.raw.debt) / 1e18 - upfront);
  assert.ok(before().crBefore > before().crAfter);
});

test("a log without the operation's figures gives no before", () => {
  const got = said(REPAID, (ctx) => delete ctx.troveOperation.raw.debtChangeFromOperation);
  assert.equal(got.safety.debtBefore, null);
  assert.equal(got.fall, null);
  assert.equal(got.ltv, "LTV: 28.22%");
});
