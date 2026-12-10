// The Slipstream explorer Rails draws from lib/aerodrome (rails-ops ui-jobs 566): Aerodrome
// on Base, read on rails-server (aerodrome-at-block.ts, SLIPSTREAM_DEPLOYMENTS). The site
// names the protocol and its route, the chain, the reward token and the pools that price it,
// and the position managers.
//
// Pure, with no imports but types: the unit tests read the modules that use it.

import type { SlipstreamDeployment } from "./types";

export interface SlipstreamSite {
  /** The roster id and session, and rails-server's mount: /api/at-block/<id>. */
  id: "aerodrome";
  label: "Aerodrome";
  chainId: 8453;
  chainName: "Base";
  /** The explorer's route. */
  route: string;
  /** The gauges' reward token. */
  reward: { symbol: "AERO"; address: string };
  /** The tokens the reward's two price pools quote against. */
  usdc: string;
  weth: string;
  /** The position managers in the order a reader meets them. */
  deployments: readonly SlipstreamDeployment[];
  nfpm: Partial<Record<SlipstreamDeployment, string>>;
  factory: Partial<Record<SlipstreamDeployment, string>>;
  voter: string;
  /** The pools that price the reward (rails-server's rewardPrice). */
  rewardPools: { usdc: string; weth: string };
  /** Whether rails-server names the wallet that staked a position and asks the gauge's earned():
   *  on Base it finds the deposit's block by time; elsewhere that lookup does not exist yet, and
   *  `staked.depositor` and `staked.earned` answer null. */
  namesDepositor: boolean;
  /** The Base day grid's note in a receipt; null where the grid needs none. */
  gridNote: string | null;
  docs: { label: string; href: string };
}

/** Aerodrome Slipstream on Base (checked on chain 10 Nov 2026). */
export const AERODROME: SlipstreamSite = {
  id: "aerodrome",
  label: "Aerodrome",
  chainId: 8453,
  chainName: "Base",
  route: "/base/aerodrome",
  reward: { symbol: "AERO", address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631" },
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  weth: "0x4200000000000000000000000000000000000006",
  deployments: ["initial", "caps", "gv3"],
  nfpm: {
    initial: "0x827922686190790b37229fd06084350E74485b72",
    caps: "0xa990C6a764b73BF43cee5Bb40339c3322FB9D55F",
    gv3: "0xe1f8cd9AC4e4A65F54f38a5CdAfCA44f6dD68b53",
  },
  factory: {
    initial: "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A",
    caps: "0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a",
    gv3: "0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef",
  },
  voter: "0x16613524e02ad97eDfeF371bC883F2F5d6C480A5",
  rewardPools: {
    usdc: "0x6cDcb1C4A4D1C3C6d054b27AC5B77e89eAFb971d",
    weth: "0x7f670f78B17dEC44d5Ef68a48740b6f8849cc2e6",
  },
  namesDepositor: true,
  gridNote: "Base has no fixed count of blocks a day",
  docs: { label: "Aerodrome documentation", href: "https://aerodrome.finance/docs" },
};

export const isSiteDeployment = (site: SlipstreamSite, d: string): d is SlipstreamDeployment =>
  (site.deployments as readonly string[]).includes(d);
