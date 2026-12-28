// The figures in the text of Yearn's and Aave V3's vault About pages, each with
// its receipt, drawn from made-up loader answers.
// Run: npm test
import "tsx";
import "../verify/lib/server-only-hook.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
/** Puts `exports` in the place of a module that reads the api or the chain. */
const stub = (path, exports) => {
  const filename = resolve(path);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};
const addr = (d) => `0x${String(d).padStart(40, "0")}`;

const row = (d, over = {}) => ({
  chainId: 1,
  vault: addr(d),
  symbol: `V${d}`,
  censusBlock: 26_300_000,
  loadedAt: "2026-12-14T06:00:00Z",
  participants: 9,
  liveCount: 4,
  sumMatches: true,
  pricedBlock: 26_300_000,
  oraclePriceE8: "100000000",
  assetSymbol: `T${d}`,
  ...over,
});
const factory = (d, apiVersion, onStalePointer) => ({
  release: d,
  apiVersion,
  address: addr(900 + d),
  firstBlock: 1,
  vaults: 1,
  onStalePointer,
});
const yearnVault = (d, f, asset) => ({ address: addr(d), factory: addr(900 + f), asset: { address: addr(asset) } });

const served = {
  census: [],
  yearnCensus: [],
  aave: { chainStale: false, blockNumber: 26_400_000, catalogSize: 18, stataCount: 13, stakeCount: 4 },
  roster: {
    vaults: [yearnVault(1, 0, 50), yearnVault(2, 0, 51), yearnVault(3, 1, 50)],
    factories: [factory(0, "3.0.1", true), factory(1, "3.0.4", false), factory(2, "3.1.0", false)],
    censusBlock: 26_200_000,
  },
};
stub("lib/shared/listing-ssr.ts", { ssrHop: async () => ({}) });
stub("lib/api/fetch-vault-positions.ts", { fetchVaultPositions: async () => ({ census: served.census }) });
stub("lib/sources/chain/aave-ethereum-vault-directory.ts", {
  aaveEthereumVaultDirectoryForReader: async () => served.aave,
});
stub("lib/metamorpho/vault-roster.ts", {
  loadMetaMorphoVaultRoster: async () => ({ vaults: served.census, censusBlock: 26_200_000 }),
});
stub("lib/yearn/vault-census.ts", { loadYearnCensus: async () => served.yearnCensus });
stub("lib/yearn/vault-roster.ts", { loadYearnVaultRoster: async () => served.roster });
stub("lib/sources/chain/yearn-ethereum-vault-directory.ts", {
  yearnEthereumVaultDirectoryForReader: async () => ({
    chainStale: false,
    blockNumber: 26_400_000,
    catalogSize: 3,
    rows: [{ endorsed: true }, { endorsed: false }, { endorsed: null }],
  }),
});

const load = async (p) => {
  const m = await import(p);
  return m.default ?? m;
};
const { createElement: h, isValidElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { Prov } = await load("../../components/shared/provenance.tsx");
const { UnpricedSentence } = await load("../../components/vaults/unpriced-sentence.tsx");
const { LastCensus, UnprovenSentence } = await load("../../components/vaults/census-sentences.tsx");
const { MetaMorphoVaultsInfo } = await load("../../components/vaults/metamorpho-vaults-info.tsx");
const { AaveVaultsInfo } = await load("../../components/vaults/aave-vaults-info.tsx");
const yearnPage = await load("../../app/(app)/ethereum/yearn/vaults/(views)/info/page.tsx");
const YearnVaultsInfoPage = yearnPage.default ?? yearnPage;

const text = (node) =>
  renderToStaticMarkup(h("i", null, node))
    .replace(/<[^>]+>/g, "")
    .replaceAll("&#x27;", "'");
/** Every receipt under `node`, by the text it is drawn on. */
function receipts(node, out = new Map()) {
  if (Array.isArray(node)) for (const x of node) receipts(x, out);
  else if (isValidElement(node)) {
    if (node.type === Prov) out.set(text(node.props.children), node.props.info);
    else if ([LastCensus, UnprovenSentence, UnpricedSentence].includes(node.type)) receipts(node.type(node.props), out);
    else for (const v of Object.values(node.props)) receipts(v, out);
  } else if (node && typeof node === "object" && Object.getPrototypeOf(node) === Object.prototype)
    for (const v of Object.values(node)) receipts(v, out);
  return out;
}
const values = (info) => (info.inputs ?? []).map((i) => [i.label, i.value]);

test("Yearn: each figure in the text has its receipt", async () => {
  served.yearnCensus = [row(1), row(2, { censusBlock: 26_100_000, loadedAt: "2026-11-09T06:00:00Z" })];
  const page = await YearnVaultsInfoPage();
  const got = receipts(page);
  assert.deepEqual(
    [...got.keys()],
    [
      "3 of them at block 26,200,000",
      "two of the three factories",
      "1 of the 3 vaults on the roster are endorsed at block 26,400,000",
      "2 different assets",
      "each vault’s last census (9 Nov 2026 to 14 Dec 2026, up to block 26,300,000)",
    ],
  );
  // The factories' vaults add up to the roster.
  assert.deepEqual(values(got.get("3 of them at block 26,200,000")), [
    ["3.0.1 factory", "2"],
    ["3.0.4 factory", "1"],
    ["3.1.0 factory", "0"],
  ]);
  assert.match(
    got.get("each vault’s last census (9 Nov 2026 to 14 Dec 2026, up to block 26,300,000)").summary,
    /1 vault was last counted at an earlier block, the oldest at block 26,100,000/,
  );
});

test("Yearn: the older release registry misses the factories with onStalePointer false", async () => {
  const html = renderToStaticMarkup(await YearnVaultsInfoPage()).replace(/<[^>]+>/g, "");
  assert.match(html, /points to an older release registry, which misses two of the three factories\./);
  const info = receipts(await YearnVaultsInfoPage()).get("two of the three factories");
  assert.match(info.summary, /— 3\.0\.4 and 3\.1\.0, 2 of the 3 V3 factories .* at block 26,200,000\./);
  assert.deepEqual(values(info), [
    ["3.0.1 factory", "listed"],
    ["3.0.4 factory", "missed"],
    ["3.1.0 factory", "missed"],
  ]);
});

test("Yearn: no line when the older registry misses none", async () => {
  const { factories } = served.roster;
  served.roster.factories = factories.slice(0, 1);
  try {
    assert.doesNotMatch(renderToStaticMarkup(await YearnVaultsInfoPage()), /older release registry/);
  } finally {
    served.roster.factories = factories;
  }
});

test("Aave V3: each figure in the text has its receipt", async () => {
  served.census = [
    row(1),
    row(2, { participants: 0, liveCount: 0, censusBlock: 26_290_000 }),
    row(3, { participants: 0, liveCount: 0 }),
    row(4, { sumMatches: false }),
    row(5, { oraclePriceE8: null, liveCount: 1_200, pricedBlock: 26_280_000 }),
    row(6, { oraclePriceE8: null, liveCount: 34 }),
  ];
  const page = await AaveVaultsInfo();
  const got = receipts(page);
  assert.deepEqual(
    [...got.keys()],
    [
      "Aave’s contracts name 18 vaults at block 26,400,000",
      "13 static aTokens",
      "4 stake tokens",
      "each vault’s last census (14 Dec 2026, up to block 26,300,000)",
      "2 catalogued vaults have never been held as of each one’s last census, up to block 26,300,000",
      "1 vault",
      "2 held vaults",
      "1,234 open positions",
    ],
  );
  const total = values(got.get("Aave’s contracts name 18 vaults at block 26,400,000"));
  assert.equal(
    total.reduce((s, [, v]) => s + Number(v), 0),
    18,
  );
  assert.match(
    got.get("2 catalogued vaults have never been held as of each one’s last census, up to block 26,300,000").summary,
    /2 of the 6 vaults .* from block 26,290,000 to block 26,300,000/,
  );
  assert.deepEqual(values(got.get("1,234 open positions")), [
    ["V5", "1,200"],
    ["V6", "34"],
  ]);
  // The oracle's answer stands at the block its price was read at.
  assert.match(
    got.get("2 held vaults").summary,
    /2 of the 4 vaults that have been held, each at its last price read, from block 26,280,000 to block 26,300,000/,
  );
  // The page draws every one of them inside its receipts scope, and the count
  // of Aave's pages in Sources with them.
  assert.equal(renderToStaticMarkup(page).match(/data-prov-covered=""/g).length, got.size + 1);
});

test("Morpho: each census figure in the text has its receipt, on both chains", async () => {
  served.census = [
    row(1),
    row(2, { participants: 0, liveCount: 0 }),
    row(3, { sumMatches: false }),
    row(4, { sumMatches: false, oraclePriceE8: null, liveCount: 7 }),
  ];
  for (const chainId of [1, 8453])
    assert.deepEqual(
      [...receipts(await MetaMorphoVaultsInfo({ chainId })).keys()],
      [
        `the 4 vaults the two MetaMorpho factories had made on ${chainId === 1 ? "Ethereum" : "Base"} at block 26,200,000`,
        "each vault’s last census (14 Dec 2026, up to block 26,300,000)",
        "1 of the 4 catalogued vaults have never been held",
        "2 vaults",
        "1 held vault",
        "7 open positions",
      ],
    );
});

test("a list past twenty is stated by its rule and its count", async () => {
  served.census = Array.from({ length: 21 }, (_, i) => row(i + 1, { participants: 0 }));
  const info = receipts(await AaveVaultsInfo()).get("21 catalogued vaults have never been held as of block 26,300,000");
  assert.equal(info.inputs, undefined);
  assert.match(info.summary, /21 of the 21 vaults/);
  assert.ok(info.rule);
});

test("no census leaves its figures unstated", async () => {
  served.census = [];
  served.yearnCensus = [];
  assert.equal(receipts(await AaveVaultsInfo()).size, 3);
  assert.ok(![...receipts(await YearnVaultsInfoPage()).keys()].some((k) => k.includes("census")));
});
