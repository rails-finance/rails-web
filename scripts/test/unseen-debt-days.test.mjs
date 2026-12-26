// Where the live read finds a debt the events do not show, what is owed on a past
// day has no figure, nor today's unless it counts that debt
// (lib/shared/flows-timeline.ts `withUnseenDebt`). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { buildFlowModel, shownNow, stateAt, windowModel, withUnseenDebt } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { flowOpeningProv, flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { lifetimeFlowsStackContent } = await import("../../lib/shared/learn-more-content.ts");
const { sideSumRows, spokenHeld } = await import("../../lib/shared/flows-sum.ts");

const D = 20_000;
const WHY = "The latest read finds debt in GHO that the account's events do not show.";
const row = (day, coll, debt) => ({
  day,
  events: 1,
  tick: "neutral",
  cum: { in: coll, borrowed: debt },
  balances: [
    { asset: "weth", symbol: "WETH", side: "collateral", amount: coll / 2000 },
    { asset: "usdc", symbol: "USDC", side: "debt", amount: debt },
  ],
  prices: [
    { asset: "weth", usd: 2000, ts: day * 86_400 },
    { asset: "usdc", usd: 1, ts: day * 86_400 },
  ],
});
const at = (price) => ({ day: D + 20, price, block: 1, live: { at: (D + 20) * 86_400 } });
/** $4,000 of WETH and 1,000 USDC owed from day 0, and 500 more USDC on day 10. */
const model = (owedToday) =>
  buildFlowModel({
    buckets: [
      { key: "in", label: "Supplied", side: "collateral", dir: "in" },
      { key: "borrowed", label: "Borrowed", side: "debt", dir: "in" },
    ],
    days: [row(D, 4000, 1000), row(D + 10, 4000, 1500)],
    today: D + 20,
    live: {
      collateralUsd: 4000,
      debtUsd: owedToday.reduce((a, x) => a + x[1], 0),
      assets: [
        { side: "collateral", symbol: "WETH", amount: 2, usd: 4000, priced: at(2000) },
        ...owedToday.map(([symbol, usd]) => ({ side: "debt", symbol, amount: usd, usd, priced: at(1) })),
      ],
    },
  });
const hidden = { why: WHY, symbols: ["GHO"] };

test("without such a debt nothing changes", () => {
  const m = model([["USDC", 1500]]);
  assert.equal(withUnseenDebt(m, null), m);
  assert.equal(shownNow(stateAt(m, 5).debt), 1000);
});

test("a past day's debt has no figure and no bar, and says why; the collateral stands", () => {
  const m = withUnseenDebt(model([["USDC", 1500]]), hidden);
  const { debt, collateral } = stateAt(m, 5);
  assert.ok(Number.isNaN(shownNow(debt)));
  assert.equal(debt.bar[0].width, 0);
  assert.equal(shownNow(collateral), 4000);
  assert.equal(flowSegmentProv(debt.bar[0], "debt", "then", false, true).summary, `Still owed at then. ${WHY}`);
  const sum = sideSumRows(debt);
  assert.deepEqual([sum.total.amount, sum.total.none], ["—", WHY]);
  assert.deepEqual(
    sum.lines.map((l) => [l.label, l.amount]),
    [["Borrowed", "$1,000"]],
  );
  assert.equal(spokenHeld(debt, "Debt"), `Debt has no figure. ${WHY.slice(0, -1)}`);
});

test("today's debt stands only where it counts the hidden one", () => {
  const short = withUnseenDebt(model([["USDC", 1500]]), hidden);
  assert.ok(Number.isNaN(shownNow(stateAt(short, short.liveStop).debt)));
  assert.equal(short.today.debt, 0);
  const whole = withUnseenDebt(
    model([
      ["USDC", 1500],
      ["GHO", 500],
    ]),
    hidden,
  );
  assert.equal(shownNow(stateAt(whole, whole.liveStop).debt), 2000);
  assert.ok(Number.isNaN(shownNow(stateAt(whole, 12).debt)));
});

test("bars that open later have no figure for what was owed the day before", () => {
  const m = windowModel(
    withUnseenDebt(
      model([
        ["USDC", 1500],
        ["GHO", 500],
      ]),
      hidden,
    ),
    5,
  );
  const open = stateAt(m, m.liveStop).debt.sources.find((s) => s.key === "debt-opening");
  assert.ok(open);
  assert.equal(open.width, 0);
  assert.match(flowOpeningProv(open, "debt").summary, /The latest read finds debt in GHO/);
  const sum = sideSumRows(stateAt(m, m.liveStop).debt);
  assert.equal(sum.lines[0].amount, "—");
  assert.equal(sum.total.amount, "$2,000");
});

test("the chart's how-to-read says the debt line is a least figure, and why", () => {
  const parts = (atLeast, value = true) =>
    lifetimeFlowsStackContent({ events: null, charts: { value, price: null, atLeast } }).details;
  const line = (d) => d.find((x) => x.bold === "The debt line")?.text;
  assert.equal(
    line(parts(WHY)),
    `what the events show was owed at each day's close; the debt was at least this. ${WHY}`,
  );
  assert.equal(line(parts(undefined)), undefined);
  assert.equal(line(parts(WHY, false)), undefined);
});

test("the chart marks its debt line where a debt is hidden, and holds the mark's room while the line is read", () => {
  const file = (p) => fileURLToPath(new URL(p, root));
  const args = [file("node_modules/tsx/dist/cli.mjs"), "--tsconfig", file("tsconfig.json")];
  const run = execFileSync(process.execPath, [...args, file("scripts/test/unseen-debt-line.render.mjs")], {
    cwd: fileURLToPath(root),
    encoding: "utf8",
  });
  const got = JSON.parse(run.slice(run.indexOf("{")));
  const mark = (html) => html.match(/<p class="([^"]*)" data-flow-line-at-least=""[^>]*>(.*?)<\/p>/s);
  const [, cls, inner] = mark(got.hidden);
  assert.equal(inner.replace(/<[^>]+>/g, ""), "At least this much debt");
  assert.doesNotMatch(cls, /\binvisible\b/);
  // In a line of its own before the plot.
  assert.ok(got.hidden.indexOf("data-flow-line-at-least") < got.hidden.indexOf(`data-flow-strip-view="chart"`));
  assert.match(mark(got.reading)[1], /\binvisible\b/);
  assert.equal(mark(got.none), null);
  assert.equal(mark(got.priceOnly), null);
});
