// Each Morpho read that draws a receipt asks for the raw numbers its debt is worked from (`inputs=1`): the grouped
// history the page opens on, the flat one, and a folder's members when it is opened. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

process.env.RAILS_API_URL = "http://backend.test";
const load = async (path) => {
  const m = await import(path);
  return m.default ?? m;
};

/** The addresses `run` asks for, each answered with a 500 so nothing is built from it. */
async function asked(run) {
  const [real, error] = [globalThis.fetch, console.error];
  const urls = [];
  globalThis.fetch = async (url) => (urls.push(new URL(url)), new Response("{}", { status: 500 }));
  console.error = () => {};
  try {
    await run();
  } finally {
    globalThis.fetch = real;
    console.error = error;
  }
  return urls;
}

test("the grouped history, the flat one and an opened folder each ask for the inputs", async () => {
  const { readMorphoTimeline } = await load("../../lib/morpho/proxy-reads.ts");
  const { GET } = await load("../../app/api/morpho/position/[positionId]/timeline/folder/route.ts");
  const id = `${"ab".repeat(32)}-0x${"11".repeat(20)}`;
  const hop = { baseUrl: "http://backend.test", headers: {} };
  for (const [name, path, run] of [
    ["grouped", "/timeline", () => readMorphoTimeline(id, new URLSearchParams("group=1"), hop)],
    ["flat", "/timeline", () => readMorphoTimeline(id, new URLSearchParams(), hop)],
    [
      "folder",
      "/timeline/folder",
      () =>
        GET(
          { headers: new Headers(), nextUrl: new URL("http://web.test/?event=0xab:1") },
          { params: Promise.resolve({ positionId: id }) },
        ),
    ],
  ]) {
    const urls = await asked(run);
    assert.equal(urls.length, 1, name);
    assert.equal(urls[0].pathname, `/api/morpho/position/${id}${path}`, name);
    assert.equal(urls[0].searchParams.get("inputs"), "1", name);
  }
});
