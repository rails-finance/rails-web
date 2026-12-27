// The Polaris chain reads' call lists (lib/sources/chain/polaris-position.ts
// sends them): the ABI slices, each multicall's contracts in order, and where
// the medianiser-state reads sit in them (ui-jobs 921). No RPC here, so
// scripts/test/polaris-medianiser-state.test.mjs ties the offsets to the
// arrays the reads send.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { parseAbi, getAddress } from "viem";
import { POLARIS_MARKETS, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { boardStateOffsets, positionStateOffsets } from "@/lib/polaris/medianiser-state";

const CDP_MANAGER_ABI = parseAbi([
  "function getCDP(uint256 _id) view returns ((uint256 coll, uint256 debt, uint256 gasCompDeposit, uint256 snapshotTimeWeightedRateSum, uint256 snapshotStableRewardSum, uint256 snapshotBcTokenRewardSum, int256 snapshotMintRedeemDebtSum, uint128 snapshotMintRedeemCollProd, uint64 snapshotRate, uint48 lastTouchTime, uint48 snapshotLastRateUpdateTime, bool isOpen))",
  "function getCDPEntireDebt(uint256 _id) view returns (int256)",
  "function getCDPEntireColl(uint256 _id) view returns (uint256)",
  "function getCDPAccruedInterest(uint256 _id) view returns (uint256)",
  "function getCDPAccruedStables(uint256 _id) view returns (uint256)",
  "function getCDPBcTokenGain(uint256 _id) view returns (uint256)",
  "function getCDPMintRedeemCollChange(uint256 _id) view returns (int256)",
  "function getCDPMintRedeemDebtChange(uint256 _id) view returns (int256)",
  "function getICR(uint256 _id) view returns (uint256)",
  "function getInterestRate() view returns (uint256)",
  "function primaryRate() view returns (uint256)",
  "function secondaryRate() view returns (uint256)",
  "function isDefensiveMode() view returns (bool)",
  "function getReserveToDebtRatio() view returns (uint256)",
  "function MCR() view returns (uint256)",
  "function DEFENSIVE_MODE_MCR() view returns (uint256)",
  "function getTotalColl() view returns (uint256)",
  "function getTotalDebt() view returns (uint256)",
  "function stabilityPool() view returns (address)",
  "function priceFeed() view returns (address)",
]);

const CDP_NFT_ABI = parseAbi(["function ownerOf(uint256 tokenId) view returns (address)"]);

const PRICE_FEED_ABI = parseAbi([
  "function previewPrice() view returns (uint256)",
  "function previewReservePriceInDebt() view returns (uint256)",
]);

const MEDIANISER_ABI = parseAbi([
  "function previewExternalPrice() view returns (uint256)",
  "function askOracle() view returns (bool)",
  "function oracles(uint256) view returns (uint256 stalenessThreshold, address aggregator, uint8 decimals, bool isLive)",
]);

const BONDING_CURVE_ABI = parseAbi(["function currentPrice() view returns (uint256)"]);

const STABILITY_POOL_ABI = parseAbi([
  "function P() view returns (uint256)",
  "function getTotalStableTokenDeposits() view returns (uint256)",
]);

const priceCalls = ({ contracts: { core, markets } }: PolarisDeployment, market: PolarisMarket) => {
  const cfg = markets[market];
  return [
    { address: getAddress(cfg.priceFeed), abi: PRICE_FEED_ABI, functionName: "previewPrice" },
    { address: getAddress(cfg.priceFeed), abi: PRICE_FEED_ABI, functionName: "previewReservePriceInDebt" },
    { address: getAddress(core.bondingCurve), abi: BONDING_CURVE_ABI, functionName: "currentPrice" },
    { address: getAddress(core.ethUsdMedianiser), abi: MEDIANISER_ABI, functionName: "previewExternalPrice" },
    { address: getAddress(core.xauUsdMedianiser), abi: MEDIANISER_ABI, functionName: "previewExternalPrice" },
  ] as const;
};

/** How many of a medianiser's oracles are flagged live (ui-jobs 921): askOracle()
 *  and the three slots' isLive, appended to the multicall that reads its
 *  price. lib/polaris/medianiser-state.ts decodes them. */
const stateCalls = (medianiser: string) =>
  [
    { address: getAddress(medianiser), abi: MEDIANISER_ABI, functionName: "askOracle" },
    ...[0, 1, 2].map((i) => ({
      address: getAddress(medianiser),
      abi: MEDIANISER_ABI,
      functionName: "oracles" as const,
      args: [BigInt(i)] as const,
    })),
  ] as const;

/** The cdpManager getters read for one CDP, in call order. */
export const CDP_FNS = [
  "getCDP",
  "getCDPEntireDebt",
  "getCDPEntireColl",
  "getCDPAccruedInterest",
  "getCDPAccruedStables",
  "getCDPBcTokenGain",
  "getCDPMintRedeemCollChange",
  "getCDPMintRedeemDebtChange",
  "getICR",
] as const;
const MARKET_FNS = [
  "getInterestRate",
  "primaryRate",
  "secondaryRate",
  "isDefensiveMode",
  "getReserveToDebtRatio",
  "MCR",
  "DEFENSIVE_MODE_MCR",
] as const;

export const BOARD_FNS = [...MARKET_FNS, "getTotalColl", "getTotalDebt"] as const;

/** One CDP's multicall: its getters, the market's, ownerOf, the price calls,
 *  ETH/USD's state reads and, on GOLDp, XAU/USD's. `price` is where the price
 *  calls start; `state` where each medianiser's reads start. */
export function polarisPositionCalls(d: PolarisDeployment, market: PolarisMarket, id: bigint) {
  const cfg = d.contracts.markets[market];
  const manager = getAddress(cfg.cdpManager);
  const contracts = [
    ...CDP_FNS.map((functionName) => ({ address: manager, abi: CDP_MANAGER_ABI, functionName, args: [id] }) as const),
    ...MARKET_FNS.map((functionName) => ({ address: manager, abi: CDP_MANAGER_ABI, functionName }) as const),
    { address: getAddress(cfg.cdpNft), abi: CDP_NFT_ABI, functionName: "ownerOf", args: [id] } as const,
    ...priceCalls(d, market),
    ...stateCalls(d.contracts.core.ethUsdMedianiser),
    ...(market === "goldp" ? stateCalls(d.contracts.core.xauUsdMedianiser) : []),
  ];
  const price = CDP_FNS.length + MARKET_FNS.length + 1;
  return {
    contracts,
    market: CDP_FNS.length,
    price,
    state: positionStateOffsets(price, priceCalls(d, market).length, market === "goldp"),
  };
}

/** The board's multicall: each market's getters, pool reads and price calls,
 *  then each medianiser's state reads once for both markets. */
export function polarisBoardCalls(d: PolarisDeployment) {
  const perMarket = POLARIS_MARKETS.map((market) => {
    const cfg = d.contracts.markets[market];
    const manager = getAddress(cfg.cdpManager);
    const pool = getAddress(cfg.stabilityPool);
    return [
      ...BOARD_FNS.map((functionName) => ({ address: manager, abi: CDP_MANAGER_ABI, functionName }) as const),
      { address: pool, abi: STABILITY_POOL_ABI, functionName: "getTotalStableTokenDeposits" } as const,
      { address: pool, abi: STABILITY_POOL_ABI, functionName: "P" } as const,
      ...priceCalls(d, market),
    ];
  });
  const contracts = [
    ...perMarket.flat(),
    ...stateCalls(d.contracts.core.ethUsdMedianiser),
    ...stateCalls(d.contracts.core.xauUsdMedianiser),
  ];
  return { contracts, layout: boardStateOffsets(perMarket.map((c) => c.length)) };
}
