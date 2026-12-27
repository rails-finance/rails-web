// One Polaris deployment's contracts, lowercase, and what is worked out from
// them. A page reads them from its testnet's record
// (lib/polaris/deployments.ts); the tokens' and markets' names are the
// catalog's, the same on every deployment.

import {
  FPETH,
  PETH,
  POLAR,
  POLARIS_MARKET_CONFIG,
  POLARIS_MARKETS,
  POLARIS_VENUES,
  POLARIS_WETH,
  SVPETH,
  VPETH,
  type PolarisMarket,
  type PolarisTokenName,
  type PolarisVenueKey,
} from "@/lib/polaris/asset-catalog";

export interface PolarisTokenMeta extends Omit<PolarisTokenName, "address"> {
  address: string;
}

/** One market's contracts. */
export interface PolarisMarketContracts {
  stable: string;
  cdpManager: string;
  stabilityPool: string;
  /** The pool that keeps a liquidated CDP's leftover collateral
   *  (`cdpManager.collSurplusPool()`). */
  surplusPool: string;
  cdpNft: string;
  priceFeed: string;
  psm: string;
  /** The medianiser whose price turns the ETH leg into this market's unit:
   *  ETH/USD for USDp; GOLDp additionally divides by XAU/USD. */
  ethUsdMedianiser: string;
  xauUsdMedianiser: string | null;
  /** The savings vault that holds this market's deposit NFT #2. Its share
   *  holders stay off the explorer (decision 0014). */
  vault: string;
}

/** The contracts both markets read. */
export interface PolarisCoreContracts {
  /** `currentPrice()` — pETH's price in ETH, 1e18. */
  bondingCurve: string;
  feeRouter: string;
  /** The bondingCurveBootstrap contract: the rail map's Bootstrap route
   *  (ui-jobs 938). */
  bondingCurveBootstrap: string;
  shareSystem: string;
  /** Floor Loans: `loans(id)`, `getLoanDebt(id)`, `debtPerShare()`; the
   *  loan NFT numbers them. */
  reserveLoansManager: string;
  reserveLoansNft: string;
  interestController: string;
  ethUsdMedianiser: string;
  xauUsdMedianiser: string;
  /** Chainlink's Sepolia ETH/USD feed — one of the sources the ETH/USD
   *  medianiser reads (its `oracles(0)`), named so a receipt can point at it. */
  chainlinkEthUsd: string;
}

export interface PolarisContracts {
  core: PolarisCoreContracts;
  tokens: { peth: string; fpeth: string; vpeth: string; svpeth: string; weth: string; polar: string };
  /** The Swap router (`MultiSwap`): a Swap router trade names its user only in that log. */
  swapRouter: string;
  /** Each venue's pool, which is its LP token on all three. */
  venues: Record<PolarisVenueKey, string>;
  markets: Record<PolarisMarket, PolarisMarketContracts>;
}

/** The testnet of August 2026 (rails-ops TO-DO-polaris-scoping.md §1.2). */
export const AUGUST_CONTRACTS: PolarisContracts = {
  core: {
    bondingCurve: "0x07ea2ff889e6228cded329a09f66e370f12c705e",
    feeRouter: "0x133e695512bf7b11ad5f7c2739971e99ea5b0965",
    bondingCurveBootstrap: "0x7565d3b95206b7c2c447b781530d49c954100ac6",
    shareSystem: "0x5543ca71ed8c88daf217488b1808994e080d925b",
    reserveLoansManager: "0xcaa0757808a96f9f4ee76c04256536d6c17e6e27",
    reserveLoansNft: "0xa1382064bbd50a3740b03cc9c512385e60e03b2f",
    interestController: "0xe1f008948215e6328cf99a32ef4fdf03138dd7ea",
    ethUsdMedianiser: "0x1cbc98793da57bb3ec659058434870fae89532de",
    xauUsdMedianiser: "0x331ed8031be714d2b43df97f31542d89dc5df50e",
    chainlinkEthUsd: "0x694aa1769357215de4fac081bf1f309adc325306",
  },
  tokens: {
    peth: "0x07ea2ff889e6228cded329a09f66e370f12c705e",
    fpeth: "0x94220c1c340336527c719bcf06067ca7769ac185",
    vpeth: "0x43cc4978e11bc1e1d8cfcd8348cb7e7246c49b6e",
    svpeth: "0x7b118bd63bbe9023a2a509cecd48bc283d150539",
    weth: "0xf430240a61e0a5bd7a3637d616e0dab5632fbe89",
    polar: "0x5543ca71ed8c88daf217488b1808994e080d925b",
  },
  swapRouter: "0xd09416d328dfaa07a422a1df233d1d968b80fbf8",
  venues: {
    venue_curve_tripool: "0x28b6f412904834dee78a4fa464f2089f5264770c",
    venue_univ2_polar_peth: "0xdce2d72d07760cdb29604baee6271fcb1f3a7565",
    venue_univ2_peth_weth: "0xb3348b1c358aa118b6304a91c48f3ee5a13f06a8",
  },
  markets: {
    usdp: {
      stable: "0x899d225d779f41fa1ab422ab1b8a9408296dd5c6",
      cdpManager: "0xbdc1fe97e787ae7f653ffbccd74ec49814fe6aa1",
      stabilityPool: "0xb61eb4712b285d9621af4ccba74a93c8d88502e5",
      surplusPool: "0x7ee20c8ab2cc3a83fc688db395820efcb137d52d",
      cdpNft: "0x1f3f4a0f65c4255d7b488816a629fbebf5269e1b",
      priceFeed: "0xdf7f2c41c3c0639a952b19639c532350c4cdc4a1",
      psm: "0xa03798ad2d5a51e23d3221e18ce89aacedd9fad1",
      ethUsdMedianiser: "0x1cbc98793da57bb3ec659058434870fae89532de",
      xauUsdMedianiser: null,
      vault: "0x63d01003f67d8807799fdfbdeefb583d3c8f7f73",
    },
    goldp: {
      stable: "0x1068ed496d21bf5357b2f1e9d25f46934f43ca99",
      cdpManager: "0x18f652c41a5d30b4b49a9962800b34a6f1abfe41",
      stabilityPool: "0x6a506c0738e238784d171c2062ce7dde246e542f",
      surplusPool: "0xb651b6e343e6a8341d9ba1c32bbd291ccaeb8c7c",
      cdpNft: "0x6c6de65191929dc0f607f641642b6aadb1f91af8",
      priceFeed: "0x53450cabbac3ef0c1fe29abd7602790d32fcb442",
      psm: "0x90b0fcf35dd2ff2b43c6eb08e598f9f725f93b65",
      ethUsdMedianiser: "0x1cbc98793da57bb3ec659058434870fae89532de",
      xauUsdMedianiser: "0x331ed8031be714d2b43df97f31542d89dc5df50e",
      vault: "0xf5777e2a039887aa9362cb3b71bdd5287505e717",
    },
  },
};

/** A token's name with its address on one deployment. */
export const polarisTokens = ({ tokens: t }: PolarisContracts) => ({
  peth: { ...PETH, address: t.peth },
  fpeth: { ...FPETH, address: t.fpeth },
  vpeth: { ...VPETH, address: t.vpeth },
  svpeth: { ...SVPETH, address: t.svpeth },
  weth: { ...POLARIS_WETH, address: t.weth },
  polar: { ...POLAR, address: t.polar },
});

/** One of the shared tokens' address on one deployment, by its name. */
export const polarisTokenAddress = (c: PolarisContracts, token: PolarisTokenName): string | undefined =>
  Object.values(polarisTokens(c)).find((t) => t.symbol === token.symbol)?.address;

/** A market's stablecoin with its address on one deployment. */
export const polarisStable = (c: PolarisContracts, market: PolarisMarket): PolarisTokenMeta => ({
  ...POLARIS_MARKET_CONFIG[market].stable,
  address: c.markets[market].stable,
});

/** Each venue's name with its pool on one deployment. */
export const polarisVenues = (c: PolarisContracts) =>
  Object.fromEntries(Object.values(POLARIS_VENUES).map((v) => [v.key, { ...v, address: c.venues[v.key] }])) as Record<
    PolarisVenueKey,
    { key: PolarisVenueKey; label: string; address: string }
  >;

/** Every token the deployment names, by lower-cased address: the pETH account
 *  page names a Swap router line's token through it. */
export const polarisTokensByAddress = (c: PolarisContracts): Record<string, PolarisTokenMeta> =>
  Object.fromEntries(
    [
      ...Object.values(polarisTokens(c)),
      ...POLARIS_MARKETS.flatMap((m) => [
        polarisStable(c, m),
        { ...POLARIS_MARKET_CONFIG[m].vault, decimals: 18 as const, address: c.markets[m].vault },
      ]),
    ].map((t) => [t.address.toLowerCase(), t]),
  );

const PROTOCOL = new WeakMap<PolarisContracts, ReadonlySet<string>>();

/** Whether an address (any case) is one of the deployment's contracts, which
 *  hold pETH for the protocol and have no account page. */
export function isPolarisProtocolAddress(c: PolarisContracts, a: string): boolean {
  let all = PROTOCOL.get(c);
  if (!all) {
    all = new Set(
      [
        ...Object.values(c.core),
        ...Object.values(c.tokens),
        ...Object.values(c.venues),
        c.swapRouter,
        ...POLARIS_MARKETS.flatMap((m) => {
          const k = c.markets[m];
          return [k.cdpManager, k.stabilityPool, k.cdpNft, k.priceFeed, k.psm, k.vault, k.stable];
        }),
      ].map((x) => x.toLowerCase()),
    );
    PROTOCOL.set(c, all);
  }
  return all.has(a.toLowerCase());
}
