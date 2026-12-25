// The bars' shares and spoken totals on answers outside the api's 7-day rule: another
// family's saved accounts, and the Aave families' on an api without it. They read as
// they did before the rule, flows with no price among them; a held figure of "—" alone
// has an empty bar and says why. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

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

const { ctokenFlowTimeline } = await import("../../lib/shared/ctoken-flows.ts");
const { moonwellFlowRows } = await import("../../lib/moonwell/flows.ts");
const { MOONWELL_MARKET_BY_KEY } = await import("../../lib/moonwell/asset-catalog.ts");
const { flowSeriesTimeline, AAVE_V3_FLOW_BUCKETS } = await import("../../lib/aave-v3/flows-timeline.ts");
const { barShare, buildFlowModel, spokenUsd, stateAt, unitOf, windowModel } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { flowOpeningProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { sideSumRows, spokenSide } = await import("../../lib/shared/flows-sum.ts");

const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const NOW = 1_790_885_540;

/** Moonwell's saved accounts as its page draws them; `cut`, with every third flow's price gone. */
function moonwell(f, cut) {
  const token = (m) => (f.deployment === "eth" ? (MOONWELL_MARKET_BY_KEY[m]?.mtoken ?? m) : m.toLowerCase());
  const rows = moonwellFlowRows(f.events, token, () => null);
  const live = Object.fromEntries(
    f.chain.markets.map((m) => [
      m.market,
      {
        supply: m.supplyUnderlying,
        debt: m.borrowUnderlying,
        exchangeRate: m.exchangeRate > 0 ? m.exchangeRate : null,
        price: m.priceUsd,
        supplyApr: m.supplyApr,
        borrowApr: m.borrowApr,
      },
    ]),
  );
  const t = ctokenFlowTimeline(rows, { vocab: { brand: "Moonwell", receipt: "mToken" }, now: NOW, live });
  if (!cut) return t;
  let n = 0;
  const days = t.days.map((d) => ({
    ...d,
    legs: d.legs?.map((l) => (n++ % 3 === 1 ? { ...l, usd: null, leftOut: 1 } : l)),
  }));
  return { ...t, days };
}
/** The same with one asset's daily prices gone. */
function noPrices(t) {
  const [gone] = Object.keys(t.dailyPrices);
  return { ...t, dailyPrices: { ...t.dailyPrices, [gone]: t.dailyPrices[gone].map(([day]) => [day, Number.NaN]) } };
}
const series = (s) => flowSeriesTimeline(s, AAVE_V3_FLOW_BUCKETS, null, undefined, "Summed by the server.");
const TIMELINES = [
  ...saved("moonwell-flows").fixtures.flatMap((f) => [
    [`Moonwell ${f.name}`, moonwell(f, false)],
    [`Moonwell ${f.name}, flows with no price`, moonwell(f, true)],
    [`Moonwell ${f.name}, an asset with no price`, noPrices(moonwell(f, false))],
  ]),
  ["SparkLend, today's api", series(saved("lifetime-flows-series-spark-685f"))],
  ["Aave V3, today's api", series(saved("lifetime-flows-series-fb93"))],
];

/** The label as it read before the rule. */
function before(st, side, unit) {
  const usd = (v) => spokenUsd(v, unit);
  const outs = st.bar.filter((s) => s.fill === "out");
  const liquidated = outs.filter((s) => s.tone === "liquidation").reduce((a, s) => a + s.value, 0);
  const spoken =
    side === "collateral"
      ? `W: ${usd(st.now)} still supplied, of ${usd(st.total)} that came in; ${usd(st.out)} has left.`
      : `W: ${usd(st.now)} owed, of ${usd(st.total)} owed in all; ${usd(st.out - liquidated)} repaid` +
        (liquidated > 0 ? `, ${usd(liquidated)} liquidated.` : ".");
  const named = st.bar.filter((s) => s.width > 0).map((s) => `${s.label} ${usd(s.value)}`);
  return named.length > 0 ? `${spoken} Segments: ${named.join(", ")}.` : spoken;
}

for (const [name, t] of TIMELINES)
  test(`${name}: shares and spoken totals as before the 7-day rule`, () => {
    const m = buildFlowModel(t);
    let [read, gone] = [0, 0];
    for (let stop = 0; stop <= m.liveStop; stop++) {
      const s = stateAt(m, stop);
      for (const side of ["collateral", "debt"]) {
        const st = s[side];
        for (const seg of st.bar)
          assert.equal(barShare(st, seg), st.total > 0 ? (seg.value / st.total) * 100 : null, `${side} at ${stop}`);
        const says = spokenSide(st, side, "W", undefined, unitOf(m, side));
        if (st.bar[0].unpriced?.length) {
          gone++;
          assert.equal(st.bar[0].width, 0);
          assert.match(says, /^W has no dollar figure: .+ no price at this block; /);
          assert.doesNotMatch(says, /came in|owed in all|no figure/);
          continue;
        }
        assert.equal(st.bar[0].width, st.now);
        assert.equal(says, before(st, side, unitOf(m, side)), `${side} at ${stop}`);
        read++;
      }
    }
    assert.ok(read > 0);
    assert.equal(gone > 0, name.endsWith("an asset with no price"));
  });

test("what was held when a window opens has no figure where an asset in it had no price, and says why", () => {
  let [gone, whole] = [0, 0];
  for (const [, t] of TIMELINES) {
    const m = buildFlowModel(t);
    for (const from of m.eventDays.filter((d) => d > 0)) {
      const w = windowModel(m, from);
      const s = stateAt(w, w.liveStop);
      for (const side of ["collateral", "debt"]) {
        const line = sideSumRows(s[side], unitOf(w, side)).lines.find((l) => l.kind === "opening");
        const lacks = m.heldUnpriced.get(from - 1)?.[side] ?? [];
        if (lacks.length) {
          assert.equal(line.amount, "—");
          assert.match(
            flowOpeningProv(line.seg, side).summary,
            /^Held on .+ \d{4}\. No dollar figure: .+ no price at this block\.$/,
          );
          gone++;
        } else if (line) {
          assert.notEqual(line.amount, "—");
          whole++;
        }
      }
    }
  }
  assert.ok(gone > 0 && whole > 0);
});
