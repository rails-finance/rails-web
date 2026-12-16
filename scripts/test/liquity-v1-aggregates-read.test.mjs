// A Liquity V1 life closed by a full redemption whose in-transaction price ($2,499.50) differs from the block-end
// price the row carries ($2,500): once the page holds the CollSurplusPool read, the event page's title, the
// redemption totals and the Lifetime flows' surplus state the ETH taken and the surplus the card states
// (redemptionSplit with the read). Without it each is on the block price and says so. The fixture is
// receipt-families.dom.tsx's TX(75). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { redemptionSplit } = await import("../../lib/liquity-v1/event-figures.ts");
const { liquityV1RedemptionTotals, liquityV1RedemptionOutcomeProvs, ON_BLOCK_PRICE } = await import(
  "../../lib/liquity-v1/economics.ts"
);
const { liquityV1FlowEvents } = await import("../../lib/liquity-v1/flows.ts");
const { liquityV1EventTitle } = await import("../../lib/liquity-v1/explorer.ts");
const { liquityV1OwnerOutcome } = await import("../../lib/liquity-v1/owner-outcome.ts");

const WALLET = "0x017eff261795b59a61590d6a419ff13d466883aa";
const TX = (n) => "0x" + n.toString(16).padStart(64, "0");
const OPEN_TX = TX(74);
const REDEEM_TX = TX(75);
/** The pool's credit at $2,499.50: 3.506172839506172839 less 5678.123456789012345678 × 10^18 ÷ 2499.5, in wei. */
const CREDIT_RAW = "1234469116045875842";
const PRICE = { usd: 2500, source: "pricefeed-lastgoodprice" };

const row = (n, tx, data) => ({
  id: `liquity-v1-${n}`,
  txHash: tx,
  blockNumber: 20_000_000 + n,
  timestamp: 1_700_000_000 + n * 3600,
  wallet: WALLET,
  actionLabel: data.eventType === "redemption" ? "Redemption" : "Open",
  context: { protocol: "liquity-v1", data: { epoch: 1, priceAtBlock: PRICE, ...data } },
});

const OPEN = row(1, OPEN_TX, {
  eventType: "openTrove",
  collBefore: "0",
  collAfter: "3.506172839506172839",
  collDelta: "3.506172839506172839",
  debtBefore: "0",
  debtAfter: "5878.123456789012345678",
  debtDelta: "5878.123456789012345678",
  lusdReceived: "5650",
  borrowingFee: "28.123456789012345678",
});
const REDEEM = row(2, REDEEM_TX, {
  eventType: "redemption",
  collBefore: "3.506172839506172839",
  collAfter: "0",
  collDelta: "-3.506172839506172839",
  debtBefore: "5878.123456789012345678",
  debtAfter: "0",
  debtDelta: "-5878.123456789012345678",
});
const LIFE = [OPEN, REDEEM];

/** The figures the card states: its split with the read, and without it. */
const CARD_READ = redemptionSplit(REDEEM.context.data, CREDIT_RAW);
const CARD_PRICE = redemptionSplit(REDEEM.context.data);

test("the fixture's in-transaction price differs from the block price", () => {
  assert.equal(CARD_READ.ethFrom, "surplus");
  assert.equal(CARD_READ.ethToRedeemerExact, "2.271703723460296997");
  assert.equal(CARD_PRICE.ethFrom, "price");
  assert.equal(CARD_PRICE.ethToRedeemerExact, "2.271249382715604938");
});

test("the redemption totals take the read: the ETH taken is the card's", () => {
  const t = liquityV1RedemptionTotals(LIFE, 1, { tx: REDEEM_TX.toUpperCase(), raw: CREDIT_RAW });
  assert.equal(t.ethTaken, Number(CARD_READ.ethToRedeemerExact));
  assert.equal(t.ethValueAtRedemption, CARD_READ.ethToRedeemer * 2500);
  assert.equal(t.onBlockPrice, false);
  const { thenProv } = liquityV1RedemptionOutcomeProvs(t, 3000);
  assert.ok(!thenProv.summary.includes(ON_BLOCK_PRICE));
});

test("without the read the totals are on the block price and their receipts say so", () => {
  for (const surplus of [null, { tx: TX(99), raw: CREDIT_RAW }]) {
    const t = liquityV1RedemptionTotals(LIFE, 1, surplus);
    assert.equal(t.ethTaken, Number(CARD_PRICE.ethToRedeemerExact));
    assert.equal(t.onBlockPrice, true);
    const { thenProv, nowProv } = liquityV1RedemptionOutcomeProvs(t, 3000);
    assert.ok(thenProv.summary.endsWith(ON_BLOCK_PRICE));
    assert.ok(nowProv.summary.endsWith(ON_BLOCK_PRICE));
  }
  assert.match(
    ON_BLOCK_PRICE,
    /The full redemption's figure is the LUSD redeemed divided by the PriceFeed price at its block\./,
  );
});

const flows = (surplus) => liquityV1FlowEvents({ events: LIFE, reads: new Map(), daily: null, surplus });
const surplusOf = (f) => f.events.find((e) => e.tx === REDEEM_TX).surplus;

test("the Lifetime flows' surplus takes the read: the card's surplus", () => {
  const f = flows({ tx: REDEEM_TX, eth: Number(CREDIT_RAW) / 1e18, raw: CREDIT_RAW });
  assert.equal(surplusOf(f), Number(CARD_READ.ethSurplusExact));
  assert.equal(f.surplusOnBlockPrice, false);
});

test("without the read the flows' surplus is on the block price and the panel is told", () => {
  const f = flows(null);
  assert.equal(surplusOf(f), Number(CARD_PRICE.ethSurplusExact));
  assert.equal(f.surplusOnBlockPrice, true);
});

const reduced = (title) => title.amounts.find((a) => a.label === "Reduced").value;

test("the event page's title takes the read: the ETH taken is the card's", () => {
  assert.equal(reduced(liquityV1EventTitle(REDEEM, CREDIT_RAW)), CARD_READ.ethToRedeemer);
  assert.equal(reduced(liquityV1EventTitle(REDEEM)), CARD_PRICE.ethToRedeemer);
  assert.notEqual(CARD_READ.ethToRedeemer, CARD_PRICE.ethToRedeemer);
});

test("the owner outcome's redemptions are partial: the row's collateral change, with no price path", () => {
  const LIQ_TX = TX(77);
  const partial = row(2, TX(76), {
    eventType: "redemption",
    collBefore: "3.506172839506172839",
    collAfter: "3.1",
    collDelta: "-0.406172839506172839",
    debtBefore: "5878.123456789012345678",
    debtAfter: "4878.123456789012345678",
    debtDelta: "-1000",
  });
  const liq = row(3, LIQ_TX, {
    eventType: "liquidation",
    collBefore: "3.1",
    collAfter: "0",
    collDelta: "-3.1",
    debtBefore: "4878.123456789012345678",
    debtAfter: "0",
    debtDelta: "-4878.123456789012345678",
  });
  assert.equal(redemptionSplit(partial.context.data).ethFrom, "row");
  const reads = new Map([[OPEN_TX, { lusdMintedToOwner: "5650", priceUsd: 2500 }]]);
  const o = liquityV1OwnerOutcome([OPEN, partial, liq], reads);
  assert.equal(o.ethRedeemed, 0.406172839506172839);
});
