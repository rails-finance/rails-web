// The presence checks (rails-ops decision 0073 point 2; lib/wallet/presence.ts): one entry per
// visit module and per liquidity source. Each check asks, in the calls one multicall can carry,
// whether the wallet holds anything the read behind it would draw.

import { parseAbi } from "viem";
import { FLUID_BASE_CONTRACTS } from "@/lib/fluid-base/types";
import { STETH, WITHDRAWAL_QUEUE, WSTETH } from "@/lib/lido/types";
import { BASE_CHAIN_ID, MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { positive, type Presence } from "@/lib/wallet/presence";
import { UNI_DEPLOYMENTS, type UniDeployment } from "@/lib/uniswap/deployments";

const BALANCE_ABI = parseAbi(["function balanceOf(address owner) view returns (uint256)"]);

/** Lido on Ethereum: stETH, wstETH and the withdrawal
 *  queue's NFTs, three balanceOf calls. */
export const LIDO_PRESENCE: Presence = {
  kind: "check",
  chainId: MAINNET_CHAIN_ID,
  calls: (owner) =>
    [STETH, WSTETH, WITHDRAWAL_QUEUE].map((address) => ({
      address: address as `0x${string}`,
      abi: BALANCE_ABI,
      functionName: "balanceOf",
      args: [owner],
    })),
  held: (results) => results.some(positive),
};

/** Fluid on Base: its positions are the VaultFactory's NFTs, so one balanceOf call. An NFT
 *  counts whatever it holds; the read behind it skips an empty one. */
export const FLUID_BASE_PRESENCE: Presence = {
  kind: "check",
  chainId: BASE_CHAIN_ID,
  calls: (owner) => [
    {
      address: FLUID_BASE_CONTRACTS.vaultFactory as `0x${string}`,
      abi: BALANCE_ABI,
      functionName: "balanceOf",
      args: [owner],
    },
  ],
  held: ([n]) => positive(n),
};

/** Uniswap V3 and V4, or PancakeSwap V3, on one chain: balanceOf(owner) on the V3 position
 *  manager, on the V4 one where the chain has V4, and on PancakeSwap's MasterChefV3, which holds
 *  a farmed position's NFT and counts it for its staker. A position NFT counts whatever its
 *  liquidity; the read behind it decides what it draws. */
function uniPresence(d: UniDeployment): Presence {
  const managers = [d.v3Npm, d.v4PositionManager, d.masterChef].filter((a): a is string => a != null);
  return {
    kind: "check",
    chainId: d.chainId,
    calls: (owner) =>
      managers.map((address) => ({
        address: address as `0x${string}`,
        abi: BALANCE_ABI,
        functionName: "balanceOf",
        args: [owner],
      })),
    held: (results) => results.some(positive),
  };
}

const uni = (protocol: UniDeployment["protocol"], chainId: UniDeployment["chainId"]): Presence => {
  const d = UNI_DEPLOYMENTS.find((x) => x.protocol === protocol && x.chainId === chainId);
  if (!d) throw new Error(`no ${protocol} deployment on chain ${chainId}`);
  return uniPresence(d);
};

/** Slipstream (Aerodrome): a staked position's NFT sits in its pool's gauge, which
 *  names its staker only to a call on that gauge, so no call answers for every pool. */
const SLIPSTREAM_NONE: Presence = {
  kind: "none",
  why: "a staked Slipstream position sits in its pool's gauge; no one call answers for every gauge",
};

const BALANCER_NONE: Presence = {
  kind: "none",
  why: "Balancer V3 pool shares are a token per pool; no one call answers for every pool",
};

/** One entry per LIQUIDITY_SOURCES key (lib/wallet/liquidity/sources.ts). */
export const LIQUIDITY_PRESENCE: Record<string, Presence> = {
  "uniswap:1": uni("uniswap", 1),
  "uniswap:8453": uni("uniswap", 8453),
  "uniswap:42161": uni("uniswap", 42161),
  "pancakeswap:8453": uni("pancakeswap", 8453),
  "pancakeswap:42161": uni("pancakeswap", 42161),
  "aerodrome:8453": SLIPSTREAM_NONE,
  "balancer:1": BALANCER_NONE,
  "balancer:42161": BALANCER_NONE,
};
