// The ENS client's endpoints (lib/ens/resolve-ens.ts, ui-jobs 880): outside
// production with ENS_RPC_URL unset it reads no chain, so a reverse name is
// none and a forward lookup did not answer, with no fetch; production keeps
// ENS_RPC_URL, then the public endpoints, in that order.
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

const MODULE = ROOT + "lib/ens/resolve-ens.ts";
const ADDR = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const ENV_KEYS = ["ENS_RPC_URL", "NODE_ENV", "RAILS_API_URL", "API_BEARER_TOKEN"];

/** A fresh copy of the module, its client built from `env` (it reads the env
 *  once, at load). */
let loads = 0;
async function load(env) {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try {
    return await import(`${MODULE}?load=${++loads}`);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

/** Every fetch, recorded and refused: no test reaches a network. */
function stubFetch() {
  const seen = [];
  test.mock.method(globalThis, "fetch", async (url) => {
    seen.push(new URL(String(url instanceof Request ? url.url : url)).origin);
    throw new TypeError("fetch failed (test stub)");
  });
  return seen;
}
test.afterEach(() => test.mock.restoreAll());

const { ensRpcUrls, PUBLIC_ENS_RPCS } = await load({});

test("outside production with ENS_RPC_URL unset there are no endpoints", () => {
  assert.deepEqual(ensRpcUrls({}), []);
  assert.deepEqual(ensRpcUrls({ NODE_ENV: "development" }), []);
  assert.deepEqual(ensRpcUrls({ NODE_ENV: "test", ENS_RPC_URL: "" }), []);
});

test("production keeps ENS_RPC_URL, then the public endpoints, in order", () => {
  assert.deepEqual(PUBLIC_ENS_RPCS, [
    "https://eth.llamarpc.com",
    "https://ethereum-rpc.publicnode.com",
    "https://cloudflare-eth.com",
  ]);
  assert.deepEqual(ensRpcUrls({ NODE_ENV: "production", ENS_RPC_URL: "https://ens.example/k" }), [
    "https://ens.example/k",
    ...PUBLIC_ENS_RPCS,
  ]);
  assert.deepEqual(ensRpcUrls({ NODE_ENV: "production" }), [...PUBLIC_ENS_RPCS]);
});

test("a set ENS_RPC_URL is read first outside production too", () => {
  assert.deepEqual(ensRpcUrls({ NODE_ENV: "development", ENS_RPC_URL: "http://127.0.0.1:8899/ens" }), [
    "http://127.0.0.1:8899/ens",
    ...PUBLIC_ENS_RPCS,
  ]);
});

for (const env of [{}, { NODE_ENV: "development" }]) {
  test(`with no env (${env.NODE_ENV ?? "NODE_ENV unset"}) a lookup makes no fetch`, async () => {
    const seen = stubFetch();
    const { lookUpEnsAddress, resolveEnsAddress, resolveEnsNames } = await load(env);
    assert.deepEqual(await resolveEnsNames([ADDR]), { [ADDR.toLowerCase()]: null });
    // Forward: the lookup did not answer, so the route says so and caches nothing.
    assert.deepEqual(await lookUpEnsAddress("vitalik.eth"), { address: null, failed: true });
    assert.equal(await resolveEnsAddress("vitalik.eth"), null);
    assert.deepEqual(seen, []);
  });
}

test("production with ENS_RPC_URL unset still reads the public endpoints, in order", async () => {
  const seen = stubFetch();
  const { resolveEnsNames } = await load({ NODE_ENV: "production" });
  assert.deepEqual(await resolveEnsNames([ADDR]), { [ADDR.toLowerCase()]: null });
  // The stub refuses each, so the fallback tries every one, first to last.
  const order = [...new Set(seen)];
  assert.deepEqual(
    order,
    PUBLIC_ENS_RPCS.map((u) => new URL(u).origin),
  );
});
