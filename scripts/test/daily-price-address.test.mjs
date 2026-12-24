// The daily prices of the same series are asked at one address, whatever order
// a page has them in (lib/api/fetch-daily-prices.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { fetchDailyAnswer } = await import("../../lib/api/fetch-daily-prices.ts");

test("the same series in another order make the same address", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => (asked.push(url), Response.json({ series: {} })));
  await fetchDailyAnswer(1, ["b", "c", "a"], { from: 5 });
  await fetchDailyAnswer(1, ["a", "b", "c", "b"], { from: 5 });
  assert.deepEqual(asked, Array(2).fill("/api/prices/daily?chain=1&series=a%2Cb%2Cc&from=5"));
});
