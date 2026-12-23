// A Liquity-family Trove's life (lib/liquity/family-life.ts): interest by
// difference only where every debt move has its operation row, and Liquity
// V1's fees only where every draw carries its fee.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { familyLife, forkLifeEvent, v1LifeEvent } = await import("../../lib/liquity/family-life.ts");

const fork = (i, eventType, d, op) => ({
  timestamp: 1_769_000_000 + i,
  context: {
    data: {
      eventType,
      collBefore: "0",
      collAfter: "1",
      debtBefore: String(d[0]),
      debtAfter: String(d[1]),
      interestRate: "0.04",
      ...(op ? { operation: { debtFromOperation: String(op), debtUpfrontFee: "0", debtFromRedist: "0" } } : {}),
    },
  },
});

test("interest by difference: repaid less borrowed, the debt owed counted", () => {
  const life = familyLife(
    [fork(0, "openTrove", [0, 1000], 1000), fork(1, "adjustTrove", [1010, 510], -500)].map(forkLifeEvent),
    530,
  );
  assert.equal(life.charged, 30);
  assert.equal(life.lastRate.rate, 4);
});

test("a debt move with no operation row leaves the interest unsaid", () => {
  const life = familyLife(
    [fork(0, "openTrove", [0, 1000], 1000), fork(1, "adjustTrove", [1010, 510])].map(forkLifeEvent),
    510,
  );
  assert.equal(life.charged, null);
});

test("no opening, no life", () => {
  assert.equal(familyLife([fork(1, "adjustTrove", [10, 5], -5)].map(forkLifeEvent), 5), null);
});

const v1 = (i, eventType, d, fee) => ({
  timestamp: 1_600_000_000 + i,
  context: {
    data: {
      eventType,
      collBefore: "0",
      collAfter: "1",
      debtBefore: String(d[0]),
      debtAfter: String(d[1]),
      ...(fee != null ? { borrowingFee: String(fee) } : {}),
    },
  },
});

test("Liquity V1's fees, unsaid where a draw carries none", () => {
  assert.equal(familyLife([v1(0, "openTrove", [0, 2000], 10)].map(v1LifeEvent), 2000).fees, 10);
  assert.equal(
    familyLife([v1(0, "openTrove", [0, 2000], 10), v1(1, "adjustTrove", [2000, 3000])].map(v1LifeEvent), 3000).fees,
    null,
  );
});
