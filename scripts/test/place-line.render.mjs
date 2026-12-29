// Run by scripts/test/place-line.test.mjs through tsx.
const { chartShows, placeWords } = await import("@/lib/shared/place-line");
const { priceFallText } = await import("@/lib/shared/price-fall");

const ts = Date.UTC(2026, 10, 20, 17, 6) / 1000;
const day = Date.UTC(2026, 11, 3) / 86_400_000;
const one = { lo: 5, hi: 5, ts, from: ts, to: ts };
const run = { lo: 3, hi: 5, ts: null, from: ts - 10 * 86_400, to: ts };
console.log(
  JSON.stringify({
    ts,
    shows: ["Today", "Today, estimated", "As of 7 Dec '26", "4 Apr '26", "Close", "Last redemption"].map(chartShows),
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
    asOf: placeWords(one, "chart", null, "As of 20 Nov '26", { last: Math.floor(ts / 86_400) }),
    closedLater: placeWords(one, "chart", null, "Close", { last: day }),
    before: Object.fromEntries(
      ["chart", "figures"].map((t) => [t, placeWords(one, t, day, "3 Dec '26", { start: day })]),
    ),
    oneTx: placeWords({ ...one, lo: 3 }, "figures", null, "Today"),
    run: {
      figures: placeWords(run, "figures", null, "Today"),
      chartToday: placeWords(run, "chart", null, "Today"),
      chart: placeWords(run, "chart", day, "3 Dec '26"),
      lastDay: placeWords(run, "chart", Math.floor(ts / 86_400), "20 Nov '26"),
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
      reading: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", { after: "reading" }),
      feeWithout: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", {
        after: { why: null, of: "its liquidation", without: "without MORPHO" },
      }),
      failedGroup: placeWords(run, "chart", Math.floor(ts / 86_400), "20 Nov '26", {
        after: { why: "the position after this event was not read" },
      }),
      failed: placeWords(one, "chart", Math.floor(ts / 86_400), "20 Nov '26", {
        after: { why: "the position after this event was not read" },
      }),
      failedToday: placeWords(one, "chart", null, "Today", {
        after: { why: "the position after this event was not read" },
      }),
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
