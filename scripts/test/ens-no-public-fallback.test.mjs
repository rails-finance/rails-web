// The ENS client's endpoints (lib/ens/resolve-ens.ts, ui-jobs 880 and 884): off a
// Vercel deployment with ENS_RPC_URL unset it reads no chain, so a reverse name
// is none and a forward lookup did not answer, with no fetch; a local
// `next start` (NODE_ENV production, no VERCEL_ENV) is off a deployment. A
// deployment (VERCEL_ENV production or preview) keeps ENS_RPC_URL, then the
// public endpoints, in that order.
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
const ENV_KEYS = ["ENS_RPC_URL", "NODE_ENV", "VERCEL_ENV", "RAILS_API_URL", "API_BEARER_TOKEN"];

// Every test runs with ENV_KEYS cleared, from before the module loads to after
// its last lookup: the routes read RAILS_API_URL at call time, so one exported
// in the shell would otherwise reach a fetch.
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
function clearEnv() {
  for (const k of ENV_KEYS) delete process.env[k];
}
function restoreEnv() {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
}
test.beforeEach(clearEnv);
test.afterEach(restoreEnv);

/** A fresh copy of the module, its client built from `env` (it reads the env
 *  once, at load). The env stays set until the test ends. */
let loads = 0;
async function load(env) {
  clearEnv();
  Object.assign(process.env, env);
  return import(`${MODULE}?load=${++loads}`);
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

clearEnv();
const { ensRpcUrls, PUBLIC_ENS_RPCS } = await import(`${MODULE}?load=0`);
restoreEnv();

test("off a deployment with ENS_RPC_URL unset there are no endpoints", () => {
  assert.deepEqual(ensRpcUrls({}), []);
  assert.deepEqual(ensRpcUrls({ VERCEL_ENV: "development" }), []);
  assert.deepEqual(ensRpcUrls({ ENS_RPC_URL: "" }), []);
});

test("a deployment keeps ENS_RPC_URL, then the public endpoints, in order", () => {
  assert.deepEqual(PUBLIC_ENS_RPCS, [
    "https://eth.llamarpc.com",
    "https://ethereum-rpc.publicnode.com",
    "https://cloudflare-eth.com",
  ]);
  for (const VERCEL_ENV of ["production", "preview"]) {
    assert.deepEqual(ensRpcUrls({ VERCEL_ENV, ENS_RPC_URL: "https://ens.example/k" }), [
      "https://ens.example/k",
      ...PUBLIC_ENS_RPCS,
    ]);
    assert.deepEqual(ensRpcUrls({ VERCEL_ENV }), [...PUBLIC_ENS_RPCS]);
  }
});

test("off a deployment a set ENS_RPC_URL is the only endpoint", () => {
  assert.deepEqual(ensRpcUrls({ ENS_RPC_URL: "http://127.0.0.1:8899/ens" }), ["http://127.0.0.1:8899/ens"]);
  assert.deepEqual(ensRpcUrls({ VERCEL_ENV: "development", ENS_RPC_URL: "http://127.0.0.1:8899/ens" }), [
    "http://127.0.0.1:8899/ens",
  ]);
});

const NO_FETCH_ENVS = [
  [{}, "no env"],
  [{ NODE_ENV: "development" }, "next dev"],
  [{ NODE_ENV: "production" }, "a local next start: NODE_ENV production, no VERCEL_ENV"],
  [{ NODE_ENV: "production", VERCEL_ENV: "development" }, "vercel dev"],
];
for (const [env, label] of NO_FETCH_ENVS) {
  test(`with ENS_RPC_URL unset (${label}) a lookup makes no fetch`, async () => {
    const seen = stubFetch();
    const { lookUpEnsAddress, resolveEnsAddress, resolveEnsNames } = await load(env);
    assert.deepEqual(await resolveEnsNames([ADDR]), { [ADDR.toLowerCase()]: null });
    // Forward: the lookup did not answer, so the route says so and caches nothing.
    assert.deepEqual(await lookUpEnsAddress("vitalik.eth"), { address: null, failed: true });
    assert.equal(await resolveEnsAddress("vitalik.eth"), null);
    // A second ask fails again: the first one cached nothing.
    assert.deepEqual(await lookUpEnsAddress("vitalik.eth"), { address: null, failed: true });
    assert.deepEqual(seen, []);
  });
}

for (const VERCEL_ENV of ["production", "preview"]) {
  test(`a ${VERCEL_ENV} deployment with ENS_RPC_URL unset reads the public endpoints, in order`, async () => {
    const seen = stubFetch();
    const { resolveEnsNames } = await load({ NODE_ENV: "production", VERCEL_ENV });
    assert.deepEqual(await resolveEnsNames([ADDR]), { [ADDR.toLowerCase()]: null });
    // The stub refuses each, so the fallback tries every one, first to last.
    assert.deepEqual(
      [...new Set(seen)],
      PUBLIC_ENS_RPCS.map((u) => new URL(u).origin),
    );
  });
}

test("a production deployment reads ENS_RPC_URL first, then the public endpoints", async () => {
  const seen = stubFetch();
  const { resolveEnsNames } = await load({
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    ENS_RPC_URL: "https://ens.example/k",
  });
  assert.deepEqual(await resolveEnsNames([ADDR]), { [ADDR.toLowerCase()]: null });
  assert.deepEqual([...new Set(seen)], ["https://ens.example", ...PUBLIC_ENS_RPCS.map((u) => new URL(u).origin)]);
});

test("an endpoint on another chain gives no name", async () => {
  const asked = [];
  test.mock.method(console, "error", () => {});
  test.mock.method(globalThis, "fetch", async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    asked.push(method);
    return Response.json({ jsonrpc: "2.0", id, result: "0x2105" });
  });
  const { lookUpEnsAddress } = await load({ ENS_RPC_URL: "https://ens.example/k" });
  assert.deepEqual(await lookUpEnsAddress("vitalik.eth"), { address: null, failed: true });
  assert.deepEqual([...new Set(asked)], ["eth_chainId"]);
});
