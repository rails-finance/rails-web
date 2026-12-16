// A Liquity V1 open's or draw's received and fee come from the receipt read only where the read's LUSD minted, fee
// and (on an open) reserve add up to the row's debt added to the digit: every figure is whole wei carried as its
// decimal string. Where one transaction holds a second draw under 0.01 LUSD, the read's sums miss by that draw, and
// the row's figures stand. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { drawOf } = await import("../../lib/liquity-v1/event-figures.ts");

const draw = { eventType: "adjustTrove", debtDelta: "1015.075", lusdReceived: "1010", borrowingFee: "5.075" };

test("a draw whose read adds up to its debt added to the digit takes the read's figures", () => {
  const got = drawOf(draw, { lusdMintedToOwner: "1010", borrowingFee: "5.075" });
  assert.deepEqual(got, { received: "1010", fee: "5.075", from: "read" });
});

test("a second draw of 0.005 LUSD in the transaction: the read's sums miss by it, and the row's figures stand", () => {
  // The read sums both draws' mints and fees: 1010 + 0.004975 received, 5.075 + 0.000025 fee.
  const got = drawOf(draw, { lusdMintedToOwner: "1010.004975", borrowingFee: "5.075025" });
  assert.deepEqual(got, { received: "1010", fee: "5.075", from: "row" });
});

test("an open's read adds the 200 LUSD reserve to the received and the fee", () => {
  const open = { ...draw, eventType: "openTrove", debtDelta: "1215.075" };
  assert.equal(drawOf(open, { lusdMintedToOwner: "1010", borrowingFee: "5.075" }).from, "read");
  assert.equal(drawOf(open, { lusdMintedToOwner: "1010.004975", borrowingFee: "5.075025" }).from, "row");
});
