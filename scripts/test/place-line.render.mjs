// Run by scripts/test/place-line.test.mjs through tsx.
const { chartsNote, placeWords } = await import("@/lib/shared/place-line");
const { priceFallText } = await import("@/lib/shared/price-fall");

const ts = Date.UTC(2026, 10, 20, 17, 6) / 1000;
const day = Date.UTC(2026, 11, 3) / 86_400_000;
const one = { lo: 5, hi: 5, ts, from: ts, to: ts };
const run = { lo: 3, hi: 5, ts: null, from: ts - 10 * 86_400, to: ts };
console.log(
  JSON.stringify({
    ts,
    charts: [
      chartsNote({ time: null, note: "figures at today" }, null),
      chartsNote({ time: null, note: "at the day’s close" }, null),
      chartsNote({ time: null, note: "at the day’s close" }, "4 Apr '26"),
      chartsNote({ time: null }, "4 Apr '26"),
      chartsNote({ time: null }, null, true),
      chartsNote({ time: null }, "4 Apr '26", true),
      chartsNote({ time: ts }, null),
      chartsNote({ time: ts }, "4 Apr '26"),
      chartsNote({ time: ts, note: "after its liquidation" }, null),
      chartsNote({ time: null, note: "at the day’s close: position not read" }, null),
      chartsNote({ time: ts, without: "without MORPHO" }, null),
      chartsNote({ time: ts, without: "without MORPHO" }, "4 Apr '26"),
      chartsNote({ time: ts }, "4 Apr '26", false, "without WETH"),
      chartsNote(placeWords(one, "chart", day, "3 Dec '26", { without: "without WETH" }), null, false, "without WETH"),
    ],
    left: placeWords(one, "chart", day, "3 Dec '26", {
      after: { why: "position not read" },
      without: "without WETH",
    }),
    event: Object.fromEntries(
      ["chart", "activity", "figures", "map"].map((t) => [
        t,
        [placeWords(one, t, null, "Today"), placeWords(one, t, day, "3 Dec '26")],
      ]),
    ),
    held: Object.fromEntries(
      ["chart", "activity"].map((t) => [t, placeWords(one, t, Math.floor(ts / 86_400), "20 Nov '26")]),
    ),
    atClose: Object.fromEntries(
      ["chart", "activity"].map((t) => [t, placeWords(one, t, null, "Close", { last: Math.floor(ts / 86_400) })]),
    ),
    closedLater: placeWords(one, "chart", null, "Close", { last: day }),
    before: Object.fromEntries(
      ["chart", "figures"].map((t) => [t, placeWords(one, t, day, "3 Dec '26", { start: day })]),
    ),
    oneTx: placeWords({ ...one, lo: 3 }, "figures", null, "Today"),
    run: {
      figures: placeWords(run, "figures", null, "Today"),
      chartToday: placeWords(run, "chart", null, "Today"),
      chart: placeWords(run, "chart", day, "3 Dec '26"),
    },
    after: {
      event: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", { after: { why: null } }),
      figures: placeWords(one, "figures", null, "Today", { after: { why: null } }),
      group: placeWords(run, "chart", Math.floor(ts / 86_400), "20 Nov '26", { after: { why: null } }),
      fee: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", {
        after: { why: null, of: "its liquidation" },
      }),
      without: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", {
        after: { why: null, without: "without MORPHO" },
      }),
      failed: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", { after: { why: "position not read" } }),
      failedToday: placeWords(one, "chart", null, "Today", { after: { why: "position not read" } }),
    },
    falls: [
      priceFallText(1000, 55),
      priceFallText(1, 0.55),
      priceFallText(100, 99.5),
      priceFallText(100, 0),
      priceFallText(100, 100),
      priceFallText(null, 1),
    ],
  }),
);
