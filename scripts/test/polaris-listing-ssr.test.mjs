// The Polaris listing's server render (production hotfix after ui-jobs 921).
// The shared listing driver builds its codec dims with no external state
// (components/shared/chain-truth-listing-page.tsx), on the server render too, so
// the Polaris `dimensions` builder is called with `u` undefined. It threw on
// `u.usd` and the listing rendered empty. Run: npm test
//
// PolarisListing (the client half page.tsx renders) is bundled with esbuild,
// tsx's copy, as makerdao-vault-gaps-render.test.mjs does. `next/navigation` is
// a stub (no app router is mounted here), and the driver's module is wrapped so
// the test can read the strategy the listing builds. `fetch` throws: effects do
// not run in a server render, and no read may leave the process. Covered: the
// client half's server render with SSR-seeded empty rows, through the real
// ChainTruthListingPage and the real Polaris dimensions. Not covered: page.tsx's
// own server fetch (ssrInitial), which needs the backend.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/polaris-listing-"));
const DRIVER = join(ROOT, "components/shared/chain-truth-listing-page.tsx");
// Content `.yaml` files parse as the app's loader parses them.
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");

const navigationStub = `
const params = new URLSearchParams(globalThis.__polarisTestSearch ?? "");
const router = { push() {}, replace() {}, prefetch() {}, back() {}, forward() {}, refresh() {} };
export function useRouter() { return router; }
export function useSearchParams() { return params; }
export function usePathname() { return "/sepolia/polaris"; }
export function useParams() { return {}; }
export function notFound() { throw new Error("notFound"); }
export function redirect() { throw new Error("redirect"); }
`;
const driverShim = `
export * from ${JSON.stringify(DRIVER)};
import { serverStrategy as real } from ${JSON.stringify(DRIVER)};
export function serverStrategy(s) {
  const out = real(s);
  globalThis.__polarisStrategies.push(out);
  return out;
}
`;

let mod;
try {
  const out = join(dir, "listing.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment"; export { POLARIS_2026_08 } from "@/lib/polaris/deployments"; export { PolarisListing } from "@/app/(app)/sepolia/polaris/(views)/polaris-listing"; export { POLARIS_LIST_DEFAULTS } from "@/lib/polaris/list-filter-dimensions";',
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    plugins: [
      {
        name: "polaris-listing-test",
        setup: (b) => {
          b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation", namespace: "stub" }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: navigationStub, loader: "js" }));
          b.onResolve({ filter: /^@\/components\/shared\/chain-truth-listing-page$/ }, (a) =>
            a.importer.includes("polaris-listing") ? { path: "driver-shim", namespace: "shim" } : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "shim" }, () => ({
            contents: driverShim,
            loader: "js",
            resolveDir: ROOT,
          }));
          b.onLoad({ filter: /\.yaml$/ }, (a) => ({ contents: toModule(readFileSync(a.path, "utf8")), loader: "js" }));
          b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true }));
        },
      },
    ],
    logLevel: "silent",
  });
  mod = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const React = await import("react");
const { renderToString } = await import("react-dom/server");

const render = () => {
  globalThis.__polarisStrategies = [];
  return renderToString(
    React.createElement(
      mod.PolarisDeploymentProvider,
      { apiId: mod.POLARIS_2026_08.apiId },
      React.createElement(mod.PolarisListing, {
        initialItems: [],
        initialTotal: 0,
        initialPassedOn: 0,
        initialKey: "",
        initialSearch: "",
      }),
    ),
  );
};

const realFetch = globalThis.fetch;
test.before(() => {
  globalThis.fetch = () => {
    throw new Error("no network in this test");
  };
});
test.after(() => {
  globalThis.fetch = realFetch;
});

test("the listing's dimensions with no external state: no throw and no Size source line", () => {
  render();
  const strategy = globalThis.__polarisStrategies.at(-1);
  assert.ok(strategy, "the listing builds a server strategy");
  assert.equal(typeof strategy.dimensions, "function");
  let dims;
  assert.doesNotThrow(() => {
    dims = strategy.dimensions(mod.POLARIS_LIST_DEFAULTS, undefined);
  });
  assert.ok(dims.length > 0);
  for (const d of dims) assert.equal(d.panelNote ?? null, null, `${d.id} carries no note`);
  // With a valuation read, the same builder gives the Size panel its line.
  const usd = { prices: [{ market: "usdp", block: 9_000_000, debtUnitUsd: 1 }], unpricedMarkets: [] };
  const read = strategy.dimensions(mod.POLARIS_LIST_DEFAULTS, usd);
  assert.ok(read.some((d) => d.panelNote === "At the Polaris oracle, block 9,000,000."));
});

test("the listing server-renders through the shared driver without throwing", () => {
  let html;
  assert.doesNotThrow(() => {
    html = render();
  });
  assert.match(html, /Polaris positions/);
});
