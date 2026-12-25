// What the Aave V4 pages ask of /timeline: a window keeps the events of the
// address's own positions (`own=1`), and the whole history asks for no window.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { fetchAaveV4Timeline } = await import(ROOT + "lib/api/fetch-aave-v4.ts");

test("a window asks for the address's own events first; the whole history does not", async (t) => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    seen.push(new URL(url, "http://localhost").searchParams);
    return new Response(JSON.stringify({ wallet: "0x1", events: [], totalEvents: 0 }), { status: 200 });
  });
  await fetchAaveV4Timeline({ wallet: "0x1", recent: 2500 });
  await fetchAaveV4Timeline({ wallet: "0x1" });
  assert.deepEqual(
    seen.map((q) => [q.get("recent"), q.get("own"), q.get("swaps")]),
    [
      ["2500", "1", "1"],
      [null, null, "1"],
    ],
  );
});
