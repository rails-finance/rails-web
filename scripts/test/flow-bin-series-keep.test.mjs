// A Lifetime series answer is shared for 60 s after it settles, then read
// again (lib/api/fetch-aave-v3-flow-series.ts). Run: npm test
import test, { mock } from "node:test";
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

const { binDayRows, fetchFlowBinSeries, fetchFlowSeries } = await import("../../lib/api/fetch-aave-v3-flow-series.ts");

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

test("where the page read the day rows, the line is binned from them, as the route bins them", async () => {
  const flows = JSON.parse(
    readFileSync(new URL("../fixtures/aave-v3-position-page/sample.json", import.meta.url), "utf8"),
  ).flows;
  mock.timers.enable({ apis: ["Date"], now: 2_000_000 });
  const hadWindow = "window" in globalThis;
  const realFetch = globalThis.fetch;
  globalThis.window ??= globalThis;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url.split("?")[0]);
    return new Response(JSON.stringify(flows), { status: 200 });
  };
  try {
    const line = (params, bin) => fetchFlowBinSeries("/api/aave-v3/flows/series", params, bin);
    await fetchFlowSeries("/api/aave-v3/flows", { wallet: "0xd1", market: "prime" });
    for (const bin of ["day", "week", "month"]) {
      const got = await line({ market: "prime", wallet: "0xd1" }, bin);
      assert.ok(got.points.length > 0);
      assert.deepEqual(got, binDayRows(flows, bin));
    }
    assert.deepEqual(asked, ["/api/aave-v3/flows"]);
    await line({ wallet: "0xd1", market: "core" }, "week");
    assert.equal(asked.length, 2, "another market's line is asked for");
    mock.timers.tick(61_000);
    await line({ wallet: "0xd1", market: "prime" }, "week");
    assert.equal(asked.length, 3, "day rows over a minute old are not used");
  } finally {
    globalThis.fetch = realFetch;
    if (!hadWindow) delete globalThis.window;
    mock.timers.reset();
  }
});
