// The liquidation line's receipt (lib/shared/price-series.ts levelReceiptText):
// a line the balances do not move says nothing of debt or collateral, only the
// Liquity families name a Trove, and a family with no words of its own reads
// "the position's event". Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
register(
  `data:text/javascript,${encodeURIComponent(`
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  const base = specifier.startsWith("@/") ? ${JSON.stringify(root)} + specifier.slice(2)
    : specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL ? new URL(specifier, context.parentURL).href : null;
  for (const ext of base ? [".ts", ".tsx"] : [])
    if (existsSync(fileURLToPath(base + ext))) return { url: base + ext, shortCircuit: true };
  return next(specifier, context);
}`)}`,
);
const { levelReceiptText } = await import("../../lib/shared/price-series.ts");
const { healthView } = await import("../../lib/shared/flows-health.ts");
const { MAKER_HEALTH_SOURCE } = await import("../../lib/makerdao/flows-health.ts");
const { liquityFlowTimeline } = await import("../../lib/shared/liquity-flows.ts");

const DAY = 20_000;
const timeline = {
  days: [
    {
      day: DAY,
      balances: [
        { side: "collateral", asset: "eth", amount: 10 },
        { side: "debt", asset: "dai", amount: 5_000 },
      ],
    },
  ],
  today: DAY + 1,
  dailyPrices: { eth: [[DAY, 1_500, 1]], dai: [[DAY, 1, 1]] },
};
const reads = [{ day: DAY, block: 9_045_673, lt: { eth: 1 / 1.5 }, line: 1.5 }];
/** The view's line at its first day and at its last, today's. */
const line = (source, o = {}) => {
  const { level } = healthView(timeline, reads, { liveHf: 2, liveLine: 1.45, source, ...o }).health;
  const text = (p) => levelReceiptText(level, p[2], "3 Dec '19");
  return { past: text(level.points[0]), now: text(level.points.at(-1)) };
};

test("Maker's minimum ratio names the block it was held at", () => {
  const { past, now } = line(MAKER_HEALTH_SOURCE);
  assert.match(past, / Here at the ratio the Spotter held as of block 9,045,673\.$/);
  assert.match(now, / Here at the ratio the Spotter holds now\.$/);
  for (const t of [past, now]) assert.doesNotMatch(t, /Trove|debt|TroveManager/);
});

test("a health factor's line says only what it is", () => {
  const { past, now } = line({ oracle: "the AaveOracle", pool: "the Pool", chain: 1 });
  const words = "Liquidation line. Below a health factor of 1 the Pool lets a liquidator repay the debt.";
  assert.deepEqual([past, now], [words, words]);
});

test("a level with no words of its own is a position's", () => {
  const level = { summary: "Level." };
  assert.equal(
    levelReceiptText(level, 1_234, "today"),
    "Level. Here at the debt and collateral the position's event at block 1,234 recorded.",
  );
  assert.equal(
    levelReceiptText(level, null, "today"),
    "Level. Here at the position's debt and collateral now, the card's figure.",
  );
});

test("a Trove's level keeps the Trove's words and its day, on Liquity V2 and a fork", () => {
  const ts = DAY * 86_400;
  const events = [
    {
      id: "a",
      ts,
      block: 22_000_000,
      kind: "owner",
      collAfter: 10,
      debtAfter: 5_000,
      collOp: 10,
      debtOp: 5_000,
      upfrontFee: 0,
      collFromRedist: 0,
      debtFromRedist: 0,
      surplus: 0,
      price: 1_500,
      rate: 0.05,
      fee: 0,
    },
  ];
  const fork = { name: "Ebisu", mcr: 1.15, stepsRead: true };
  for (const priceView of [{ collateralType: "WETH" }, { collateralType: "WETH", fork }]) {
    const t = liquityFlowTimeline(events, {
      collSymbol: "WETH",
      debtSymbol: "BOLD",
      surplusClaimed: false,
      now: ts + 86_400,
      live: { coll: 10, debt: 5_001 },
      priceView,
    });
    const level = Object.values(t.priceMarks ?? {})[0]?.level;
    assert.match(
      levelReceiptText(level, 22_000_000, "3 Dec '19"),
      /Here at the debt and collateral the Trove's event at block 22,000,000 recorded, the debt grown by its interest to the end of 3 Dec '19\.$/,
    );
  }
});
