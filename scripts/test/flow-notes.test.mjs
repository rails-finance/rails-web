// The Lifetime flows chart's receipts in words (rails-ops ui-jobs 1242): the
// sentences in a made-up family's nouns and in each family's, and which one a
// figure opens on, from the pages in scripts/fixtures. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const F = await import("../../lib/shared/flow-notes.ts");
const { buildFlowModel, stateAt } = await import("../../lib/shared/flows-timeline.ts");
const { spDepositFlows } = await import("../../lib/liquity-v2/sp-flow-timelines.ts");
const { depositLifetime, depositNow } = await import("../../lib/liquity-v2/sp-math.ts");

const ROOT = new URL("../../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const all = (x) =>
  Object.values(x).flatMap((v) => (typeof v === "function" ? Object.keys(F.FLOW_THEN).map((then) => v(then)) : [v]));
const sentencesOf = (nouns) => [
  ...Object.keys(F.FLOW_PRICED).flatMap((priced) =>
    [nouns.first, nouns.second].filter(Boolean).flatMap((side) => all(F.flowSentences(nouns.position, side, priced))),
  ),
  ...all(F.riskSentences(nouns)),
  ...all(F.FLOW_NOTES),
];
const wellFormed = (says) => {
  assert.match(says, /^[A-Z].*\.$/, says);
  assert.doesNotMatch(says, /[\d$%Σ×÷]|\(\)|undefined/, says);
};

test("the sentences bring no family's noun, no token's name and no value", () => {
  const made = { position: "gadget", first: "ballast", second: "arrears" };
  for (const { says } of sentencesOf(made)) {
    wellFormed(says);
    // The made-up family has no name in capitals, so any is one a sentence brought: a token's, a protocol's.
    assert.doesNotMatch(says, /\b[A-Z]{2,}|\b[a-z]+[A-Z]/, says);
    assert.doesNotMatch(says, /collateral|debt|Trove|vault|wallet|loan\b|deposit/, says);
  }
  for (const { says } of sentencesOf({ position: "gadget", first: "ballast" })) wellFormed(says);
});

test("each family's nouns and the lines only it draws hold no value", () => {
  const files = globSync(["lib/**/*.ts"], { cwd: fileURLToPath(ROOT) }).filter((f) =>
    /nouns: \{|note: \{\s+says:|note: \{ says:/.test(read(f)),
  );
  const nouns = files.flatMap((f) => [...read(f).matchAll(/nouns: \{ ([^}]*)\}/g)].map((m) => [f, m[1]]));
  assert.ok(nouns.length >= 14, `${nouns.length} families`);
  for (const [f, body] of nouns) {
    const said = Object.fromEntries([...body.matchAll(/(position|first|second): "([^"]*)"/g)].map((m) => [m[1], m[2]]));
    for (const { says } of sentencesOf({ position: "position", first: "collateral", second: "debt", ...said }))
      wellFormed(says);
    assert.ok(Object.keys(said).length > 0, f);
  }
  const only = [
    "fx/flows-health",
    "llamalend/flows-health",
    "uniswap/flow-timeline",
    "frankencoin/flows",
    "balancer/flow-timeline",
  ];
  for (const f of only) {
    const own = [...read(`lib/${f}.ts`).matchAll(/says:\s+"([^"]*)"/g)];
    assert.ok(own.length > 0, f);
    for (const [, says] of own) wellFormed(says);
  }
});

const page = (name) => {
  const f = JSON.parse(read(`scripts/fixtures/liquity-v2-sp-page/${name}.json`));
  const rows = [...f.timeline.rows].reverse();
  const open = f.timeline.position.status === "open";
  const now = open && f.chain ? depositNow(depositLifetime(f.timeline.position), f.chain) : null;
  return buildFlowModel(
    spDepositFlows(f.collateralType, rows, { open, now, nowSec: f.capturedAt, liquidations: f.liquidations }).timeline,
    null,
  );
};

test("a deposit's figures say what each is, in the deposit's words", () => {
  const m = page("open");
  const n = F.flowNotes(m);
  const st = stateAt(m, m.liveStop);
  assert.equal(n.segment(st.collateral.bar[0], "collateral", "now", true).says, "The deposit's balance now.");
  assert.equal(
    n.segment(st.debt.bar[0], "debt", "12 May", false).says,
    "The deposit's collateral waiting to be claimed at the end of this day.",
  );
  assert.match(n.segment(st.debt.bar[0], "debt", "the last event on 12 May", true).says, /as of the last event\.$/);
  const line = (side, label) => st[side].sources.find((x) => x.label === label);
  assert.match(
    n.segment(line("collateral", "Deposited"), "collateral", "now", true).says,
    /^Every amount of this kind/,
  );
  const built = st.collateral.sources.find((x) => m.buckets.some((b) => b.key === x.key && b.flow === "interest"));
  assert.match(n.segment(built, "collateral", "now", true).says, /^What built up between the deposit's events/);
  const rest = st.collateral.sources.find((x) => x.fill === "estimate");
  assert.match(n.segment(rest, "collateral", "now", true).says, /^The difference between the balance now/);
});

test("today's words follow what the last point rests on, and a face side counts its token as one dollar", () => {
  const seg = { key: "debt-held", label: "Still owed", fill: "held", width: 1, value: 1 };
  const m = (over = {}) => ({
    buckets: [],
    labels: { collateral: "Collateral", debt: "Debt" },
    words: {},
    lastRests: "read",
    ...over,
  });
  const says = (x, when = "now", live = true) => F.flowNotes(x).segment(seg, "debt", when, live).says;
  assert.equal(says(m()), "The position's debt now, each token at the price recorded for it.");
  assert.match(says(m({ lastRests: "estimated" })), /debt today, estimated from the last event,/);
  assert.match(says(m(), "the close on 3 May"), /at the end of this day/);
  assert.match(
    says(m({ words: { nouns: { position: "Trove" }, moment: { face: ["debt"] } } })),
    /^The Trove's debt now, each token counted as one dollar/,
  );
  assert.equal(
    F.flowNotes(m({ labels: { collateral: "Supplied", debt: "Debt" } })).of("collateral").last.says,
    "The supply the last event left.",
  );
});

test("a figure that is missing, or leaves a token out, says so", () => {
  const m = { buckets: [], labels: { collateral: "Collateral", debt: "Debt" }, words: {}, lastRests: "read" };
  const n = F.flowNotes(m);
  const seg = { key: "collateral-held", label: "Held", fill: "held", width: 1, value: 1 };
  const at = (over, t) =>
    t
      ? n.token({ ...seg, ...over }, t, "collateral", "now", true)
      : n.segment({ ...seg, ...over }, "collateral", "now", true);
  assert.equal(at({ unpriced: ["OLD"] }), F.FLOW_NOTES.noFigure);
  assert.equal(at({ unpriced: ["OLD"] }, "OLD"), F.FLOW_NOTES.noFigure);
  assert.match(at({ unpriced: ["OLD"] }, "WETH").says, /Only this token is counted here\.$/);
  assert.equal(at({ without: [{ symbol: "DUST" }] }, "DUST"), F.FLOW_NOTES.tooSmall);
});

test("a price line's figure says whose price it is, and when it is another day's", () => {
  const s = { grain: "daily" };
  assert.equal(F.priceNote(s, {}, null), F.FLOW_NOTES.price);
  assert.equal(F.priceNote(s, { carried: true, near: true }, null), F.FLOW_NOTES.priceNear);
  assert.equal(F.priceNote(s, { carried: true }, null), F.FLOW_NOTES.priceLast);
  assert.equal(F.priceNote({ ...s, here: {} }, {}, null), F.FLOW_NOTES.share);
  const own = { says: "The price declared." };
  assert.equal(F.priceNote({ grain: "event", here: {}, note: own }, { carried: true }, null), own);
  assert.match(F.priceNote({ ...s, health: true }, {}, null).says, /collateral compared with the debt/);
  assert.match(F.levelNote({ level: {} }, null).says, /everything else unchanged/);
});

test("a receipt with words keeps them, and its rows stay unbuilt", () => {
  let built = 0;
  const p = Object.defineProperty({ kind: "chain", summary: "x" }, "inputs", {
    get: () => (built++, []),
    enumerable: true,
  });
  const noted = F.withNote(p, F.FLOW_NOTES.price);
  assert.equal(noted.words, F.FLOW_NOTES.price);
  assert.equal(built, 0);
  assert.equal(F.withNote(noted, F.FLOW_NOTES.share), noted);
  assert.equal(p.words, undefined);
});

test("a side in one token counted in it names no price, and a converted one does", async () => {
  const { flowSegmentProv, flowAssetProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
  const { unitOf } = await import("../../lib/shared/flows-timeline.ts");
  const own = page("open");
  const st = stateAt(own, own.liveStop).debt;
  const unit = unitOf(own, "debt");
  const line = st.sources.find((x) => x.fill === "in");
  for (const p of [
    flowSegmentProv(st.bar[0], "collateral", "now", true, true, unit),
    flowAssetProv("WETH", st.bar[0], "collateral", "now", true, true, unit),
    flowSegmentProv(line, "collateral", "now", true, true, unit),
  ]) {
    assert.doesNotMatch(`${p.summary} ${p.formula ?? ""} ${p.inputs.map((x) => x.label)}`, /price|oracle/, p.summary);
    assert.ok(p.inputs.length > 0);
  }
  assert.equal(flowSegmentProv(st.bar[0], "collateral", "now", true, true, unit).formula, undefined);

  // A debt in the chart's token beside collateral converted into it.
  const day = {
    day: 1,
    events: 1,
    prices: [
      { asset: "c", usd: 2 },
      { asset: "d", usd: 1 },
    ],
    cum: { in: 20, out: 5 },
    balances: [
      { asset: "c", symbol: "WETH", side: "collateral", amount: 10 },
      { asset: "d", symbol: "crvUSD", side: "debt", amount: 5 },
    ],
  };
  const m = buildFlowModel({
    unit: { symbol: "crvUSD", scale: 0 },
    buckets: [
      { key: "in", label: "Deposited", side: "collateral", dir: "in" },
      { key: "out", label: "Borrowed", side: "debt", dir: "in" },
    ],
    days: [day],
    live: {
      collateralUsd: 20,
      debtUsd: 5,
      assets: [
        { side: "collateral", symbol: "WETH", amount: 10, usd: 20 },
        { side: "debt", symbol: "crvUSD", amount: 5, usd: 5 },
      ],
    },
    todayPrices: { c: 2, d: 1 },
    today: 3,
  });
  const n = F.flowNotes(m);
  assert.equal(n.of("debt").total("now").says, "The position's debt now.");
  const held = { key: "debt-held", label: "Still owed", fill: "held", width: 1, value: 1 };
  assert.equal(n.token(held, "crvUSD", "debt", "now", true).says, "The position's debt now.");
  assert.equal(n.of("collateral").total("now").says, "The position's collateral now, counted in the chart's token.");
});
