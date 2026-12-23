// A Moonwell seizure's transfer out says it went to the liquidator, as its row
// does: the liquidator's contract called the market, in a transaction the
// owner did not send (lib/moonwell/event-prose.ts, moonwellToLiquidator). A
// transfer the owner sent still goes to another wallet. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
const { toModule } = createRequire(import.meta.url)("../yaml-loader.cjs");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/moonwell-seizure-"));
let P;
try {
  const out = join(dir, "p.mjs");
  await esbuild.build({
    stdin: {
      contents: 'export { moonwellEventProse } from "@/lib/moonwell/event-prose";',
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
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
      {
        name: "content-yaml",
        setup: (b) =>
          b.onLoad({ filter: /\.yaml$/ }, (a) => ({ contents: toModule(readFileSync(a.path, "utf8")), loader: "js" })),
      },
    ],
    logLevel: "silent",
  });
  P = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const OWNER = "0xa447e2b48ac061f3489443273e489731ccceeeaa";
const LIQUIDATOR = "0xf000000000000000000000000000000000000303";
const ctx = (o) => ({
  eventType: "transfer_out",
  market: "weth",
  marketSymbol: "WETH",
  mTokensDelta: "-135.521",
  mTokensAfter: "170.04665",
  assetsDelta: "-2.8047",
  counterparty: LIQUIDATOR,
  ...o,
});
const lead = (c) => P.moonwellEventProse({ ctx: c, marketLabel: "mWETH", wallet: OWNER }).L4[0].text;

test("a seizure's leg says it went to the liquidator", () => {
  const c = ctx({ caller: LIQUIDATOR, txFrom: "0x1e9d00000000000000000000000000000000f0d5" });
  assert.equal(lead(c), "Sent 135.521 mWETH, the market's receipt token, to the liquidator.");
});

test("a transfer the owner sent goes to another wallet", () => {
  const c = ctx({ caller: OWNER, txFrom: OWNER });
  assert.match(lead(c), /to another wallet\.$/);
});
