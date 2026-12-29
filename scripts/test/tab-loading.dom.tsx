// The browser entry tab-loading.test.mjs bundles: each explorer tab that draws
// tables or cards, from invented figures, and the skeleton that holds its place.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ProtocolAssets } from "@/components/assets/assets-by-protocol";
import {
  FrankencoinSystemNote,
  FrankencoinSystemView,
} from "@/components/protocol/frankencoin/frankencoin-system-view";
import {
  LiquityForkBranchesNote,
  LiquityForkBranchesView,
} from "@/components/protocol/liquity-fork/liquity-fork-branches-view";
import { LiquityV1SystemNote, LiquityV1SystemView } from "@/components/protocol/liquity-v1/liquity-v1-system-view";
import { MakerSystemView } from "@/components/protocol/makerdao/makerdao-system-view";
import { ListingRouteLoading } from "@/components/shared/listing-route-loading";
import { tabLoading } from "@/components/shared/tab-loading";
import { SubPageHeader } from "@/components/shared/sub-page-header";
import { FluidRosterPage } from "@/lib/fluid/product";
import { LIQUITY_FAMILY_TERMS } from "@/lib/liquity/ltv";
import { MorphoRosterPage } from "@/lib/morpho/roster";
import { PROTOCOLS } from "@/lib/shared/protocols";

const BLOCK = 26_000_000;
const A = (d: number) => `0x${String(d).padStart(40, "a")}`;
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

const ILKS = ["ETH-A", "ETH-B", "ETH-C", "WSTETH-A", "WSTETH-B", "WBTC-A", "WBTC-B", "WBTC-C", "LSEV2-SKY-A"];
const maker = {
  blockNumber: BLOCK,
  debtDai: 8_123_456_789,
  lineDai: 9_500_000_000,
  globalFill: 0.855,
  viceDai: 1_123_456,
  live: true,
  ilkDebtTotalDai: 8_122_333_333,
  residualRad: "0",
  residualDai: 0,
  reconciles: true,
  vowSurplusDai: 51_234_567,
  vowSinDai: 1_123_456,
  ilks: ILKS.map((ilk, i) => ({
    ilk,
    collateralSymbol: ilk.startsWith("WSTETH") ? "wstETH" : ilk.startsWith("WBTC") ? "WBTC" : i === 8 ? "SKY" : "ETH",
    cls: 1,
    group: "vault",
    userVaultType: true,
    debtDai: 123_456_789 / (i + 1),
    debtRad: "123456789012345678901234567890123456789012345678901234",
    debtShare: 0.015,
    art: 110_000_000,
    rate: "1123456789012345678901234567",
    ceilingState: "auto",
    lineDai: 200_000_000,
    availableDai: 40_000_000,
    maxLineDai: 400_000_000,
    gapDai: 20_000_000,
    ttlSeconds: 21_600,
    matRatio: 1.45,
    stabilityFeeApr: 0.0675,
    dustDai: 7_500,
    chop: 1.13,
    priceUsd: 3_190.12,
    pip: A(1),
    priceCap: null,
    auctionStopped: 0,
  })),
  groups: ["vault", "psm", "allocator", "rwa", "d3m", "delisted"].map((group, i) => ({
    group,
    debtDai: 1_000_000_000,
    share: [0.06, 0.5, 0.4, 0.03, 0.01, 0][i],
    ilkCount: 9,
  })),
  userVaultDebtDai: 512_345_678,
  userVaultShare: 0.063,
  chainStale: false,
};

const liquityV1 = {
  blockNumber: BLOCK,
  price: 3_190,
  priceStale: false,
  systemColl: 45_123,
  systemDebt: 41_234_567,
  systemCollUsd: 143_942_370,
  tcr: 3.49,
  recoveryMode: false,
  mcr: 1.1,
  ccr: 1.5,
  baseRate: 0.0012,
  redemptionRate: 0.0062,
  borrowingRate: 0.0062,
  trovesCount: 212,
  listSize: 212,
  spDeposits: 21_234_567,
  spCoverage: 0.51,
  queue: times(212, (i) => ({
    owner: A(i),
    icr: 1.6 + i / 50,
    debt: 100_000,
    coll: 60,
    debtInFront: i * 100_000,
    liquidatable: false,
  })),
  queueDebtTotal: 41_234_567,
  chainStale: false,
};

const frankencoin = {
  blockNumber: BLOCK,
  zchfSupply: 12_345_678,
  equity: 4_567_890,
  minterReserve: 1_234_567,
  reserveBalance: 5_802_457,
  reserveAddress: A(2),
  fpsSupply: 9_876,
  fpsPrice: 1_387,
  leadrateAddress: A(3),
  leadratePPM: 30_000,
  nextRatePPM: 30_000,
  nextChange: null,
  openingFeeZchf: 1_000,
  chainStale: false,
};
const book = {
  total: 1_840,
  v1: 1_200,
  v2: 640,
  open: 210,
  openMintedZchf: 9_876_543,
  openCollateralTokens: 14,
  allCollateralTokens: 41,
  clones: 1_500,
  denied: 21,
  challengesStarted: 96,
  challengesSucceeded: 61,
  challengedPositions: 40,
  forcedSalePositions: 33,
  bookStale: false,
};

const fork = {
  protocol: "ebisu",
  debtSymbol: "ebUSD",
  blockNumber: BLOCK,
  branches: ["sUSDe", "WBTC", "weETH", "LBTC", "sUSDS"].map((symbol, i) => ({
    key: symbol.toLowerCase(),
    symbol,
    decimals: 18,
    troveManager: A(i),
    priceUsd: 1.21,
    priceStale: false,
    oracleDown: false,
    branchDebt: 1_234_567,
    branchColl: 2_000_000,
    branchCollUsd: 2_420_000,
    tcr: 1.96,
    mcr: 1.15,
    ccr: 1.2,
    scr: 1.1,
    queue: [
      {
        troveId: "7",
        annualInterestRatePct: 4.1,
        entireDebt: 1_234_567,
        entireColl: 2_000_000,
        zombie: false,
        debtInFront: 0,
      },
    ],
    listedCount: 1,
    queueCapped: false,
    queueUnread: false,
    idsTotal: 1,
    idsCapped: false,
    zombieCount: 0,
    minRatePct: 4.1,
    maxRatePct: 7.5,
    avgRatePct: 5.2,
    stale: false,
  })),
  totalDebt: 6_172_835,
  totalCollUsd: 12_100_000,
  totalCollUsdComplete: true,
  chainStale: false,
};

const fluid = {
  blockNumber: BLOCK,
  vaults: times(14, (i) => ({
    vault: A(i),
    vaultId: i + 1,
    vaultType: 10_000,
    kind: "T1",
    isSmartCol: false,
    isSmartDebt: false,
    supplySymbol: "wstETH",
    borrowSymbol: "USDC",
    supplyDecimals: 18,
    borrowDecimals: 6,
    supplyPool: null,
    borrowPool: null,
    supplyLegTokens: null,
    borrowLegTokens: null,
    configured: true,
    collateralFactor: 0.85,
    liquidationThreshold: 0.9,
    liquidationMaxLimit: 0.95,
    liquidationPenalty: 0.03,
    withdrawalGap: 0.05,
    oracle: A(4),
    oraclePriceOperate: 3_800,
    oraclePriceLiquidate: 3_800,
    totalSupply: 42_150,
    totalBorrow: 61_234_567,
    supplyRatePct: 0.12,
    borrowRatePct: 5.4,
    aggregateRatio: 0.38,
    totalPositions: 1_240,
    borrowable: 1_000_000,
  })),
  summary: { total: 14, configured: 14, shells: 0, tokenPair: 14, smart: 0, oracleSilent: 0 },
  chainStale: false,
};

const morpho = {
  blockNumber: BLOCK,
  timestamp: 1_798_000_000,
  totalsSource: "sieve",
  summary: { total: 1_640, funded: 640, borrowed: 420, neverFunded: 700, idleMarkets: 12, loanTokens: 96 },
  groups: times(16, (i) => ({
    loanToken: A(i + 20),
    loanSymbol: ["USDC", "WETH", "USDT", "DAI"][i % 4],
    loanNamed: true,
    amountsTrusted: true,
    ambiguous: false,
    markets: 24,
    funded: 20,
    borrowing: 12,
    totalSupply: 412_345_678,
    totalBorrow: 301_234_567,
    loanTokenSupply: null,
    against: [],
    collaterals: 9,
    rows: times(8, (m) => ({
      id: `0x${String(i * 10 + m).padStart(64, "0")}`,
      loanToken: A(i + 20),
      collateralToken: A(m + 60),
      oracle: A(5),
      irm: A(6),
      loanSymbol: ["USDC", "WETH", "USDT", "DAI"][i % 4],
      loanDecimals: 18,
      collateralSymbol: "wstETH",
      collateralNamed: true,
      amountsTrusted: true,
      lltv: 0.86,
      liquidationIncentive: 0.043,
      isIdle: false,
      totalSupply: 51_234_567,
      totalBorrow: 41_234_567,
      utilization: 0.8,
      borrowApr: 0.054,
      supplyApr: 0.043,
      fee: 0,
      lastUpdate: 1_797_999_000,
      createdBlock: 21_000_000,
      lent: true,
    })),
    own: 8,
    lentOwn: 8,
  })),
  unfundedTokens: 0,
  vaults: "read",
  chainStale: false,
};

const SYMBOLS = [
  "ETH",
  "wstETH",
  "WBTC",
  "USDC",
  "USDT",
  "DAI",
  "rETH",
  "LINK",
  "UNI",
  "AAVE",
  "GHO",
  "cbBTC",
  "SKY",
  "MKR",
];
const lines = SYMBOLS.map((symbol, i) => {
  const row = {
    token: A(i),
    symbol,
    href: "/x",
    chain: 1,
    chains: [1],
    unit: "usd",
    readers: 3,
    flag: null,
    elsewhere: [],
    oracle: "Chainlink",
    protocols: ["MakerDAO"],
    key: "x",
    asOf: null,
    by: {},
    price: 3_190,
    day: 20_800,
    spark: times(30, (d) => [20_770 + d, 3_000 + d * 5]),
    change: 0.021,
    changeFrom: [20_770, 3_000],
  };
  const chip = (explorer: string) => ({
    explorer,
    label: explorer,
    chain: 1,
    href: "/x",
    link: "page",
    from: ["catalog"],
  });
  return {
    card: { id: `1:${A(i)}`, symbol, short: null, category: "network", row, figure: null, chains: [], chips: [] },
    line: { chain: 1, token: A(i), href: "/x", price: row, row, main: true, chips: [] },
    markets: [{ label: `${symbol}-A`, href: "/x" }],
    also: ["aave-v3", "spark", "morpho"].map(chip),
  };
});

const entry = (href: string) => PROTOCOLS.find((p) => p.href === href)!;
const page = (href: string, title: string, body: ReactNode, block?: number, note?: ReactNode) => (
  <div className="py-8">
    <SubPageHeader protocol={entry(href)} title={title} block={block} note={note} />
    {body}
  </div>
);
const learnMore = { terms: LIQUITY_FAMILY_TERMS.ebisu, protocolName: "Ebisu", stablecoin: "ebUSD" };

/** Each tab's path, and the page once its reads are in. The invented figures
 *  stand in for the answers' types. */
const PAGES: Record<string, () => ReactNode> = {
  "/ethereum/makerdao/assets": () =>
    page(
      "/ethereum/makerdao",
      "Assets",
      <>
        <p className="mb-4 max-w-3xl text-sm leading-relaxed text-rb-500">
          The table below lists the assets MakerDAO uses on Ethereum, with each one&rsquo;s price, what it is in
          MakerDAO, and the other explorers that use it there. Prices are at the close of 28 Dec 2026.
        </p>
        <ProtocolAssets lines={lines as never} protocol="MakerDAO" chain={1} initialCats={[]} initialAlso={null} />
      </>,
    ),
  "/ethereum/makerdao/system": () =>
    page("/ethereum/makerdao", "The Vat", <MakerSystemView data={maker as never} />, BLOCK),
  "/ethereum/liquity-v1/system": () =>
    page(
      "/ethereum/liquity-v1",
      "System",
      <LiquityV1SystemView data={liquityV1 as never} />,
      BLOCK,
      <>
        <LiquityV1SystemNote data={liquityV1 as never} />
        <p className="mt-1 text-sm">Terms and sources</p>
      </>,
    ),
  "/ethereum/frankencoin/system": () =>
    page(
      "/ethereum/frankencoin",
      "System",
      <FrankencoinSystemView data={frankencoin as never} book={book} />,
      BLOCK,
      <FrankencoinSystemNote data={frankencoin as never} />,
    ),
  "/ethereum/ebisu/branches": () =>
    page(
      "/ethereum/ebisu",
      "Branches",
      <LiquityForkBranchesView
        data={fork as never}
        protocolName="Ebisu"
        basePath="/ethereum/ebisu"
        learnMore={learnMore}
      />,
      BLOCK,
      <LiquityForkBranchesNote data={fork as never} />,
    ),
  "/ethereum/fluid/vaults": () => <FluidRosterPage data={fluid as never} open={null} />,
  "/ethereum/morpho/markets": () => <MorphoRosterPage data={morpho as never} chainId={1} />,
};

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const root = createRoot(document.getElementById("root") as HTMLElement);
const show = (path: string, node: ReactNode, query = "") =>
  flushSync(() =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value={path}>
          <SearchParamsContext.Provider value={new URLSearchParams(query) as never}>
            <main key={path} className="relative mx-auto w-full max-w-7xl flex-1 px-4 md:px-6">
              {node}
            </main>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
const probe = {
  paths: Object.keys(PAGES),
  page: (path: string) => show(path, PAGES[path]()),
  shaped: (path: string) => tabLoading(path) != null,
  wait: (path: string, query?: string) => show(path, <ListingRouteLoading table="scroll" />, query),
};
(window as unknown as { probe: typeof probe }).probe = probe;
