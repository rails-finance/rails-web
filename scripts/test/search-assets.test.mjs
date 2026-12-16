// lib/search/suggest.ts with the asset rows (rails-ops ui-jobs 1045, 1053): a
// symbol, a stored name, a full token address and an address's first
// characters find an asset's page; an asset row follows the explorers and goes
// before the "vaults" token row; Focus keeps an asset to its chains in focus
// and counts the explorers on those chains.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { suggest } from "../../lib/search/suggest.ts";

const USDC_ETH = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const index = {
  at: "2026-12-16T00:00:00Z",
  explorers: [
    ["Aave V3", "Ethereum", "/ethereum/aave-v3"],
    ["Compound V3", "Ethereum", "/ethereum/compound-v3"],
  ],
  vaults: [["Steakhouse USDC", "steakUSDC", "USDC", "Morpho", "Ethereum", "0x" + "1".repeat(40), "/v/1"]],
  emptyFrom: 1,
  tokens: [["USDC", 4]],
  fronts: [],
  assets: [
    [
      "USDC",
      "",
      "Stablecoin",
      "USD Coin",
      [
        ["Ethereum", USDC_ETH, "/ethereum/aave-v3/assets/" + USDC_ETH, 8],
        ["Base", USDC_BASE, "/base/aave-v3/assets/" + USDC_BASE, 4],
      ],
    ],
    ["USDT", "", "Stablecoin", "Tether USD", [["Ethereum", "0x" + "2".repeat(40), "/ethereum/aave-v3/assets/0x22", 9]]],
    ["FOO", "0x3333…3333", "Other", "", [["Ethereum", "0x" + "3".repeat(40), "/ethereum/morpho/assets/0x33", 1]]],
    ["FOO", "0x4444…4444", "Other", "", [["Base", "0x" + "4".repeat(40), "/base/morpho/assets/0x44", 1]]],
    [
      "COMP",
      "",
      "Governance",
      "Compound",
      [["Ethereum", "0x" + "6".repeat(40), "/ethereum/compound-v3/assets/0x66", 3]],
    ],
    [
      "WETH",
      "",
      "Network",
      "Wrapped Ether",
      [["Ethereum", "0x" + "5".repeat(40), "/ethereum/aave-v3/assets/0x55", 12]],
    ],
  ],
};

test("a symbol lists the asset before the vaults token row and the vaults", () => {
  const rows = suggest("usdc", index, []);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["Asset", "Token", "Vault"],
  );
  assert.equal(rows[0].name, "USDC");
  assert.equal(rows[0].detail, "Stablecoin · Ethereum, Base · 12 explorers");
  assert.equal(rows[0].href, "/ethereum/aave-v3/assets/" + USDC_ETH);
});

test("a prefix finds every asset it starts, most explorers first", () => {
  const rows = suggest("us", index, []).filter((r) => r.kind === "Asset");
  assert.deepEqual(
    rows.map((r) => r.name),
    ["USDC", "USDT"],
  );
});

test("an ambiguous symbol gives one row per card, each with its short address", () => {
  const rows = suggest("foo", index, []);
  assert.deepEqual(
    rows.map((r) => r.detail),
    ["0x3333…3333 · Other · Ethereum · 1 explorer", "0x4444…4444 · Other · Base · 1 explorer"],
  );
});

test("a full token address opens the page on the chain where the token has it, above the wallet row", () => {
  const rows = suggest(USDC_BASE, index, []);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["Asset", "Wallet"],
  );
  assert.equal(rows[0].href, "/base/aave-v3/assets/" + USDC_BASE);
});

test("the first characters of an address find the asset", () => {
  const rows = suggest("0x8335", index, []);
  assert.equal(rows[0].kind, "Asset");
  assert.equal(rows[0].href, "/base/aave-v3/assets/" + USDC_BASE);
  assert.equal(suggest("0x833", index, []).length, 0);
});

test("a name finds the asset, the name leading the muted line; a symbol match shows no name", () => {
  const rows = suggest("wrapped ether", index, []);
  assert.equal(rows[0].name, "WETH");
  assert.equal(rows[0].detail, "Wrapped Ether · Network · Ethereum · 12 explorers");
  assert.equal(suggest("weth", index, [])[0].detail, "Network · Ethereum · 12 explorers");
  // A word of the name, from its start.
  assert.equal(suggest("ether", index, []).find((r) => r.kind === "Asset")?.name, "WETH");
  assert.equal(
    suggest("ther", index, []).some((r) => r.kind === "Asset"),
    false,
  );
});

test("a name equal to the query does not outrank an explorer of that name", () => {
  const rows = suggest("compound", index, []);
  assert.deepEqual(
    rows.map((r) => [r.kind, r.name]),
    [
      ["Explorer", "Compound V3"],
      ["Asset", "COMP"],
    ],
  );
  assert.equal(rows[1].detail, "Compound · Governance · Ethereum · 3 explorers");
});

test("Focus keeps an asset to its chains in focus, and drops one with none", () => {
  const scope = {
    chain: (c) => c === "Base",
    token: () => true,
    vault: () => true,
    explorer: () => true,
    asset: (chain) => chain === "Base",
  };
  const usdc = suggest("usdc", index, [], undefined, scope).find((r) => r.kind === "Asset");
  // The explorers counted on the chains shown.
  assert.equal(usdc.detail, "Stablecoin · Base · 4 explorers");
  assert.equal(usdc.href, "/base/aave-v3/assets/" + USDC_BASE);
  assert.equal(
    suggest("usdt", index, [], undefined, scope).some((r) => r.kind === "Asset"),
    false,
  );
});

test("no asset rows until the asset list has arrived", () => {
  const { assets: _assets, ...bare } = index;
  assert.equal(
    suggest("usdc", bare, []).some((r) => r.kind === "Asset"),
    false,
  );
});
