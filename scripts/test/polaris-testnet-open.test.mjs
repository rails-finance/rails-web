// One switch, lib/polaris/testnet.ts, opens the new Polaris testnet. Both of
// its states are built here: empty, no list, address or redirect names the
// testnet; filled, its pages, roster entry, wallet rows, redirects and icons
// open together, and the August testnet goes off the lists with its pages kept.
// The filled addresses are made up.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { build } = createRequire(createRequire(import.meta.url).resolve("tsx/package.json"))("esbuild");
const NEW = "/sepolia/polaris-testnet";
const SWITCH = /lib\/polaris\/testnet\.ts$/;
const DECLARED = /export const PUBLISHED_TESTNET = [\s\S]*?as PublishedTestnet \| null;/;

/** The August contracts with every address changed: 0x…→ the same with its first
 *  four digits replaced, so each is distinct and none is August's. */
const FILLED = `import { AUGUST_CONTRACTS } from "@/lib/polaris/contracts";
const moved = (v) => typeof v === "string" ? "0xfeed" + v.slice(6) : v == null ? v : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, moved(x)]));
export const PUBLISHED_TESTNET = { apiId: "sepolia-made-up", contracts: moved(AUGUST_CONTRACTS) };`;

async function state(published) {
  const dir = mkdtempSync(path.join(tmpdir(), "polaris-switch-"));
  try {
    const out = await build({
      absWorkingDir: REPO,
      entryPoints: ["scripts/test/polaris-testnet-open.entry.ts"],
      bundle: true,
      write: false,
      platform: "node",
      format: "esm",
      jsx: "automatic",
      // No copy is read here.
      loader: { ".yaml": "empty", ".css": "empty" },
      logLevel: "silent",
      banner: {
        js: `import { createRequire as __cr } from "node:module"; const require = __cr(${JSON.stringify(path.join(REPO, "package.json"))}); const __dirname = ${JSON.stringify(REPO)};`,
      },
      external: ["undici", "sharp", "@opentelemetry/api"],
      plugins: [
        {
          name: "switch",
          setup(b) {
            b.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "none" }));
            b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "" }));
            b.onLoad({ filter: SWITCH }, ({ path: file }) => {
              const src = readFileSync(file, "utf8");
              assert.match(src, DECLARED, "the switch's declaration");
              return {
                loader: "ts",
                contents: src.replace(DECLARED, () => (published ? FILLED : "export const PUBLISHED_TESTNET = null;")),
              };
            });
          },
        },
      ],
    });
    const file = path.join(dir, "bundle.mjs");
    writeFileSync(file, out.outputFiles[0].text);
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const redirects = async (m) =>
  (await m.nextConfig.redirects()).filter((r) => /^\/polaris(-testnet)?(\/|$)/.test(r.source));

test("empty, nothing names the new testnet and August stays listed", async () => {
  const m = await state(false);
  assert.equal(m.POLARIS_TESTNET, null);
  assert.equal(m.opened(m.POLARIS_TESTNET), null);
  assert.throws(() => m.polarisLayout(m.POLARIS_TESTNET)({ children: null }), /NEXT_HTTP_ERROR_FALLBACK;404/);
  assert.equal(m.protocolForHref(NEW), undefined);
  assert.ok(m.protocolForHref("/sepolia/polaris"));
  assert.ok(m.LAUNCHED_PROTOCOLS.some((p) => p.id === "polaris"));
  assert.ok(!JSON.stringify([m.PROTOCOLS, m.CLOSED_PATHS, await m.nextConfig.redirects()]).includes("polaris-testnet"));
  assert.equal(m.family.summaryFamily, "polaris");
  assert.ok(m.moduleOnWallet(m.family));
  assert.equal(m.rowOnWallet({ chain: "sepolia", family: "polaris" }), true);
  assert.equal(m.POLARIS_2026_08.lifecycle.next, undefined);
  assert.equal(m.getTokenContract("pETH", 11155111), m.POLARIS_2026_08.contracts.tokens.peth);
  assert.equal(m.requestedPolarisDeployment(new URLSearchParams("deployment=sepolia-made-up")), null);
  assert.equal((await redirects(m)).find((r) => r.source === "/polaris").destination, "/sepolia/polaris");
});

test("filled, the testnet opens everywhere at once", async () => {
  const m = await state(true);
  const d = m.POLARIS_TESTNET;
  assert.equal(m.opened(d), d);
  assert.equal(m.opened(m.POLARIS_2026_08), m.POLARIS_2026_08, "August's pages stay");
  assert.equal(m.POLARIS_LISTED, d);
  assert.deepEqual(d.dailyPrices, { usdp: "polaris:sepolia-made-up:usdp", goldp: "polaris:sepolia-made-up:goldp" });

  const listed = m.LAUNCHED_PROTOCOLS.filter((p) => p.label === "Polaris").map((p) => p.href);
  assert.deepEqual(listed, [NEW]);
  assert.equal(m.protocolForHref("/sepolia/polaris").unlaunched, true);
  assert.deepEqual(
    m.coverageExplorers(11155111).map((p) => p.id),
    ["polaris-testnet"],
  );
  assert.equal(m.protocolForSession(d.session).href, NEW);
  assert.equal(m.protocolIconSrc("polaris-testnet"), "/icons/protocols/polaris.png");
  assert.ok(m.hasProtocolGlyph("polaris-testnet"));
  for (const notes of [m.DEPTH, m.COVERAGE_NOTES, m.VIEW_NOTES, m.STANDARD]) assert.ok(notes["polaris-testnet"]);

  assert.equal(m.family.summaryFamily, "polaris-testnet");
  assert.ok(m.moduleOnWallet(m.family), "the wallet page reads its rows");
  assert.equal(m.rowOnWallet({ chain: "sepolia", family: "polaris-testnet" }), true);
  assert.equal(m.rowOnWallet({ chain: "sepolia", family: "polaris" }), false, "August's stored rows are not counted");
  assert.deepEqual(m.POLARIS_2026_08.lifecycle.next, { href: NEW, text: "Open the new testnet" });
  assert.match(m.polarisApiUrl(d, "markets"), /deployment=sepolia-made-up$/);
  assert.equal(m.requestedPolarisDeployment(new URLSearchParams("deployment=sepolia-made-up")), d);

  // Next takes the first rule that matches.
  const rules = await redirects(m);
  const at = (source) => rules.find((r) => r.source === source);
  assert.deepEqual([at("/polaris").destination, at("/polaris").permanent], [NEW, false]);
  assert.equal(at("/polaris-testnet").destination, NEW);
  // A deep address from before names an August position.
  assert.equal(at("/polaris/:path*").destination, "/sepolia/polaris/:path*");
});

test("filled, a token's mark is found and its address is its own testnet's", async () => {
  const m = await state(true);
  const august = m.POLARIS_2026_08.contracts;
  const { contracts: c } = m.POLARIS_TESTNET;
  assert.notEqual(c.tokens.peth, august.tokens.peth);
  assert.equal(m.artworkAddress(c.tokens.peth), august.tokens.peth);
  assert.equal(m.artworkAddress(c.markets.goldp.stable), august.markets.goldp.stable);
  assert.equal(m.artworkAddress(august.tokens.peth), august.tokens.peth);
  assert.equal(m.polarisRingedToken(c.tokens.fpeth, "fpETH", 11155111).base.address, c.tokens.peth);
  assert.equal(m.polarisRingedToken(august.tokens.fpeth, "fpETH", 11155111).base.address, august.tokens.peth);
  // Two testnets have a pETH, so the symbol alone names no contract.
  assert.equal(m.getTokenContract("pETH", 11155111), null);
});
