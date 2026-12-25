// Live Compound V3 (Comet) account state — the chain detail reader.
// ----------------------------------------------------------------------------
// Comet has no aggregate account getter (no getUserAccountData analog), so the
// read assembles an account from the market's own parts: the signed base
// (balanceOf / borrowBalanceOf, interest included), each enumerated collateral
// asset's balance + configured oracle price + collateral factors
// (getAssetInfo), the contract's OWN account verdicts (isBorrowCollateralized /
// isLiquidatable), and the market economics (utilization → supply/borrow rate).
// Every assumption is verified on-chain by scripts/verify-compound-v3-chain.mjs.
//
// The unit is the MARKET's, not the dollar. Each Comet prices its base and all
// its collateral against one numeraire, stated per market in the catalog from
// the base feed's own `description()` — so the derived aggregates here are in
// the market's quote unit and are never summed across markets that disagree.
//
// Reads N markets at once, and the single-market call is the N = 1 case rather
// than a second code path. That matters because Base's front door is a WALLET
// rather than a (market, wallet) pair: Comet enumerates no accounts and Base's
// history is not indexed here, but a wallet's whole standing across a
// deployment is just its standing in every market of a roster that is already
// written down — three batched calls, whatever the roster's size. The
// arithmetic is identical either way, which is the point of one path.
//
// SERVER-ONLY.

import { parseAbi, getAddress, type ContractFunctionParameters, type PublicClient } from "viem";
import { chainClient } from "./rpc";
import { COMPOUND_DEPLOYMENT, type CometDeployment, type CometMarket } from "@/lib/compound/asset-catalog";
import { resolveErc20Meta } from "./erc20-meta";
import type { CompoundChainCollateral, CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import type { CompoundWalletChainResponse } from "@/lib/api/fetch-compound-wallet";
import { withServerHead } from "@/lib/sources/api/lender-position-head";
import { ARBITRUM_CHAIN_ID, BASE_CHAIN_ID, MAINNET_CHAIN_ID } from "@/lib/shared/chains";

/** rails-server's name for a Comet deployment, by chain. */
const SERVER_DEPLOYMENT: Record<number, string> = {
  [MAINNET_CHAIN_ID]: "ethereum",
  [BASE_CHAIN_ID]: "base",
  [ARBITRUM_CHAIN_ID]: "arbitrum",
};

const COMET_ABI = parseAbi([
  "function baseTokenPriceFeed() view returns (address)",
  "function baseBorrowMin() view returns (uint104)",
  "function numAssets() view returns (uint8)",
  "function getAssetInfo(uint8 i) view returns ((uint8 offset, address asset, address priceFeed, uint64 scale, uint64 borrowCollateralFactor, uint64 liquidateCollateralFactor, uint64 liquidationFactor, uint128 supplyCap))",
  "function getPrice(address priceFeed) view returns (uint256)",
  "function getUtilization() view returns (uint256)",
  "function getSupplyRate(uint256 utilization) view returns (uint64)",
  "function getBorrowRate(uint256 utilization) view returns (uint64)",
  "function balanceOf(address account) view returns (uint256)",
  "function borrowBalanceOf(address account) view returns (uint256)",
  "function collateralBalanceOf(address account, address asset) view returns (uint128)",
  "function isBorrowCollateralized(address account) view returns (bool)",
  "function isLiquidatable(address account) view returns (bool)",
]);

interface AssetInfo {
  offset: number;
  asset: string;
  priceFeed: string;
  scale: bigint;
  borrowCollateralFactor: bigint;
  liquidateCollateralFactor: bigint;
  liquidationFactor: bigint;
  supplyCap: bigint;
}

const FACTOR = 1e18; // Comet factors + utilization/rates are 1e18-scaled
const PRICE = 1e8; // getPrice returns 8-decimal values in the market's quote unit
const SECONDS_PER_YEAR = 31_536_000;
const ZERO = BigInt(0);

/** Per-market slots in the account phase — the stride the result is read at. */
const PER_ACCOUNT = 8;

function stub(wallet: string, m: CometMarket): CompoundMarketChainResponse {
  return {
    wallet,
    market: m.key,
    comet: m.comet,
    blockNumber: 0,
    baseSymbol: m.baseSymbol,
    baseDecimals: m.baseDecimals,
    quoteUnit: m.quoteUnit,
    supplyBalanceRaw: "0",
    borrowBalanceRaw: "0",
    basePrice: 0,
    collateral: [],
    borrowCapacity: 0,
    liquidationCapacity: 0,
    debtValue: 0,
    healthFactor: null,
    isBorrowCollateralized: true,
    isLiquidatable: false,
    utilization: 0,
    supplyApr: 0,
    borrowApr: 0,
    baseBorrowMin: 0,
    chainStale: true,
  };
}

/**
 * Read one account's live Comet position in EACH of `markets`, at one head
 * block, in three batched calls regardless of how many markets there are.
 *
 * Throws on RPC failure — the callers decide what a failure means (a
 * single-market read falls back to its event-derived numbers; a wallet sweep
 * must not return a short list, because a partial sweep and an empty wallet
 * look identical).
 */
async function loadCompoundPositions(
  wallet: `0x${string}`,
  markets: CometMarket[],
  deployment: CometDeployment,
  pinnedBlock?: number,
  reader?: PublicClient,
): Promise<{ blockNumber: number; positions: CompoundMarketChainResponse[]; ethUsd: number | null }> {
  const client = reader ?? chainClient(deployment.chainId);
  // Heterogeneous multicalls: type the entries as the generic viem contract
  // parameters (the per-call return types are asserted at the result casts).
  const at = (comet: string, functionName: string, args: readonly unknown[] = []): ContractFunctionParameters =>
    ({ address: comet as `0x${string}`, abi: COMET_ABI, functionName, args }) as ContractFunctionParameters;

  // The head block is taken FIRST and every call below is pinned to it, rather
  // than read alongside them. On a 2-second chain the difference is not
  // theoretical: an unpinned batch can answer at a later block than the one the
  // response names, and then the receipt's "re-run this call at block N" does
  // not reproduce the figure it is a receipt for. One extra round trip buys a
  // block that is a fact about the answer rather than a label on it.
  const blockNumber = pinnedBlock ?? Number(await client.getBlockNumber());
  const atBlock = { blockNumber: BigInt(blockNumber) };

  // Phase 1 — every market's account slots, verdicts, asset count, base feed
  // and utilization, in one multicall.
  const p1 = (await client.multicall({
    allowFailure: false,
    ...atBlock,
    contracts: markets.flatMap((m) => [
      at(m.comet, "balanceOf", [wallet]),
      at(m.comet, "borrowBalanceOf", [wallet]),
      at(m.comet, "isBorrowCollateralized", [wallet]),
      at(m.comet, "isLiquidatable", [wallet]),
      at(m.comet, "numAssets"),
      at(m.comet, "baseTokenPriceFeed"),
      at(m.comet, "baseBorrowMin"),
      at(m.comet, "getUtilization"),
    ]),
  })) as unknown[];

  const numAssets = markets.map((_, i) => Number(p1[i * PER_ACCOUNT + 4] as number));
  const baseFeed = markets.map((_, i) => p1[i * PER_ACCOUNT + 5] as string);
  const utilization = markets.map((_, i) => p1[i * PER_ACCOUNT + 7] as bigint);

  // Phase 2 — every market's collateral roster (getAssetInfo per slot).
  const off2: number[] = [];
  const c2: ContractFunctionParameters[] = [];
  markets.forEach((m, i) => {
    off2[i] = c2.length;
    for (let a = 0; a < numAssets[i]; a++) c2.push(at(m.comet, "getAssetInfo", [a]));
  });
  const p2 = (await client.multicall({ allowFailure: false, ...atBlock, contracts: c2 })) as unknown[];
  const infos: AssetInfo[][] = markets.map((_, i) =>
    Array.from({ length: numAssets[i] }, (_, a) => p2[off2[i] + a] as AssetInfo),
  );

  // Phase 3 — per market: the account's balance in each collateral asset and
  // that asset's configured price, then the base price and the two
  // utilization-dependent rates.
  const off3: number[] = [];
  const c3: ContractFunctionParameters[] = [];
  markets.forEach((m, i) => {
    off3[i] = c3.length;
    for (const a of infos[i]) {
      c3.push(at(m.comet, "collateralBalanceOf", [wallet, a.asset]), at(m.comet, "getPrice", [a.priceFeed]));
    }
    c3.push(
      at(m.comet, "getPrice", [baseFeed[i]]),
      at(m.comet, "getSupplyRate", [utilization[i]]),
      at(m.comet, "getBorrowRate", [utilization[i]]),
    );
  });
  const p3 = (await client.multicall({ allowFailure: false, ...atBlock, contracts: c3 })) as unknown[];

  // Name the held collateral tokens across every market in one cached call.
  const held = markets.map((_, i) =>
    infos[i]
      .map((info, a) => ({
        info,
        balance: p3[off3[i] + a * 2] as bigint,
        price: Number(p3[off3[i] + a * 2 + 1] as bigint) / PRICE,
      }))
      .filter((h) => h.balance > ZERO),
  );
  const metas = await resolveErc20Meta(
    held.flat().map((h) => h.info.asset.toLowerCase()),
    deployment.chainId,
  );

  const positions = markets.map((m, i) => {
    const b = i * PER_ACCOUNT;
    const supply = p1[b] as bigint;
    const borrow = p1[b + 1] as bigint;
    const tail = off3[i] + infos[i].length * 2;
    const basePrice = Number(p3[tail] as bigint) / PRICE;

    let borrowCapacity = 0;
    let liquidationCapacity = 0;
    const collateral: CompoundChainCollateral[] = held[i].map((h) => {
      const addr = h.info.asset.toLowerCase();
      const meta = metas.get(addr);
      const units = Number(h.balance) / Number(h.info.scale);
      const bcf = Number(h.info.borrowCollateralFactor) / FACTOR;
      const lcf = Number(h.info.liquidateCollateralFactor) / FACTOR;
      borrowCapacity += units * h.price * bcf;
      liquidationCapacity += units * h.price * lcf;
      return {
        address: addr,
        symbol: meta?.symbol ?? `${addr.slice(0, 6)}…${addr.slice(-4)}`,
        // Comet's own asset scale is 10^decimals, so a token whose decimals()
        // did not answer still scales by the market's word, never by 18.
        decimals: meta && !meta.unresolved ? meta.decimals : h.info.scale.toString().length - 1,
        balanceRaw: h.balance.toString(),
        price: h.price,
        borrowCollateralFactor: bcf,
        liquidateCollateralFactor: lcf,
        liquidationFactor: Number(h.info.liquidationFactor) / FACTOR,
      };
    });
    collateral.sort((x, y) => {
      const xv = (Number(x.balanceRaw) / 10 ** x.decimals) * x.price;
      const yv = (Number(y.balanceRaw) / 10 ** y.decimals) * y.price;
      return yv - xv;
    });

    const debtValue = (Number(borrow) / 10 ** m.baseDecimals) * basePrice;

    return {
      wallet: wallet.toLowerCase(),
      market: m.key,
      comet: m.comet,
      blockNumber,
      baseSymbol: m.baseSymbol,
      baseDecimals: m.baseDecimals,
      quoteUnit: m.quoteUnit,
      supplyBalanceRaw: supply.toString(),
      borrowBalanceRaw: borrow.toString(),
      basePrice,
      collateral,
      borrowCapacity,
      liquidationCapacity,
      debtValue,
      healthFactor: borrow > ZERO && debtValue > 0 ? liquidationCapacity / debtValue : null,
      isBorrowCollateralized: p1[b + 2] as boolean,
      isLiquidatable: p1[b + 3] as boolean,
      utilization: Number(utilization[i]) / FACTOR,
      supplyApr: (Number(p3[tail + 1] as bigint) * SECONDS_PER_YEAR) / FACTOR,
      borrowApr: (Number(p3[tail + 2] as bigint) * SECONDS_PER_YEAR) / FACTOR,
      ratePerSecond: { supply: String(p3[tail + 1]), borrow: String(p3[tail + 2]) },
      baseBorrowMin: Number(p1[b + 6] as bigint) / 10 ** m.baseDecimals,
      chainStale: false,
    } satisfies CompoundMarketChainResponse;
  });

  // WETH in dollars, as the stated path reads it: a dollar-quoted Comet's
  // price for the ETH-quoted Comet's base token, from the getPrice reads above.
  let ethUsd: number | null = null;
  const eth = deployment.markets.find((m) => m.quoteUnit === "ETH");
  const usdIdx = markets.findIndex((m) => m.quoteUnit === "USD");
  if (eth && usdIdx >= 0) {
    const a = infos[usdIdx].findIndex((info) => info.asset.toLowerCase() === eth.baseToken.toLowerCase());
    if (a >= 0) {
      const p = Number(p3[off3[usdIdx] + a * 2 + 1] as bigint) / PRICE;
      ethUsd = p > 0 ? p : null;
    }
  }
  return { blockNumber, positions, ethUsd };
}

// ── A roster the deployment states (Arbitrum) ───────────────────────────────
// Where every market carries its base feed and collateral roster
// (CometMarket.collateral), each Comet is read in ONE multicall at the pinned
// block: the account's base and verdicts, the market's base feed, minimum and
// utilization, and per stated asset its `getAssetInfo`, the account's balance
// and the price on the stated feed. `getAssetInfo` and `baseTokenPriceFeed`
// in the same call check the statement; a Comet whose roster or feeds have
// moved since it was written is read the generic way instead, at the same
// block. The two rates, which take the utilization as an argument, follow in
// one multicall across the Comets. The deployment's first dollar-quoted
// Comet's price for the ETH-quoted Comet's base token is WETH in dollars, the
// leg the ETH-quoted Comet's dollar figures convert at (`ethUsd`).

/** Slots before the per-asset triples in a stated-roster multicall. */
const STATED_HEAD = 9;

const statedRoster = (deployment: CometDeployment): boolean =>
  deployment.markets.every((m) => m.collateral != null && m.baseFeed != null);

/** A Comet's multicall, asked once more when the gateway refuses it. */
async function retryOnce<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    return read();
  }
}

async function loadStatedRosterPositions(
  wallet: `0x${string}`,
  deployment: CometDeployment,
  pinnedBlock?: number,
  reader?: PublicClient,
): Promise<{ blockNumber: number; positions: CompoundMarketChainResponse[]; ethUsd: number | null }> {
  const client = reader ?? chainClient(deployment.chainId);
  const at = (comet: string, functionName: string, args: readonly unknown[] = []): ContractFunctionParameters =>
    ({ address: comet as `0x${string}`, abi: COMET_ABI, functionName, args }) as ContractFunctionParameters;
  const blockNumber = pinnedBlock ?? Number(await client.getBlockNumber());
  const atBlock = { blockNumber: BigInt(blockNumber) };

  const reads = await Promise.all(
    deployment.markets.map((m) =>
      retryOnce(
        async () =>
          (await client.multicall({
            allowFailure: false,
            ...atBlock,
            contracts: [
              at(m.comet, "balanceOf", [wallet]),
              at(m.comet, "borrowBalanceOf", [wallet]),
              at(m.comet, "isBorrowCollateralized", [wallet]),
              at(m.comet, "isLiquidatable", [wallet]),
              at(m.comet, "numAssets"),
              at(m.comet, "baseTokenPriceFeed"),
              at(m.comet, "baseBorrowMin"),
              at(m.comet, "getUtilization"),
              at(m.comet, "getPrice", [m.baseFeed]),
              ...(m.collateral ?? []).flatMap((a, i) => [
                at(m.comet, "getAssetInfo", [i]),
                at(m.comet, "collateralBalanceOf", [wallet, a.asset]),
                at(m.comet, "getPrice", [a.priceFeed]),
              ]),
            ],
          })) as unknown[],
      ),
    ),
  );

  // The statement checked against the contract's answers in the same call.
  const drifted = deployment.markets.filter((m, i) => {
    const r = reads[i];
    const roster = m.collateral ?? [];
    if (Number(r[4] as number) !== roster.length) return true;
    if ((r[5] as string).toLowerCase() !== m.baseFeed?.toLowerCase()) return true;
    return roster.some((a, k) => {
      const info = r[STATED_HEAD + k * 3] as AssetInfo;
      return info.asset.toLowerCase() !== a.asset || info.priceFeed.toLowerCase() !== a.priceFeed;
    });
  });
  if (drifted.length > 0) {
    console.warn(
      `Compound V3 stated roster differs from the contract on ${drifted.map((m) => m.key).join(", ")}: reading those Comets' rosters from the chain`,
    );
  }
  const generic =
    drifted.length > 0
      ? await loadCompoundPositions(wallet, drifted, deployment, blockNumber, reader)
      : { positions: [] };

  const utilization = reads.map((r) => r[7] as bigint);
  const rates = (await retryOnce(() =>
    client.multicall({
      allowFailure: false,
      ...atBlock,
      contracts: deployment.markets.flatMap((m, i) => [
        at(m.comet, "getSupplyRate", [utilization[i]]),
        at(m.comet, "getBorrowRate", [utilization[i]]),
      ]),
    }),
  )) as unknown[];

  const positions = deployment.markets.map((m, i): CompoundMarketChainResponse => {
    const fallback = generic.positions.find((p) => p.market === m.key);
    if (fallback) return fallback;
    const r = reads[i];
    const supply = r[0] as bigint;
    const borrow = r[1] as bigint;
    const basePrice = Number(r[8] as bigint) / PRICE;
    let borrowCapacity = 0;
    let liquidationCapacity = 0;
    const collateral: CompoundChainCollateral[] = [];
    (m.collateral ?? []).forEach((a, k) => {
      const info = r[STATED_HEAD + k * 3] as AssetInfo;
      const balance = r[STATED_HEAD + k * 3 + 1] as bigint;
      if (balance <= ZERO) return;
      const price = Number(r[STATED_HEAD + k * 3 + 2] as bigint) / PRICE;
      const units = Number(balance) / Number(info.scale);
      const bcf = Number(info.borrowCollateralFactor) / FACTOR;
      const lcf = Number(info.liquidateCollateralFactor) / FACTOR;
      borrowCapacity += units * price * bcf;
      liquidationCapacity += units * price * lcf;
      collateral.push({
        address: a.asset,
        symbol: a.symbol,
        decimals: a.decimals,
        balanceRaw: balance.toString(),
        price,
        borrowCollateralFactor: bcf,
        liquidateCollateralFactor: lcf,
        liquidationFactor: Number(info.liquidationFactor) / FACTOR,
      });
    });
    collateral.sort((x, y) => {
      const xv = (Number(x.balanceRaw) / 10 ** x.decimals) * x.price;
      const yv = (Number(y.balanceRaw) / 10 ** y.decimals) * y.price;
      return yv - xv;
    });
    const debtValue = (Number(borrow) / 10 ** m.baseDecimals) * basePrice;
    return {
      wallet: wallet.toLowerCase(),
      market: m.key,
      comet: m.comet,
      blockNumber,
      baseSymbol: m.baseSymbol,
      baseDecimals: m.baseDecimals,
      quoteUnit: m.quoteUnit,
      supplyBalanceRaw: supply.toString(),
      borrowBalanceRaw: borrow.toString(),
      basePrice,
      collateral,
      borrowCapacity,
      liquidationCapacity,
      debtValue,
      healthFactor: borrow > ZERO && debtValue > 0 ? liquidationCapacity / debtValue : null,
      isBorrowCollateralized: r[2] as boolean,
      isLiquidatable: r[3] as boolean,
      utilization: Number(utilization[i]) / FACTOR,
      supplyApr: (Number(rates[i * 2] as bigint) * SECONDS_PER_YEAR) / FACTOR,
      borrowApr: (Number(rates[i * 2 + 1] as bigint) * SECONDS_PER_YEAR) / FACTOR,
      ratePerSecond: { supply: String(rates[i * 2]), borrow: String(rates[i * 2 + 1]) },
      baseBorrowMin: Number(r[6] as bigint) / 10 ** m.baseDecimals,
      chainStale: false,
    };
  });

  // WETH in dollars: the first dollar-quoted Comet's price on its stated feed
  // for the ETH-quoted Comet's base token, read in that Comet's multicall.
  let ethUsd: number | null = null;
  const eth = deployment.markets.find((m) => m.quoteUnit === "ETH");
  const usdIdx = deployment.markets.findIndex((m) => m.quoteUnit === "USD");
  if (eth && usdIdx >= 0 && !drifted.includes(deployment.markets[usdIdx])) {
    const k = (deployment.markets[usdIdx].collateral ?? []).findIndex((a) => a.asset === eth.baseToken.toLowerCase());
    if (k >= 0) {
      const p = Number(reads[usdIdx][STATED_HEAD + k * 3 + 2] as bigint) / PRICE;
      ethUsd = p > 0 ? p : null;
    }
  }
  return { blockNumber, positions, ethUsd };
}

/**
 * One account's live position in ONE market.
 *
 * Returns a `chainStale` stub on RPC failure so the caller falls back to its
 * event-derived numbers (the risk surfaces just stay off).
 */
export async function loadCompoundPositionFromChain(
  walletRaw: string,
  marketKey: string,
  deployment: CometDeployment = COMPOUND_DEPLOYMENT,
  /** The client the reads go through (a replay of rails-server's answer, or
   *  one pinned to a block); none asks rails-server first, then the chain. */
  reader?: PublicClient,
): Promise<CompoundMarketChainResponse> {
  // At the head, rails-server's read first (lib/sources/api/lender-position-head.ts).
  if (!reader && SERVER_DEPLOYMENT[deployment.chainId]) {
    const got = await withServerHead(
      { kind: "compound", family: "compound-v3", deployment: SERVER_DEPLOYMENT[deployment.chainId], wallet: walletRaw },
      (client) => loadCompoundPositionFromChain(walletRaw, marketKey, deployment, client),
    ).catch(() => null);
    if (got) return { ...got.answer, head: got.head };
  }
  const wallet = getAddress(walletRaw);
  const m = deployment.markets.find((x) => x.key === marketKey);
  // An unknown slug is a market this deployment has never heard of. Answer with
  // its own key rather than another market's figures.
  if (!m) return stub(wallet.toLowerCase(), { ...deployment.markets[0], key: marketKey });

  try {
    const { positions } = await loadCompoundPositions(wallet, [m], deployment, undefined, reader);
    return positions[0];
  } catch {
    return stub(wallet.toLowerCase(), m);
  }
}

/**
 * Every position one account holds across a whole deployment.
 *
 * This is the Base explorer's front door, and it is exact rather than a sample:
 * every market in the roster is asked, so the smallest position is found as
 * reliably as the largest. A failed read makes the WHOLE sweep stale rather
 * than returning a short list — a partial sweep and an empty wallet look
 * identical on the page, and only one of them is true.
 */
export async function loadCompoundWalletFromChain(
  walletRaw: string,
  deployment: CometDeployment,
  opts: {
    /** Read at this block instead of the head (taken first, as always). */
    blockNumber?: number;
    /** The client the reads go through (a replay of rails-server's answer, or
     *  one pinned to a block); with neither this nor a block, rails-server is
     *  asked first, then the chain. */
    reader?: PublicClient;
  } = {},
): Promise<CompoundWalletChainResponse> {
  if (!opts.reader && opts.blockNumber == null && SERVER_DEPLOYMENT[deployment.chainId]) {
    const got = await withServerHead(
      { kind: "compound", family: "compound-v3", deployment: SERVER_DEPLOYMENT[deployment.chainId], wallet: walletRaw },
      (client) => loadCompoundWalletFromChain(walletRaw, deployment, { reader: client }),
    ).catch(() => null);
    if (got) return { ...got.answer, head: got.head };
  }
  const wallet = getAddress(walletRaw);
  const marketsScanned = deployment.markets.length;
  try {
    const stated = statedRoster(deployment)
      ? await loadStatedRosterPositions(wallet, deployment, opts.blockNumber, opts.reader)
      : null;
    const { blockNumber, positions, ethUsd } =
      stated ?? (await loadCompoundPositions(wallet, deployment.markets, deployment, opts.blockNumber, opts.reader));
    // "Holds something" is any of the three ways a Comet account can be
    // non-empty: lent base, borrowed base, or collateral parked against it.
    // The third stands alone — collateral with no debt is a real position, and
    // one worth seeing, since it is earning nothing where it sits.
    const held = positions.filter(
      (p) => p.supplyBalanceRaw !== "0" || p.borrowBalanceRaw !== "0" || p.collateral.length > 0,
    );
    return {
      wallet: wallet.toLowerCase(),
      blockNumber,
      marketsScanned,
      positionsFound: held.length,
      positions: held,
      chainStale: false,
      ...(ethUsd != null ? { ethUsd } : {}),
    };
  } catch (error) {
    console.error("Compound V3 wallet sweep failed:", error);
    return {
      wallet: wallet.toLowerCase(),
      blockNumber: 0,
      marketsScanned,
      positionsFound: 0,
      positions: [],
      chainStale: true,
    };
  }
}
