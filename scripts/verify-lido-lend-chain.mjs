// ============================================================================
// VERIFY: Lido Lend chain assumptions behind the explorer
// ============================================================================
//
// Read-only. Lido Lend is Lido's fork of Morpho Blue; this is the sibling of
// verify-morpho-chain.mjs, checking what the explorer states against mainnet:
//
//   1. Market identity — idToMarketParams(id) reproduces the id under
//      keccak256(abi.encode(params)), and the params are the ones
//      lib/lido-lend/deployment.ts names (WETH, wstETH, WstEthRateOracle,
//      IrmRouter, LLTV 98%). The core names the market's controller, the one
//      the explorer reads.
//   2. Oracle scale — price() is wstETH.getStETHByWstETH(1e36): one wstETH in
//      ETH at stETH's share rate, scaled 1e36 (both tokens have 18 decimals).
//   3. Market state — at the index's state block, market(id) equals the
//      totals the index serves; lastUpdate <= head, fee <= 25%, borrow <= supply.
//   4. Rates — the IrmRouter's borrowRateView equals the AdaptiveCurveIrm's
//      for the same market (the router routes there); APR inside the cap.
//   5. Each open position against the index, at the index's state block:
//      collateral, borrow shares, supply shares and vault shares wei-exact; the
//      controller's positionOf split (active + activating + dust) sums to the
//      core's collateral, and equals the index's split as of the last log;
//      the index's split now equals what the borrower's next sync would
//      record (a matured lot active); its debtAssets equals toAssetsUp over the accrued
//      totals; every open borrower is healthy by the _isHealthy replica over
//      ALL collateral; borrow capacity from active collateral is 0 below
//      minActivationAmount, as the card states it.
//
// Calls: every read is one Multicall3 eth_call; the script counts the JSON-RPC
// requests it sends and prints the count. About 5 in all.
//
// Run:  node scripts/verify-lido-lend-chain.mjs
// Env:  .env.local — ALCHEMY_URL (chain), RAILS_API_URL + API_BEARER_TOKEN
//       (the index; without them the position checks are skipped, with a reason)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createPublicClient, http, parseAbi, keccak256, encodeAbiParameters } from "viem";
import { mainnet } from "viem/chains";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(join(root, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
if (!env.ALCHEMY_URL) throw new Error("ALCHEMY_URL missing from .env.local");

// lib/lido-lend/deployment.ts (docs.lido.fi/lend/deployed-contracts).
const CORE = "0x026a770badc7126c7252ef8d407e5b9c56147491";
const MARKET = {
  id: "0xe4af8961b4e5a779b85d8c461be1007e4b78a7933976e0a5f23121682020de29",
  loan: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  collateral: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0",
  oracle: "0x20a078f9940dc05c46de4153d1bcbd54d2b5b151",
  irm: "0x81b7cc9523b30429110282d90db2fa90ff443d91",
  adaptiveCurveIrm: "0xf6f1565f4fd3d29e6bdab86764a50bcde381422f",
  lltv: 980000000000000000n,
  controller: "0xcf1b266d320ca9c0d4e13ef2c46465962f040e88",
  vault: "0xd8765fa896be3d30a49b9a7d95453e34e2c7a056",
};
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
/** The calls this script may make. */
const BUDGET = 55;

let rpc = 0;
const client = createPublicClient({
  chain: mainnet,
  transport: http(env.ALCHEMY_URL, {
    retryCount: 3,
    retryDelay: 1_000,
    onFetchRequest: () => {
      rpc++;
      if (rpc > BUDGET) throw new Error(`call budget of ${BUDGET} spent`);
    },
  }),
});
const mc = (contracts, blockNumber) =>
  client.multicall({ contracts, allowFailure: true, batchSize: 0, multicallAddress: MULTICALL3, blockNumber });

const coreAbi = parseAbi([
  "function idToMarketParams(bytes32 id) view returns (address loanToken, address collateralToken, address oracle, address irm, uint256 lltv)",
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
  "function position(bytes32 id, address user) view returns (uint256 supplyShares, uint128 borrowShares, uint128 collateral)",
  "function marketController(bytes32 id) view returns (address)",
]);
const oracleAbi = parseAbi(["function price() view returns (uint256)"]);
const wstethAbi = parseAbi(["function getStETHByWstETH(uint256) view returns (uint256)"]);
const mc3Abi = parseAbi([
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);
const irmAbi = parseAbi([
  "function borrowRateView((address loanToken, address collateralToken, address oracle, address irm, uint256 lltv) marketParams, (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee) market) view returns (uint256)",
]);
const controllerAbi = parseAbi([
  "struct BorrowerPosition { uint256 active; uint256 activating; uint256 dust; uint256 unlockTime; uint256 flagCount; bool banned; uint256 debtAssets; uint256 settlementLtv; bool isNextToSettle; uint256 personalSliceAssets; uint256 queueRootSliceAssets; }",
  "struct CollateralActivationConfig { uint40 minActivationDelay; uint40 maxActivationDelay; uint128 maxDelayInflow; uint128 minDepositAmount; uint40 activatingLockDuration; uint128 minActivationAmount; uint40 maxGuardiansQuorumDelay; uint40 delayPerStrike; uint40 delayPerSuspect; }",
  "function positionOf(address borrower) view returns (BorrowerPosition)",
  "function collateralActivationConfig() view returns (CollateralActivationConfig)",
]);
const erc20Abi = parseAbi(["function balanceOf(address) view returns (uint256)"]);

const WAD = 10n ** 18n;
const ORACLE_SCALE = 10n ** 36n;
const VIRTUAL_ASSETS = 1n;
const VIRTUAL_SHARES = 1_000_000n;
const MAX_FEE = WAD / 4n;
const YEAR = 31_536_000;
/** lend-irm's cap on the AdaptiveCurveIrm borrow rate: 4.47% a year. */
const MAX_APR = 0.0447;

const toAssetsUp = (s, a, t) => (s * (a + VIRTUAL_ASSETS) + (t + VIRTUAL_SHARES) - 1n) / (t + VIRTUAL_SHARES);
const wMulDown = (x, y) => (x * y) / WAD;
const wTaylor = (x, n) => {
  const first = x * n;
  const second = (first * first) / (2n * WAD);
  return first + second + (second * first) / (3n * WAD);
};

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  ok ? pass++ : fail++;
};
// A failed read in one line: viem's short message.
const errText = (e) => String(e?.shortMessage ?? e?.message ?? e);
const ok = (r, what) => {
  if (r.status !== "success") throw new Error(`${what} failed: ${errText(r.error)}`);
  return r.result;
};
const big = (v) => BigInt(String(v ?? "0").split(".")[0] || "0");
const fmt = (x) => (Number(x) / 1e18).toFixed(6);

// The run, wrapped: a read that throws prints its short message and exits 1.
async function main() {
  // ── 1–4: identity, oracle, market, rates at head ──
  console.log(`Lido Lend core ${CORE}, market ${MARKET.id}`);
  const head = await mc([
    { address: MULTICALL3, abi: mc3Abi, functionName: "getBlockNumber" },
    { address: MULTICALL3, abi: mc3Abi, functionName: "getCurrentBlockTimestamp" },
    { address: CORE, abi: coreAbi, functionName: "idToMarketParams", args: [MARKET.id] },
    { address: CORE, abi: coreAbi, functionName: "market", args: [MARKET.id] },
    { address: CORE, abi: coreAbi, functionName: "marketController", args: [MARKET.id] },
    { address: MARKET.oracle, abi: oracleAbi, functionName: "price" },
    { address: MARKET.collateral, abi: wstethAbi, functionName: "getStETHByWstETH", args: [ORACLE_SCALE] },
    { address: MARKET.controller, abi: controllerAbi, functionName: "collateralActivationConfig" },
  ]);
  const headBlock = ok(head[0], "getBlockNumber");
  const now = ok(head[1], "getCurrentBlockTimestamp");
  const params = ok(head[2], "idToMarketParams");
  const mkt = ok(head[3], "market");
  const price = ok(head[5], "price");
  const minActivation = ok(head[7], "collateralActivationConfig").minActivationAmount;
  console.log(`head block ${headBlock}`);

  const [loanToken, collateralToken, oracle, irm, lltv] = params;
  const id = keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, { type: "uint256" }],
      [loanToken, collateralToken, oracle, irm, lltv],
    ),
  );
  check("market id == keccak256(abi.encode(params))", id.toLowerCase() === MARKET.id);
  check(
    "params are the deployment's (WETH, wstETH, WstEthRateOracle, IrmRouter, 98%)",
    loanToken.toLowerCase() === MARKET.loan &&
      collateralToken.toLowerCase() === MARKET.collateral &&
      oracle.toLowerCase() === MARKET.oracle &&
      irm.toLowerCase() === MARKET.irm &&
      lltv === MARKET.lltv,
  );
  check(
    "core names the controller the explorer reads",
    head[4].status === "success" && head[4].result.toLowerCase() === MARKET.controller,
    head[4].status === "success" ? head[4].result : "marketController failed",
  );
  const stEth = ok(head[6], "getStETHByWstETH");
  check(
    "oracle price == wstETH.getStETHByWstETH(1e36), 1 wstETH in (1, 1.6) WETH",
    price === stEth && price > ORACLE_SCALE && price < (ORACLE_SCALE * 16n) / 10n,
    `1 wstETH = ${(Number(price) / 1e36).toFixed(6)} WETH`,
  );
  const [tsa, tss, tba, tbs, lastUpdate, fee] = mkt;
  check(
    "market slots sane (lastUpdate <= head, fee <= 25%, borrow <= supply)",
    lastUpdate <= now && fee <= MAX_FEE && tba <= tsa,
    `fee=${Number(fee) / 1e18}, dt=${now - lastUpdate}s`,
  );
  console.log(`      minActivationAmount ${fmt(minActivation)} wstETH`);

  const mp = { loanToken, collateralToken, oracle, irm, lltv };
  const ms = {
    totalSupplyAssets: tsa,
    totalSupplyShares: tss,
    totalBorrowAssets: tba,
    totalBorrowShares: tbs,
    lastUpdate,
    fee,
  };
  const rates = await mc(
    [
      { address: MARKET.irm, abi: irmAbi, functionName: "borrowRateView", args: [mp, ms] },
      { address: MARKET.adaptiveCurveIrm, abi: irmAbi, functionName: "borrowRateView", args: [mp, ms] },
    ],
    headBlock,
  );
  const rate = ok(rates[0], "IrmRouter.borrowRateView");
  const apr = (Number(rate) / 1e18) * YEAR;
  check(
    "IrmRouter rate == AdaptiveCurveIrm rate for the market",
    rates[1].status === "success" && rates[1].result === rate,
    rates[1].status === "success" ? `${rate} / ${rates[1].result}` : "AdaptiveCurveIrm read failed",
  );
  check(
    "borrow APR in (0, 4.47%]",
    rate > 0n && apr <= MAX_APR + 1e-9,
    `APR=${(apr * 100).toFixed(3)}%, APY=${(Math.expm1(apr) * 100).toFixed(3)}%`,
  );
  const util = tsa > 0n ? Number(tba) / Number(tsa) : 0;
  check("utilization in [0, 1]", util >= 0 && util <= 1, `util=${(util * 100).toFixed(1)}%`);

  // ── 5: each open position against the index ──
  async function indexRows() {
    if (!env.RAILS_API_URL || !env.API_BEARER_TOKEN) return null;
    const res = await fetch(
      `${env.RAILS_API_URL}/api/lido-lend/positions?market=${MARKET.id.slice(2)}&status=open&limit=500`,
      { headers: { Authorization: `Bearer ${env.API_BEARER_TOKEN}` } },
    );
    if (!res.ok) throw new Error(`index answered ${res.status}`);
    return (await res.json()).rows ?? [];
  }
  const rows = await indexRows();
  if (!rows) {
    console.log("\n(no RAILS_API_URL / API_BEARER_TOKEN — the position checks are skipped)");
  } else {
    // The index states its figures at one block; the chain is read there too,
    // so the comparison is exact.
    const at = big(rows[0]?.state_block);
    console.log(`\n== ${rows.length} open positions, at the index's state block ${at} ==`);
    const owners = [...new Set(rows.map((r) => r.owner.toLowerCase()))];
    const borrowers = owners.filter((o) => rows.some((r) => r.owner.toLowerCase() === o && r.side === "borrow"));
    const holders = owners.filter((o) => rows.some((r) => r.owner.toLowerCase() === o && r.side === "vault"));
    const res = await mc(
      [
        { address: CORE, abi: coreAbi, functionName: "market", args: [MARKET.id] },
        ...owners.map((o) => ({ address: CORE, abi: coreAbi, functionName: "position", args: [MARKET.id, o] })),
        ...borrowers.map((o) => ({
          address: MARKET.controller,
          abi: controllerAbi,
          functionName: "positionOf",
          args: [o],
        })),
        ...holders.map((o) => ({ address: MARKET.vault, abi: erc20Abi, functionName: "balanceOf", args: [o] })),
      ],
      at,
    );
    const [aTsa, aTss, aTba, aTbs, aLast, aFee] = ok(res[0], "market at the state block");
    const r0 = rows[0];
    check(
      "market totals == the index's (wei-exact)",
      aTsa === big(r0.total_supply_assets) &&
        aTss === big(r0.total_supply_shares) &&
        aTba === big(r0.total_borrow_assets) &&
        aTbs === big(r0.total_borrow_shares),
    );
    // The rate at the state block, for the controller's accrued debt.
    const atRead = await mc(
      [
        {
          address: MARKET.irm,
          abi: irmAbi,
          functionName: "borrowRateView",
          args: [
            mp,
            {
              totalSupplyAssets: aTsa,
              totalSupplyShares: aTss,
              totalBorrowAssets: aTba,
              totalBorrowShares: aTbs,
              lastUpdate: aLast,
              fee: aFee,
            },
          ],
        },
        { address: MULTICALL3, abi: mc3Abi, functionName: "getCurrentBlockTimestamp" },
        { address: MARKET.oracle, abi: oracleAbi, functionName: "price" },
      ],
      at,
    );
    const atRate = ok(atRead[0], "borrowRateView at the state block");
    const atTs = ok(atRead[1], "the state block's timestamp");
    const pos = new Map(owners.map((o, i) => [o, ok(res[1 + i], `position ${o}`)]));
    const ctl = new Map(borrowers.map((o, i) => [o, res[1 + owners.length + i]]));
    const vsh = new Map(holders.map((o, i) => [o, res[1 + owners.length + borrowers.length + i]]));
    const atPrice = ok(atRead[2], "price at the state block");
    let healthy = 0;
    for (const r of rows) {
      const o = r.owner.toLowerCase();
      const [ssh, bsh, coll] = pos.get(o);
      const tag = `${r.side} ${o.slice(0, 10)}…`;
      if (r.side === "borrow") {
        check(`${tag} collateral == coll_raw`, coll === big(r.coll_raw), `${fmt(coll)} wstETH`);
        check(`${tag} borrow shares == bsh_raw`, bsh === big(r.bsh_raw));
        const c = ctl.get(o);
        if (c.status !== "success") {
          check(`${tag} controller positionOf answers`, false, errText(c.error));
          continue;
        }
        const b = c.result;
        check(
          `${tag} split sums to the core's collateral`,
          b.active + b.activating + b.dust === coll,
          `active ${fmt(b.active)}, activating ${fmt(b.activating)}, dust ${fmt(b.dust)}`,
        );
        // The split, from the same read. The controller matures a lot only at
        // the borrower's next action, so positionOf holds the stored buckets:
        // they match the index's split as of the last log. The index's split
        // now counts a lot past its unlock time as active unless something
        // holds it. Where the index says matured, the next sync moves the whole
        // lot to active, and positionOf must allow it (past its unlock time, no
        // ban, no strikes); elsewhere the split now is the stored one.
        const act = r.activation;
        if (act) {
          const asOf = act.as_of_last_log ?? {};
          check(
            `${tag} positionOf split == the index's as of the last log`,
            b.activating === big(asOf.activating_raw) &&
              b.active === big(asOf.active_raw) &&
              b.dust === big(act.dust_raw),
            `activating ${fmt(b.activating)} / ${fmt(big(asOf.activating_raw))}`,
          );
          const nowSec = BigInt(Math.floor(Date.now() / 1000));
          const matures = act.state === "matured";
          if (matures)
            check(
              `${tag} a matured lot is one positionOf lets mature`,
              b.activating > 0n && b.unlockTime > 0n && nowSec >= b.unlockTime && !b.banned && b.flagCount === 0n,
              `unlockTime ${b.unlockTime}, banned ${b.banned}, flags ${b.flagCount}`,
            );
          const want = matures
            ? { active: b.active + b.activating, activating: 0n }
            : { active: b.active, activating: b.activating };
          check(
            `${tag} split now == what the next sync would record${matures ? " (matured lot)" : ""}`,
            want.active === big(act.active_raw) && want.activating === big(act.activating_raw),
            `active ${fmt(want.active)} / ${fmt(big(act.active_raw))}`,
          );
        }
        // positionOf's debt is accrued to the block: interest over the gap
        // since lastUpdate, at the state block's rate.
        const tbaAccrued = aTba + wMulDown(aTba, wTaylor(atRate, atTs - aLast));
        const debt = b.debtAssets;
        check(
          `${tag} controller debtAssets == toAssetsUp(shares, accrued totals)`,
          debt === toAssetsUp(bsh, tbaAccrued, aTbs),
          `${fmt(debt)} WETH`,
        );
        if (bsh > 0n) {
          const maxBorrow = wMulDown((coll * atPrice) / ORACLE_SCALE, MARKET.lltv);
          const isHealthy = maxBorrow >= debt;
          if (isHealthy) healthy++;
          check(
            `${tag} healthy over all collateral (_isHealthy replica)`,
            isHealthy,
            `LTV ${((Number(debt) / Number((coll * atPrice) / ORACLE_SCALE)) * 100).toFixed(2)}%`,
          );
          const cap = b.active < minActivation ? 0n : wMulDown((b.active * atPrice) / ORACLE_SCALE, MARKET.lltv);
          console.log(
            `      borrow capacity from active collateral ${fmt(cap)} WETH${b.active < minActivation ? " (under minActivationAmount)" : ""}`,
          );
        }
      } else if (r.side === "lend") {
        check(`${tag} supply shares == ssh_raw`, ssh === big(r.ssh_raw));
      } else if (r.side === "vault") {
        const v = vsh.get(o);
        check(
          `${tag} vault shares == vsh_raw`,
          v.status === "success" && v.result === big(r.vsh_raw),
          v.status === "success" ? fmt(v.result) : `balanceOf failed: ${errText(v.error)}`,
        );
      }
    }
    console.log(`      ${healthy} open borrowers healthy`);
  }

  console.log(`\n${"-".repeat(60)}\nRPC calls: ${rpc} of ${BUDGET}`);
  console.log(`${pass} PASS, ${fail} FAIL`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(`FAIL  ${errText(e)}`);
  process.exit(1);
});
