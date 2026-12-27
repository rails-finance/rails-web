// A position page whose reads failed never answers "not found": that is for a backend that answered and holds no such
// position. Every Ethereum position page's server half is run with each read refused. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { globSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const W = "0x1111111111111111111111111111111111111111";
// In no roster this build carries.
const V = "0x2222222222222222222222222222222222222222";
const LEND = "0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29";
const PAGES = [
  ["aave-v3/[wallet]", { wallet: W }],
  ["aave-v3/vaults/[vault]/[holder]", { vault: V, holder: W }],
  ["aave-v4/spoke/[spoke]/[wallet]", { spoke: "main", wallet: W }],
  ["alchemix/[lineKey]/[tokenId]", { lineKey: "eth-alusd", tokenId: "12" }],
  ["alchemix/transmuter/[lineKey]/[nftId]", { lineKey: "eth-alusd", nftId: "12" }],
  ["alchemix/v2/[lineKey]/[account]", { lineKey: "eth-alusd-v2", account: W }],
  ["asymmetry/[collateralType]/[troveId]", { collateralType: "ysyBOLD", troveId: "12" }],
  ["asymmetry/stability-pool/[collateralType]/[wallet]", { collateralType: "ysyBOLD", wallet: W }],
  ["balancer-v3/[wallet]", { wallet: W }],
  ["balancer-v3/position/[pool]/[wallet]", { pool: V, wallet: W }],
  ["compound-v2/[wallet]", { wallet: W }],
  ["compound-v3/[market]/[wallet]", { market: "usdc", wallet: W }],
  ["cow/[wallet]/(views)", { wallet: W }],
  ["dolomite/[owner]/[accountNumber]", { owner: W, accountNumber: "0" }],
  ["ebisu/[collateralType]/[troveId]", { collateralType: "sUSDe", troveId: "12" }],
  ["ebisu/stability-pool/[collateralType]/[wallet]", { collateralType: "sUSDe", wallet: W }],
  ["fluid/[nft]", { nft: "12" }],
  ["frankencoin/[position]", { position: W }],
  ["fx/[position]", { position: "wsteth-12" }],
  ["lido-lend/[positionId]", { positionId: `${LEND}-${W}` }],
  ["lido/[wallet]", { wallet: W }],
  ["liquity-v1/[wallet]", { wallet: W }],
  ["liquity-v1/stability-pool/[wallet]", { wallet: W }],
  ["liquity-v1/staking/[wallet]", { wallet: W }],
  ["liquity-v2/redeemer/[address]", { address: W }],
  ["liquity-v2/stability-pool/[collateralType]/[wallet]", { collateralType: "WETH", wallet: W }],
  ["liquity-v2/trove/[collateralType]/[troveId]", { collateralType: "WETH", troveId: "12" }],
  ["llamalend/[controller]/[user]", { controller: V, user: W }],
  ["makerdao/[vault]", { vault: "12" }],
  ["maple/[wallet]", { wallet: W }],
  ["moonwell/[wallet]", { wallet: W }],
  ["morpho/[positionId]", { positionId: `${LEND}-${W}` }],
  ["morpho/vaults/[vault]", { vault: V }],
  ["morpho/vaults/[vault]/[holder]", { vault: V, holder: W }],
  ["pendle/[wallet]", { wallet: W }],
  ["pendle/[wallet]/[market]", { wallet: W, market: V }],
  ["pwn/[wallet]", { wallet: W }],
  ["sky-savings/[holder]", { holder: W }],
  // Its name lookup is a read too.
  ["sky-savings/[holder]", { holder: "someone.eth" }],
  ["spark/[wallet]", { wallet: W }],
  ["uniswap-v3/[wallet]", { wallet: W }],
  ["uniswap-v3/position/[id]", { id: "12" }],
  ["uniswap-v4/[wallet]", { wallet: W }],
  ["uniswap-v4/position/[id]", { id: "12" }],
  ["vaults/sbold/[holder]", { holder: W }],
  ["yearn/vaults/[vault]", { vault: V }],
  ["yearn/vaults/[vault]/[holder]", { vault: V, holder: W }],
];

const run = (status) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
        "--tsconfig",
        "tsconfig.json",
        "scripts/test/position-reads-failed.render.mjs",
        String(status),
        JSON.stringify(PAGES),
      ],
      { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 24 },
    )
      .split("\n")
      .at(-1),
  );

test("the list holds every Ethereum position route", () => {
  // A vault here is a market, not a position.
  const routes = globSync("app/(app)/ethereum/**/page.tsx", { cwd: REPO })
    .map((f) => path.dirname(path.relative("app/(app)/ethereum", f)))
    // A position's page ends in its name; the pages of a market, an asset, a map or an event are others.
    .filter((r) => /\]$|\]\/\(views\)$/.test(r) && !/(^|\/)(markets|assets|map|ilks|pools|event)\/\[/.test(r))
    .filter((r) => !/^(ipor-fusion|aave-v3|fluid)\/vaults\/\[vault\]$/.test(r));
  assert.deepEqual(routes.filter((r) => !PAGES.some(([p]) => p === r)).sort(), []);
});

test("no page answers 'not found' where every read failed", () => {
  const out = run(500);
  assert.equal(out.length, PAGES.length);
  assert.deepEqual(
    out.filter(([, did]) => did === "not found"),
    [],
  );
  // The other answer is the page's error state (app/(app)/error.tsx).
  const threw = out.filter(([, did]) => did !== "page");
  for (const [route, did] of threw) assert.match(did, /^threw: (lido-lend|sky-savings) \/\S+: 500 *$/, route);
});

test("a backend that answered with no such position is still 'not found'", () => {
  const gone = new Set(
    run(404)
      .filter(([, did]) => did === "not found")
      .map(([r]) => r),
  );
  for (const r of [
    "alchemix/[lineKey]/[tokenId]",
    "alchemix/transmuter/[lineKey]/[nftId]",
    "alchemix/v2/[lineKey]/[account]",
    "sky-savings/[holder]",
    "uniswap-v3/position/[id]",
  ])
    assert.ok(gone.has(r), r);
});
