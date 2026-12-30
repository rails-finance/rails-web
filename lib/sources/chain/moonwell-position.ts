// Live Moonwell per-account position — the chain detail reader. A Compound v2
// fork cross-collateralises everything through one Comptroller, so ONE read
// covers the whole account: per-market balances (exact mTokens + stored
// borrow), the pool's own exchange rates, the Comptroller's oracle prices and
// live collateral factors, getAssetsIn membership (mint alone does NOT enter a
// market — an un-entered supply backs nothing), and the Comptroller's OWN
// verdict getAccountLiquidity (shortfall > 0 = liquidatable now). The client
// HF replica (capacity ÷ debt) is proven EXACT against the Comptroller's
// truncation order by scripts/verify-moonwell-chain.mjs.
//
// One reader, two deployments (Ethereum and Base — see MoonwellDeployment).
// The arithmetic below is the part that must not diverge between them: exchange
// rate scaling, the oracle's 1e(36 − decimals) convention, and which supplies
// count toward capacity are fork facts, not chain facts, and a second copy of
// them is how two explorers start disagreeing about the same protocol. What
// DOES differ is only where the market roster comes from — written down on
// Ethereum, read from the Comptroller on Base — and that difference is
// resolved before any of this runs.
//
// SERVER-ONLY.

import { parseAbi, getAddress, type ContractFunctionParameters, type PublicClient } from "viem";
import { chainClient } from "./rpc";
import { moonwellApy } from "@/lib/comptroller/apy";
import { resolveMoonwellRoster } from "./moonwell-roster";
import { MOONWELL_DEPLOYMENT, MTOKEN_DECIMALS, type MoonwellDeployment } from "@/lib/moonwell/asset-catalog";
import type { MoonwellChainMarket, MoonwellChainResponse, MoonwellGap } from "@/lib/api/fetch-moonwell-position";
import { withServerHead } from "@/lib/sources/api/lender-position-head";
import { BASE_CHAIN_ID, MAINNET_CHAIN_ID } from "@/lib/shared/chains";

const COMPTROLLER_ABI = parseAbi([
  "function getAssetsIn(address account) view returns (address[])",
  "function getAccountLiquidity(address account) view returns (uint256 err, uint256 liquidity, uint256 shortfall)",
  "function closeFactorMantissa() view returns (uint256)",
  "function liquidationIncentiveMantissa() view returns (uint256)",
  "function markets(address mToken) view returns (bool isListed, uint256 collateralFactorMantissa)",
  "function oracle() view returns (address)",
]);
const MTOKEN_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function borrowBalanceStored(address account) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
  "function borrowRatePerTimestamp() view returns (uint256)",
  "function supplyRatePerTimestamp() view returns (uint256)",
]);
const ORACLE_ABI = parseAbi(["function getUnderlyingPrice(address mToken) view returns (uint256)"]);

const FACTOR = 1e18;
const ZERO = BigInt(0);

type Answer = { status: string; result?: unknown };
/** One call's value, or null where it failed on its own. */
const ok = <T>(r: Answer | undefined): T | null =>
  r?.status === "success" && r.result != null ? (r.result as T) : null;
/** A value the position cannot be stated without. */
const need = <T>(r: Answer | undefined): T => {
  const v = ok<T>(r);
  if (v == null) throw new Error("a call the position rests on failed");
  return v;
};

function stub(wallet: string): MoonwellChainResponse {
  return {
    wallet,
    blockNumber: 0,
    blockTimestamp: 0,
    markets: [],
    liquidityUsd: 0,
    shortfallUsd: 0,
    collateralValueUsd: 0,
    collateralCapacityUsd: 0,
    debtValueUsd: 0,
    healthFactor: null,
    closeFactor: 0,
    liquidationIncentive: 0,
    entered: null,
    chainStale: true,
  };
}

/**
 * Read an account's live Moonwell position straight from chain. Returns a
 * `chainStale` stub on RPC failure so the caller falls back to its
 * event-derived numbers (the risk surfaces just stay off) — or, on a
 * deployment with no index behind it, says plainly that it could not read.
 */
export async function loadMoonwellPositionFromChain(
  walletRaw: string,
  deployment: MoonwellDeployment = MOONWELL_DEPLOYMENT,
  /** The client the reads go through (a replay of rails-server's answer, or
   *  one pinned to a block); none asks rails-server first, then the chain. */
  reader?: PublicClient,
): Promise<MoonwellChainResponse> {
  // At the head, rails-server's read first (lib/sources/api/lender-position-head.ts).
  const serverDeployment =
    deployment.chainId === MAINNET_CHAIN_ID ? "ethereum" : deployment.chainId === BASE_CHAIN_ID ? "base" : null;
  if (!reader && serverDeployment) {
    const got = await withServerHead(
      { kind: "compound", family: "moonwell", deployment: serverDeployment, wallet: walletRaw },
      (client) => loadMoonwellPositionFromChain(walletRaw, deployment, client),
    ).catch(() => null);
    if (got) return { ...got.answer, head: got.head };
  }
  const wallet = getAddress(walletRaw);
  try {
    const roster = await resolveMoonwellRoster(deployment, Date.now(), reader);
    if (!roster) return stub(wallet.toLowerCase());

    const client = reader ?? chainClient(deployment.chainId);
    // Ethereum's roster writes the oracle's address down as a first guess. The
    // Comptroller's oracle() is read in the same batch, and where it names
    // another the prices are asked again of that one. An injected reader
    // answers only for the oracle in force, so it is asked first.
    const oracleRead = deployment.fixed != null;
    const comptroller = deployment.comptroller as `0x${string}`;
    const atC = (functionName: string, args: readonly unknown[] = []): ContractFunctionParameters =>
      ({ address: comptroller, abi: COMPTROLLER_ABI, functionName, args }) as ContractFunctionParameters;
    const atM = (mtoken: string, functionName: string, args: readonly unknown[] = []): ContractFunctionParameters =>
      ({ address: mtoken as `0x${string}`, abi: MTOKEN_ABI, functionName, args }) as ContractFunctionParameters;

    // With the roster in hand every address is known, so the whole account
    // assembles in ONE multicall alongside the head block number — four
    // markets on Ethereum, twenty-one on Base, same single round trip.
    const PER_MARKET = 7;
    const HEAD = 5;
    const pricesFrom = (oracle: string) =>
      roster.markets.map(
        (m) =>
          ({
            address: oracle as `0x${string}`,
            abi: ORACLE_ABI,
            functionName: "getUnderlyingPrice",
            args: [m.mtoken as `0x${string}`],
          }) as ContractFunctionParameters,
      );
    const askOracle = async (): Promise<string | null> =>
      client
        .readContract({ address: comptroller, abi: COMPTROLLER_ABI, functionName: "oracle" })
        .then((a) => a.toLowerCase())
        .catch(() => null);
    const asked = oracleRead && reader ? ((await askOracle()) ?? roster.oracle) : roster.oracle;
    const prices = pricesFrom(asked);
    // The head block itself, not just its number: its timestamp is what a
    // live market note states its elapsed time from (the Polaris pattern,
    // lib/sources/chain/polaris-position.ts).
    const [head, results] = await Promise.all([
      client.getBlock(),
      client.multicall({
        allowFailure: true,
        contracts: [
          atC("getAssetsIn", [wallet]),
          atC("getAccountLiquidity", [wallet]),
          atC("closeFactorMantissa"),
          atC("liquidationIncentiveMantissa"),
          atC("oracle"),
          ...roster.markets.flatMap((m, i) => [
            atM(m.mtoken, "balanceOf", [wallet]),
            atM(m.mtoken, "borrowBalanceStored", [wallet]),
            atM(m.mtoken, "exchangeRateStored"),
            atM(m.mtoken, "borrowRatePerTimestamp"),
            atM(m.mtoken, "supplyRatePerTimestamp"),
            prices[i],
            atC("markets", [m.mtoken]),
          ]),
        ],
      }) as Promise<Answer[]>,
    ]);

    const assetsIn = need<string[]>(results[0]);
    // Moonwell's getAccountLiquidity walks every entered market, one the
    // account holds nothing in included, and returns PRICE_ERROR at the first
    // the oracle answers 0 for (src/Comptroller.sol,
    // getHypotheticalAccountLiquidityInternal). ChainlinkOracle reverts on an
    // answer of 0 or less (src/oracles/ChainlinkOracle.sol), which fails this
    // call and that market's price. Either way the balances stand.
    const walk = ok<readonly [bigint, bigint, bigint]>(results[1]);
    const verdict = walk && walk[0] === ZERO ? walk : null;
    const closeFactor = Number(need<bigint>(results[2])) / FACTOR;
    const liquidationIncentive = Number(need<bigint>(results[3])) / FACTOR;
    const entered = new Set(assetsIn.map((a) => a.toLowerCase()));

    const named = ok<string>(results[4])?.toLowerCase() ?? null;
    const inForce = oracleRead ? (named && BigInt(named) !== ZERO ? named : null) : asked;
    const again =
      inForce != null && inForce !== asked.toLowerCase()
        ? ((await client.multicall({
            allowFailure: true,
            blockNumber: head.number,
            contracts: pricesFrom(inForce),
          })) as Answer[])
        : null;
    // With no address, or no answer at all from the one it names, no price was read.
    const pricesRead = inForce != null && (again == null || again.some((r) => r.status === "success"));
    /** A market's price as the oracle gave it; null where it gave none. */
    const priceOf = (i: number): bigint | null => {
      const raw = !pricesRead ? null : ok<bigint>(again ? again[i] : results[HEAD + i * PER_MARKET + 5]);
      return raw != null && raw > ZERO ? raw : null;
    };

    // Every entered market, held or not: a closed card splits its peaks by
    // membership, and the card states each entered market's factor.
    const enteredMarkets: NonNullable<MoonwellChainResponse["entered"]> = [];
    roster.markets.forEach((m, i) => {
      if (!entered.has(m.mtoken)) return;
      const [, cf] = need<[boolean, bigint]>(results[HEAD + i * PER_MARKET + 6]);
      enteredMarkets.push({
        underlying: m.underlying.toLowerCase(),
        symbol: m.symbol,
        collateralFactor: Number(cf) / FACTOR,
      });
    });

    // A sum is null where a market it counts has no price.
    let collateralValueUsd: number | null = 0;
    let limitUsd: number | null = 0;
    let debtValueUsd: number | null = 0;
    const plus = (sum: number | null, x: number | null) => (sum == null || x == null ? null : sum + x);
    const noPrice: string[] = [];
    const markets: MoonwellChainMarket[] = [];
    roster.markets.forEach((m, i) => {
      const base = HEAD + i * PER_MARKET;
      const [balance, borrow, rateRaw, borrowRate, supplyRate] = results
        .slice(base, base + 5)
        .map((r) => need<bigint>(r));
      const priceRaw = priceOf(i);
      const [, cfMantissa] = need<[boolean, bigint]>(results[base + 6]);
      const isEntered = entered.has(m.mtoken);
      if (priceRaw == null && (isEntered || borrow > ZERO)) noPrice.push(m.symbol);
      if (balance === ZERO && borrow === ZERO) return;

      const exchangeRate = Number(rateRaw) / 10 ** (18 + m.decimals - MTOKEN_DECIMALS);
      const supplyUnderlying = (Number(balance) / 10 ** MTOKEN_DECIMALS) * exchangeRate;
      const borrowUnderlying = Number(borrow) / 10 ** m.decimals;
      const priceUsd = priceRaw != null ? Number(priceRaw) / 10 ** (36 - m.decimals) : null;
      const collateralFactor = Number(cfMantissa) / FACTOR;

      if (isEntered && balance > ZERO) {
        const value = priceUsd != null ? supplyUnderlying * priceUsd : null;
        collateralValueUsd = plus(collateralValueUsd, value);
        limitUsd = plus(limitUsd, value != null ? value * collateralFactor : null);
      }
      if (borrow > ZERO) debtValueUsd = plus(debtValueUsd, priceUsd != null ? borrowUnderlying * priceUsd : null);
      markets.push({
        market: m.key,
        symbol: m.symbol,
        underlying: m.underlying,
        decimals: m.decimals,
        mtokenBalanceRaw: balance.toString(),
        exchangeRate,
        supplyUnderlying,
        borrowBalanceRaw: borrow.toString(),
        borrowUnderlying,
        priceUsd,
        ...(!pricesRead ? { priceUnread: true as const } : {}),
        collateralFactor,
        entered: isEntered,
        supplyApr: supplyRate != null ? moonwellApy(supplyRate) : null,
        borrowApr: borrowRate != null ? moonwellApy(borrowRate) : null,
      });
    });

    const gap: MoonwellGap | null =
      !pricesRead && (entered.size > 0 || noPrice.length > 0)
        ? { kind: "prices-unread" }
        : noPrice.length > 0
          ? { kind: "no-price", symbols: noPrice }
          : verdict == null
            ? { kind: "error" }
            : null;
    const collateralCapacityUsd = gap ? null : limitUsd;

    return {
      wallet: wallet.toLowerCase(),
      blockNumber: Number(head.number),
      blockTimestamp: Number(head.timestamp),
      markets,
      liquidityUsd: verdict ? Number(verdict[1]) / FACTOR : null,
      shortfallUsd: verdict ? Number(verdict[2]) / FACTOR : null,
      collateralValueUsd,
      collateralCapacityUsd,
      debtValueUsd,
      healthFactor:
        collateralCapacityUsd != null && debtValueUsd != null && debtValueUsd > 0
          ? collateralCapacityUsd / debtValueUsd
          : null,
      ...(gap ? { gap } : {}),
      closeFactor,
      liquidationIncentive,
      entered: enteredMarkets,
      chainStale: false,
    };
  } catch (error) {
    // Logged rather than swallowed: on a deployment with no index behind it the
    // stub is the whole page, and a silent stub reads as an empty account.
    console.error("Moonwell position read failed:", error);
    return stub(wallet.toLowerCase());
  }
}
