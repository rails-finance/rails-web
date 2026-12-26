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
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const { cometHealthSource } = await import("../../lib/compound/flows-health.ts");
const { DOLOMITE_HEALTH_SOURCE } = await import("../../lib/dolomite/flows-health.ts");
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

test("the how-to-read gives the day interest stopped on a shut-down branch, and where an emptied one's level ends", () => {
  const ts = 1_796_000_000;
  const events = [
    {
      id: "a",
      tx: "0x1",
      ts,
      block: 1,
      kind: "adjust",
      price: 2000,
      rate: 5,
      fee: 0,
      collAfter: 10,
      debtAfter: 5000,
      collOp: 10,
      debtOp: 5000,
    },
  ];
  const fork = { name: "Asymmetry", mcr: 1.2, stepsRead: true };
  const help = (priceView, extra) =>
    Object.values(
      liquityFlowTimeline(events, {
        collSymbol: "WETH",
        debtSymbol: "BOLD",
        surplusClaimed: false,
        now: ts + 86_400 * 20,
        live: { coll: 10, debt: 5_010 },
        priceView,
        ...extra,
      }).priceMarks ?? {},
    )[0]?.help ?? "";
  const shutdownAt = 1_797_120_000;
  for (const view of [{ collateralType: "WETH" }, { collateralType: "WETH", fork }]) {
    assert.match(help(view, { shutdownAt }), / Interest stopped on 13 Dec 2026, when the branch shut down\.$/);
    assert.match(
      help(view, { shutdownAt, levelEndsAtShutdown: true }),
      / It ends on 13 Dec 2026, when the branch shut down\.$/,
    );
    assert.doesNotMatch(help(view, {}), /shut down/);
  }
});

test("a chart ratio's receipt lists every number its formula names", () => {
  const sources = {
    comet: cometHealthSource(1),
    dolomite: DOLOMITE_HEALTH_SOURCE,
    maker: MAKER_HEALTH_SOURCE,
  };
  for (const [name, source] of Object.entries(sources)) {
    const { health } = healthView(timeline, reads, { liveHf: 2, liveLine: 1.45, source });
    const rows = health.inputs(DAY);
    assert.ok(rows.length > 0, name);
    assert.deepEqual(untracedInputs(source.ratio.formula, rows), [], name);
  }
});

test("Dolomite's premium rows are the ones its weights were made of", () => {
  // Premiums of 5% on ETH and 2% on DAI, at a line of 1.15.
  const read = { ...reads[0], line: 1.15, lt: { eth: 1 / (1.05 * 1.15) }, dw: { dai: 1.02 } };
  const { health } = healthView(timeline, [read], { liveHf: 2, liveLine: 1.15, source: DOLOMITE_HEALTH_SOURCE });
  const rows = Object.fromEntries(health.inputs(DAY).map((r) => [r.label, r.value]));
  assert.equal(rows["eth premium"], "0.05");
  assert.equal(rows["dai premium"], "0.02");
});
