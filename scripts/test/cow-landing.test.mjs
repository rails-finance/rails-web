// lib/cow/landing.ts: the CoW wallet page's `?at=` landing. The trades route's
// `before` is exclusive, so the cursor starts just past the target; a value the
// cursor cannot carry as digits lands nowhere. Order UID and block from the
// withdraw and swap in tx 0x3782…20b3 (block 25,824,606, trade 25824606-306-3).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { parseCowLanding, isCowLandingTrade, aaveSwapCowTradeHref } = await import("../../lib/cow/landing.ts");

const WALLET = "0xe7fe4bfaee36c2acf138b585f347771871bd9c0a";
const UID =
  "0xe09b28bcd30d2fa04b436705d1cdd4073073322c14e21ab3a098c1a14f94a8d5e7fe4bfaee36c2acf138b585f347771871bd9c0a6a8c26d3";
const TRADE = { id: "25824606-306-3", blockNumber: 25824606, orderUid: UID };

test("a trade id starts the read one log past it", () => {
  const l = parseCowLanding("25824606-306-3");
  assert.deepEqual(l, { cursor: "25824606-306-4", match: { id: "25824606-306-3" } });
  assert.ok(isCowLandingTrade(l, TRADE));
});

test("a block and order UID start the read at the next block", () => {
  const l = parseCowLanding(`25824606-${UID.toUpperCase()}`);
  assert.equal(l?.cursor, "25824607-0-0");
  assert.ok(isCowLandingTrade(l, TRADE));
  assert.ok(!isCowLandingTrade(l, { ...TRADE, blockNumber: 25824605 }));
});

test("a value the cursor cannot carry lands nowhere", () => {
  assert.equal(parseCowLanding("99999999999999999999999-0-0"), null);
  assert.equal(parseCowLanding(`99999999999999999999999-${UID}`), null);
  assert.equal(parseCowLanding("25824606-306"), null);
  assert.equal(parseCowLanding(""), null);
  assert.equal(parseCowLanding(null), null);
});

test("a permit order the wallet owns, on Ethereum, links to its trade", () => {
  const swap = { kind: "withdraw_and_swap", route: "cow_permit", orderUid: UID, tradeOwner: WALLET };
  const href = `/ethereum/cow/${WALLET}?at=25824606-${UID}`;
  assert.equal(aaveSwapCowTradeHref(swap, WALLET, 25824606, 1), href);
  assert.equal(aaveSwapCowTradeHref({ ...swap, kind: "collateral_swap" }, WALLET, 25824606, 1), href);
  assert.equal(
    aaveSwapCowTradeHref({ ...swap, tradeOwner: WALLET.toUpperCase().replace("0X", "0x") }, WALLET, 25824606, 1),
    href,
  );
  assert.equal(aaveSwapCowTradeHref({ ...swap, tradeOwner: "0x01" }, WALLET, 25824606, 1), undefined);
  assert.equal(aaveSwapCowTradeHref({ ...swap, tradeOwner: undefined }, WALLET, 25824606, 1), undefined);
});

test("an adapter order links on all three kinds, whoever owns the trade", () => {
  const P = "0xf66c4ef4f858589b1a08fe0fdc860ce0b0026651";
  for (const kind of ["collateral_swap", "debt_swap", "repay_with_collateral"]) {
    const swap = { kind, route: "cow_adapter", orderUid: UID, tradeOwner: P };
    assert.equal(aaveSwapCowTradeHref(swap, WALLET, 25824606, 1), `/ethereum/cow/${WALLET}?at=25824606-${UID}`);
  }
});

test("ParaSwap, a missing order, a missing block and another chain do not link", () => {
  const swap = { kind: "collateral_swap", route: "cow_adapter", orderUid: UID, tradeOwner: WALLET };
  assert.equal(aaveSwapCowTradeHref({ ...swap, route: "paraswap" }, WALLET, 25824606, 1), undefined);
  assert.equal(aaveSwapCowTradeHref({ ...swap, orderUid: undefined }, WALLET, 25824606, 1), undefined);
  assert.equal(aaveSwapCowTradeHref(swap, WALLET, undefined, 1), undefined);
  assert.equal(aaveSwapCowTradeHref(swap, WALLET, 25824606, 8453), undefined);
  assert.equal(aaveSwapCowTradeHref(null, WALLET, 25824606, 1), undefined);
});

test("an `at` naming a trade the list does not hold matches nothing and throws nothing", () => {
  // A well-formed id for a trade the wallet's list lacks, and an order UID in a block with none of its trades.
  const missing = parseCowLanding("25824606-999-9");
  const missingOrder = parseCowLanding(`25824606-0x${"ab".repeat(56)}`);
  assert.ok(missing && missingOrder, "both parse: the read starts past them");
  const held = [TRADE, { id: "25824600-1-0", blockNumber: 25824600, orderUid: UID }];
  assert.ok(!held.some((t) => isCowLandingTrade(missing, t)));
  assert.ok(!held.some((t) => isCowLandingTrade(missingOrder, t)));
  assert.ok(!isCowLandingTrade(missing, { id: "", blockNumber: 0, orderUid: "" }));
  // An `at` that is not a landing at all is no landing: the page reads from the newest trade.
  assert.equal(parseCowLanding("not-a-trade"), null);
});
