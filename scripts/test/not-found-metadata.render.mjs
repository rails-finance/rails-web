// What not-found-metadata.test.mjs reads: the Liquity V2 Trove loader's answer
// per backend reply. Run through tsx, because the loader imports through `@/`.
import Module, { createRequire } from "node:module";

const guard = createRequire(import.meta.url).resolve("server-only");
createRequire(import.meta.url).cache[guard] = Object.assign(new Module(guard), {
  filename: guard,
  loaded: true,
  exports: {},
});
process.env.RAILS_API_URL = "http://127.0.0.1:9";
process.env.API_BEARER_TOKEN = "test";
console.error = () => {};
const { loadTroveTail } = await import("@/lib/liquity/trove-page-data");

const read = async (id, reply) => {
  let asked = 0;
  globalThis.fetch = async () => {
    asked++;
    return reply();
  };
  const tail = await loadTroveTail("WETH", id);
  return { missing: tail.missing, asked };
};
const json = (status, body) => () => new Response(JSON.stringify(body), { status });
process.stdout.write(
  JSON.stringify({
    word: await read("nope", json(400, { success: false })),
    none: await read("901", json(200, { success: true, data: [] })),
    failed: await read("902", json(500, {})),
    refused: await read("903", () => Promise.reject(new Error("no answer"))),
  }),
);
