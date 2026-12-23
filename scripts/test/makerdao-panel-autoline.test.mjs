// The vault page's Room to borrow row on an autoline ilk, wired end to end
// (components/protocol/makerdao/makerdao-risk-slot.tsx makerdaoPanelColumns,
// rails-ops ui-jobs 900): the receipt's line row is the Vat's current line,
// its maxLine row the DssAutoLine's maximum, and the note's ceiling line names
// the lift. The panel is bundled with esbuild as makerdao-vault-gaps-render does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/maker-panel-"));
let mod;
try {
  const out = join(dir, "panel.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export { makerdaoPanelColumns, makerVaultCeiling } from "@/components/protocol/makerdao/makerdao-risk-slot";',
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
    loader: { ".yaml": "text" },
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  mod = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// A WSTETH-B vault on an autoline ilk: line 950, maxLine 2,000, ilk debt 900,
// gap 100, ttl passed. One draw can reach a line of 1,000.
const view = (autoline) => ({
  cdpId: "1",
  ilk: "WSTETH-B",
  collateralSymbol: "wstETH",
  owner: "0x0000000000000000000000000000000000000001",
  status: "open",
  source: "chain",
  atBlock: 1,
  ink: 1000,
  debtDai: 10,
  priceUsd: 1000,
  matRatio: 1.5,
  lineDai: 950,
  maxLineDai: 2000,
  ilkDebtDai: 900,
  systemLineDai: 1e9,
  systemDebtDai: 0,
  autoline,
});

const roomRow = (v) => mod.makerdaoPanelColumns(v)[1].find((r) => r.id === "room-to-borrow");

test("900: the Room to borrow receipt shows the current line beside maxLine, and the room one lift gives", () => {
  const v = view({ gapDai: 100, ttlSeconds: 3600, lastIncAt: 1000, at: 5000 });
  const row = roomRow(v);
  assert.ok(row, "the row draws");
  assert.equal(mod.makerVaultCeiling(v), "up to the WSTETH-B ceiling after one autoline lift");
  const inputs = Object.fromEntries(row.value.props.info.inputs.map((i) => [i.label, i.value]));
  assert.equal(inputs.line, "950 DAI");
  assert.equal(inputs.maxLine, "2,000 DAI");
  assert.equal(inputs.gap, "100 DAI");
  assert.equal(inputs["reachable line"], "1,000 DAI");
  assert.equal(inputs["reachable line − ilk debt"], "100 DAI");
});

test("900: before ttl the row and its receipt name the line as it stands", () => {
  const v = view({ gapDai: 100, ttlSeconds: 3600, lastIncAt: 1000, at: 2000 });
  const row = roomRow(v);
  assert.equal(mod.makerVaultCeiling(v), "up to the WSTETH-B ceiling");
  assert.match(row.value.props.info.summary, /ceiling applies as it stands/);
  const inputs = Object.fromEntries(row.value.props.info.inputs.map((i) => [i.label, i.value]));
  assert.equal(inputs["reachable line − ilk debt"], "50 DAI");
});

test("900: a line above a lowered maxLine reads as the ceiling as it stands, in the row and its receipt", () => {
  const v = { ...view({ gapDai: 100, ttlSeconds: 3600, lastIncAt: 1000, at: 5000 }), lineDai: 2500, ilkDebtDai: 2400 };
  const row = roomRow(v);
  assert.equal(mod.makerVaultCeiling(v), "up to the WSTETH-B ceiling");
  assert.match(row.value.props.info.summary, /ceiling applies as it stands/);
});

test("the stability fee's receipt works out the year's fee from the debt and the rate as shown", () => {
  const fee = (o) =>
    mod.makerdaoPanelColumns({ ...view(null), stabilityFeeApr: 0.0525, ...o })[0].find((r) => r.id === "stability-fee")
      .value.props.info;
  const inputs = Object.fromEntries(fee({ debtDai: 9900 }).inputs.map((i) => [i.label, i.value]));
  assert.equal(inputs.debt, "9,900 DAI");
  assert.equal(inputs["debt × fee"], "519.75 DAI");
  assert.equal(fee({ debtDai: 0 }).inputs, undefined);
});
