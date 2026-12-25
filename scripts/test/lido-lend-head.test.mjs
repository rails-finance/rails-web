// Lido Lend's head read (lib/lido-lend/head.ts) over the fixtures' raw answer,
// the position's Markdown (lib/lido-lend/position-to-markdown.ts) and its
// share card's model (lib/lido-lend/share-card.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { WETH_WSTETH_MARKET: M } = await import("../../lib/lido-lend/deployment.ts");
const { accrueTotals, lidoLendHead, ltvAt, oraclePriceOf, toAssetsDown, toAssetsUp, wTaylorCompounded } = await import(
  "../../lib/lido-lend/head.ts"
);
const {
  FIXTURE_ACCOUNTS: A,
  fixtureAtBlock,
  fixtureHeadRaw,
  fixturePositions,
  fixtureTimeline,
} = await import("../../lib/lido-lend/fixtures.ts");
const { buildLidoLendTimeline, lidoLendSummary } = await import("../../lib/lido-lend/rows.ts");
const { lidoLendPositionToMarkdown } = await import("../../lib/lido-lend/position-to-markdown.ts");
const { lidoLendShareCardModel } = await import("../../lib/lido-lend/share-card.ts");

const WAD = BigInt(10) ** BigInt(18);

test("share maths rounds a debt up and a claim down, with Blue's virtual offsets", () => {
  assert.equal(toAssetsUp(BigInt(1), BigInt(0), BigInt(0)), BigInt(1));
  assert.equal(toAssetsDown(BigInt(1), BigInt(0), BigInt(0)), BigInt(0));
  const shares = BigInt(10) ** BigInt(24);
  assert.equal(toAssetsDown(shares, WAD, shares), WAD);
});

test("the Taylor accrual matches e^x to three terms and moves nothing at dt 0", () => {
  assert.equal(wTaylorCompounded(BigInt(951293759), BigInt(0)), BigInt(0));
  const year = wTaylorCompounded(BigInt(951293759), BigInt(31_536_000));
  const x = (951293759 / 1e18) * 31_536_000;
  assert.ok(Math.abs(Number(year) / 1e18 - (x + x ** 2 / 2 + x ** 3 / 6)) < 1e-9);
  const market = [String(WAD * BigInt(100)), "0", String(WAD * BigInt(50)), "0", "1000", String(WAD / BigInt(10))];
  const t = accrueTotals(market, BigInt(951293759), 1000 + 86_400);
  assert.equal(t.sinceUpdate, 86_400);
  assert.ok(t.borrowAssets > WAD * BigInt(50));
  assert.equal(t.supplyAssets - WAD * BigInt(100), t.borrowAssets - WAD * BigInt(50));
});

test("a market read states the rates and the oracle's price", () => {
  const h = lidoLendHead(fixtureHeadRaw(null), M, undefined, true);
  assert.equal(h.position, null);
  assert.equal(h.fixture, true);
  assert.ok(Math.abs(h.market.oraclePrice - 1.2234) < 1e-9);
  assert.ok(Math.abs(h.market.borrowApy - Math.expm1(h.market.borrowApr)) < 1e-12);
  assert.ok(Math.abs(h.market.supplyApr - h.market.borrowApr * h.market.utilization * (1 - h.market.fee)) < 1e-12);
  assert.ok(h.market.utilization > 0 && h.market.utilization < 1);
});

test("a borrower's head read: LTV over all collateral, capacity from active only", () => {
  const h = lidoLendHead(fixtureHeadRaw(A.borrower), M, A.borrower, true);
  const p = h.position;
  assert.ok(p);
  assert.equal(h.user, A.borrower.toLowerCase());
  assert.ok(p.debt.n > 0);
  assert.equal(p.split.activating.n, 12);
  assert.equal(p.split.active.n + p.split.activating.n + p.split.dust.n, p.collateral.n);
  assert.ok(p.split.unlockTime > h.market.timestamp);
  const price = h.market.oraclePrice;
  assert.ok(Math.abs(p.ltv - p.debt.n / (p.collateral.n * price)) < 1e-9);
  assert.ok(Math.abs(p.liquidationPrice - p.debt.n / (p.collateral.n * M.lltv)) < 1e-9);
  assert.ok(Math.abs(p.capacity.n - p.split.active.n * price * M.lltv) < 1e-6);
  assert.ok(Math.abs(p.roomToBorrow.n - Math.max(0, p.capacity.n - p.debt.n)) < 1e-6);
  assert.equal(p.debtAgrees, true);
  assert.equal(p.isNextToSettle, true);
  assert.equal(p.settlementLtv, 0.9);
  assert.equal(p.banned, false);
});

test("with no oracle price, what rests on it is unknown, and the debt and liquidation price stand", () => {
  const raw = fixtureHeadRaw(A.borrower);
  raw.price = "0";
  const p = lidoLendHead(raw, M, A.borrower, true).position;
  assert.deepEqual([p.ltv, p.healthy, p.capacity, p.roomToBorrow], [null, null, null, null]);
  assert.deepEqual([p.ifMatured.capacity, p.ifMatured.roomToBorrow], [null, null]);
  assert.ok(p.debt.n > 0 && p.liquidationPrice > 0 && p.ifMatured.active.n > 0);
});

test("active collateral under minActivationAmount backs nothing", () => {
  const raw = fixtureHeadRaw(A.borrower);
  raw.borrower.active = String(WAD * BigInt(5));
  const p = lidoLendHead(raw, M, A.borrower).position;
  assert.equal(p.belowActivation, true);
  assert.equal(p.capacity.n, 0);
  assert.equal(p.roomToBorrow.n, 0);
});

test("the banned account carries its strikes and the ban", () => {
  const p = lidoLendHead(fixtureHeadRaw(A.banned), M, A.banned, true).position;
  assert.equal(p.banned, true);
  assert.equal(p.strikes, 2);
});

test("an event's price is read the block before, and LTV at it divides by collateral value", () => {
  const r = fixtureAtBlock(M, 100);
  assert.equal(r.priceBlock, 99);
  assert.equal(r.price, oraclePriceOf(r.priceRaw, M));
  assert.equal(ltvAt(1, 2, 0.5), 1);
  assert.equal(ltvAt(0, 2, 1), null);
  assert.equal(ltvAt(1, null, 1), null);
});

function borrowerPage() {
  const rows = fixturePositions({ user: A.borrower, market: M.id }).rows;
  const position = lidoLendSummary(rows);
  const events = buildLidoLendTimeline(fixtureTimeline(A.borrower), M).events;
  return { position, events };
}

test("the Markdown states the head figures, marked with their block, and the timeline", () => {
  const { position, events } = borrowerPage();
  const live = lidoLendHead(fixtureHeadRaw(A.borrower), M, A.borrower, true);
  const md = lidoLendPositionToMarkdown({ market: M, position, live, events, generatedAt: new Date(0) });
  assert.match(md, /^# Lido Lend position — WETH \/ wstETH on Ethereum/);
  assert.match(md, new RegExp(`LTV \\(at block ${live.market.blockNumber}\\)`));
  assert.match(md, /Collateral split .*activating 12, dust 0 wstETH/);
  assert.match(md, /Borrow capacity .*from active collateral only/);
  assert.match(md, /next in the settlement queue/);
  assert.match(md, /\| # \| Date \| Action \|/);
  assert.doesNotMatch(md, /\$/);
  const bare = lidoLendPositionToMarkdown({ market: M, position, live: null, events, generatedAt: new Date(0) });
  assert.doesNotMatch(bare, /at block/);
});

test("the share card states token amounts and no dollar", () => {
  const { position } = borrowerPage();
  const card = lidoLendShareCardModel(position, M);
  assert.equal(card.session, "lido-lend");
  assert.equal(card.market, "WETH / wstETH");
  assert.ok(card.stats.length > 0 && card.stats.length <= 3);
  assert.ok(card.stats.some((s) => s.value.endsWith("wstETH")));
  assert.ok(card.stats.every((s) => !s.value.includes("$")));
  assert.equal(lidoLendShareCardModel(null, M), null);
});
