// A Lifetime series answer is shared for 60 s after it settles, then read
// again (lib/api/fetch-aave-v3-flow-series.ts). Run: npm test
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { fetchFlowBinSeries } from "../../lib/api/fetch-aave-v3-flow-series.ts";

test("a second ask within 60 s is shared; one after the keep reads again", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const hadWindow = "window" in globalThis;
  const realFetch = globalThis.fetch;
  globalThis.window ??= globalThis;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify({ n: calls }), { status: 200 });
  };
  try {
    const params = { wallet: "0xabc", market: "core" };
    const [a, b] = await Promise.all([
      fetchFlowBinSeries("/api/aave-v3/flows/series", params, "week"),
      fetchFlowBinSeries("/api/aave-v3/flows/series", params, "week"),
    ]);
    assert.equal(calls, 1, "two asks in flight share one request");
    assert.equal(a, b);

    mock.timers.tick(59_000);
    await fetchFlowBinSeries("/api/aave-v3/flows/series", params, "week");
    assert.equal(calls, 1, "an ask within the keep takes the settled answer");

    mock.timers.tick(2_000);
    const c = await fetchFlowBinSeries("/api/aave-v3/flows/series", params, "week");
    assert.equal(calls, 2, "an ask after the keep reads again");
    assert.deepEqual(c, { n: 2 });
  } finally {
    globalThis.fetch = realFetch;
    if (!hadWindow) delete globalThis.window;
    mock.timers.reset();
  }
});
