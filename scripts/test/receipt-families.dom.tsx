// The browser entry receipt-families.test.mjs bundles: each family's event card, drawn in event-page mode so
// the head, the cells or sheet, the notes and the explanation register into one card registry together. Every
// amount is long enough to split a float from its decimal string (19 to 22 significant digits), and a family that
// works out a change by subtraction gets a pair whose float difference carries noise (1.1 − 0.8). The test pins a
// receipt in each card and reads its registry's entries through `probe.entries(card)`.
import { Component, createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { TodayPricesProvider, usePublishTodayPrices } from "@/components/shared/price-basis";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import {
  chainTruthCells,
  reconstructTransition,
  type ChainTruthRowSpec,
  type ChainTruthStat,
} from "@/components/shared/chain-truth-event";
import { useChainTruthCells } from "@/components/shared/chain-truth-cells";
import type { Provenance } from "@/components/shared/provenance";
import { provInspector, receiptLabel } from "@/components/shared/provenance";
import { AaveV3CtEventCard } from "@/components/protocol/aave-v3/aave-v3-ct-event-card";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import { SparkEventCard } from "@/components/protocol/spark/spark-event-card";
import { CompoundV2EventCard } from "@/components/protocol/compound-v2/compound-v2-event-card";
import { CompoundEventCard } from "@/components/protocol/compound/compound-event-card";
import { MoonwellEventCard } from "@/components/protocol/moonwell/moonwell-event-card";
import { DolomiteEventCard } from "@/components/protocol/dolomite/dolomite-event-card";
import { MorphoEventCard } from "@/components/protocol/morpho/morpho-event-card";
import { FluidEventCard } from "@/components/protocol/fluid/fluid-event-card";
import { MapleEventCard } from "@/components/protocol/maple/maple-event-card";
import { MakerDAOEventCard } from "@/components/protocol/makerdao/makerdao-event-card";
import { FrankencoinEventCard } from "@/components/protocol/frankencoin/frankencoin-event-card";
import { FxEventCard } from "@/components/protocol/fx/fx-event-card";
import { LiquityV1EventCard } from "@/components/protocol/liquity-v1/liquity-v1-event-card";
import { PolarisEventCard } from "@/components/protocol/polaris/polaris-event-card";
import { AlchemixEventCard } from "@/components/protocol/alchemix/alchemix-event-card";
import { LiquityEventCard } from "@/components/protocol/liquity/liquity-event-card";
import { AsymmetryEventCard } from "@/components/protocol/asymmetry/asymmetry-event-card";
import { BasedollarEventCard } from "@/components/protocol/basedollar/basedollar-event-card";
import { EbisuEventCard } from "@/components/protocol/ebisu/ebisu-event-card";
import { CowTradeCard } from "@/components/protocol/cow/cow-trade-card";
import { SkySavingsEventCard } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { PwnEventCard } from "@/components/protocol/pwn/pwn-event-card";
import { LidoTransferCard } from "@/components/protocol/lido/lido-transfer-card";
import { transferKinds, type LidoHistoryRow } from "@/lib/lido/history";
import lidoSample from "../fixtures/lido-history/sample.json";
import { LlamalendEventCard } from "@/components/protocol/llamalend/llamalend-event-card";
import { PendleEventCard } from "@/components/protocol/pendle/pendle-event-card";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { FIXTURE_ACCOUNTS, fixtureTimeline } from "@/lib/lido-lend/fixtures";
import { buildLidoLendTimeline } from "@/lib/lido-lend/rows";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

const WALLET = "0x00000000000000000000000000000000000000aa";
const TX = (n: number) => `0x${n.toString(16).padStart(2, "0").repeat(32)}`;

/** A timeline event around a family's context. */
function ev<P extends string, D>(n: number, protocol: P, data: D, extra: Record<string, unknown> = {}) {
  return {
    id: `${TX(n)}:${n}`,
    txHash: TX(n),
    blockNumber: 20_000_000 + n,
    timestamp: 1_750_000_000 + n * 60,
    wallet: WALLET,
    actionType: String((data as { eventType?: string }).eventType ?? "event"),
    actionLabel: String((data as { eventType?: string }).eventType ?? "Event"),
    flows: [],
    context: { protocol, data },
    ...extra,
  } as never;
}

/** The event page's shell: page mode draws the explanation and the figures together. */
const shell = (n: number) =>
  ({
    title: "Event",
    timestamp: 1_750_000_000 + n * 60,
    contract: {
      heading: "Event",
      title: "head",
      facts: [],
      n: 1,
      total: 1,
      blockNumber: 20_000_000 + n,
      txHash: TX(n),
      eventId: `${TX(n)}:${n}`,
      previousHref: null,
      nextHref: null,
      timelineHref: "/test",
      description: "",
    },
  }) as never;

// 22 significant digits: a float keeps 15 to 17.
const LONG = "1234.567890123456789012";
const LONG2 = "5678.123456789012345678";

/** The chain reads a card makes on open, answered by path; any other request answers 404 at once. */
const ANSWERS: [string, (url: URL) => unknown][] = [
  [
    "/api/chain/fx/event-state",
    (url) => {
      const block = Number(url.searchParams.get("blocks"));
      // Wad amounts: 0.8 before and 1.1 after, a pair whose float difference carries noise.
      const at = (colls: string, debts: string, b: number) => ({
        block: b,
        colls,
        debts,
        ratio: "5" + "0".repeat(17),
        rate: null,
      });
      // Position 2 reads nothing at its block: the card draws from the row's fields.
      if (url.searchParams.get("id") === "2") return { pool: url.searchParams.get("pool"), id: "2", reads: {} };
      return {
        pool: url.searchParams.get("pool"),
        id: url.searchParams.get("id"),
        reads: {
          [block - 1]: at("8" + "0".repeat(17), "8" + "0".repeat(17), block - 1),
          [block]: at("11" + "0".repeat(17), "11" + "0".repeat(17), block),
        },
      };
    },
  ],
];
ANSWERS.push([
  "/api/chain/frankencoin/event",
  (url) => ({
    txHash: url.searchParams.get("tx"),
    blockNumber: 20_000_033,
    blockTimestamp: null,
    sender: WALLET,
    shared: false,
    otherPositions: [],
    viaRoller: false,
    mintedOut: "",
    mintedOutTo: null,
    mintedToReserve: "",
    interest: null,
    burnedFromPayer: "",
    payer: null,
    reserveReturned: "",
    burnedFromReserve: "",
    rate: null,
    challenge:
      url.searchParams.get("kind") === "challenge_succeeded"
        ? {
            kind: "succeeded",
            bidder: "0x" + "33".repeat(20),
            bidderIsContract: false,
            soldRaw: "1234567890123456789",
            bid: LONG,
            challenger: "0x" + "35".repeat(20),
            reward: "24.691357802469135780",
            challengerReturnedRaw: "1265432109876543211",
            challengerReturnPostponed: false,
            debtCleared: "1100.123456789012345678",
            shortfall: "0",
            shortfallFromReserve: "0",
            shortfallMinted: "0",
            reserveReleased: "220.024691357802469135",
            owner: WALLET,
            ownerReceived: "109.753076565642308554",
            excessToReserve: "0",
            liqPriceRaw: null,
            challengeStart: null,
            phase: null,
          }
        : null,
    forced: null,
    opening: null,
    newOwnerIsContract: null,
  }),
]);
ANSWERS.push([
  "/api/chain/llamalend/event-state",
  (url) => {
    const at = (block: number, coll: string, debt: string) => ({
      block,
      hasLoan: true,
      collateralRaw: coll,
      convertedRaw: "0",
      debtRaw: debt,
      healthRaw: "50000000000000000",
      pUpRaw: null,
      pDownRaw: null,
      liquidationDiscountRaw: null,
      priceOracleRaw: "2500000000000000000000",
    });
    // Wads: 0.8 before on both axes, and after it the row's stated amounts.
    return {
      controller: url.searchParams.get("controller"),
      user: WALLET,
      before: at(20_000_043, "8" + "0".repeat(17), "8" + "0".repeat(17)),
      after: at(20_000_044, wad("1235.367890123456789012"), wad("5678.923456789012345678")),
    };
  },
]);
ANSWERS.push([
  "/api/chain/makerdao/ilk-at",
  (url) => ({
    ilk: url.searchParams.get("ilk"),
    reads: Object.fromEntries(
      (url.searchParams.get("blocks") ?? "")
        .split(",")
        .map((b) => [b, { block: Number(b), priceUsd: 2500, mat: 1.45, dustDai: 7500 }]),
    ),
  }),
]);
window.fetch = async (input: RequestInfo | URL) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  const hit = ANSWERS.find(([path]) => url.pathname === path);
  return hit
    ? new Response(JSON.stringify(hit[1](url)), { headers: { "content-type": "application/json" } })
    : new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
};

const lidoLend = (): LidoLendEvent[] =>
  (buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)!)!.events as LidoLendEvent[]).slice(0, 3);

/** Each card, by the family it stands for. */
export const CARDS: Record<string, () => ReactNode> = {
  "aave-v3": () =>
    h(AaveV3CtEventCard, {
      event: ev(1, "aave-v3", {
        eventType: "withdraw",
        amount: LONG,
        reserveSymbol: "WETH",
        reserve: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        supplyBefore: "6912.691358024691358024",
        supplyAfter: LONG2,
      }),
    } as never),
  "aave-v3-liquidation": () =>
    h(AaveV3CtEventCard, {
      event: ev(2, "aave-v3", {
        eventType: "liquidation",
        reserveSymbol: "USDC",
        reserve: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
        collateralSymbol: "WETH",
        collateralAsset: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
        debtToCover: LONG,
        liquidatedCollateralAmount: "1.234567890123456789",
        supplyAfter: "2.5",
        debtAfter: "100.5",
      }),
    } as never),
  "aave-v4": () =>
    h(AaveV4EventCard, {
      event: ev(3, "aave-v4", {
        eventType: "supply",
        amount: LONG,
        reserveSymbol: "WETH",
        reserveId: 1,
        spokeName: "Main",
        supplyBefore: "0.8",
        supplyAfter: "1235.367890123456789012",
      }),
    } as never),
  spark: () =>
    h(SparkEventCard, {
      event: ev(4, "spark", {
        eventType: "borrow",
        reserveSymbol: "DAI",
        side: "debt",
        assetsDelta: LONG,
        debtBefore: "0.1",
        debtAfter: "1234.667890123456789012",
      }),
    } as never),
  "compound-v2": () =>
    h(CompoundV2EventCard, {
      event: ev(5, "compound-v2", {
        eventType: "borrow",
        market: "cDAI",
        marketSymbol: "DAI",
        side: "debt",
        assetsDelta: LONG,
        debtBefore: "0.1",
        debtAfter: "1234.667890123456789012",
      }),
    } as never),
  "compound-v2-mint": () =>
    h(CompoundV2EventCard, {
      event: ev(6, "compound-v2", {
        eventType: "mint",
        market: "cDAI",
        marketSymbol: "DAI",
        side: "supply",
        assetsDelta: LONG,
        cTokensDelta: "61728.39450617283945",
        cTokensBefore: "0.8",
        cTokensAfter: "61729.19450617283945",
        supplyBefore: "0.8",
        supplyAfter: "1.1",
      }),
    } as never),
  "compound-v3": () =>
    h(CompoundEventCard, {
      event: ev(7, "compound", {
        eventType: "supply",
        market: "cUSDCv3",
        marketLabel: "USDC",
        assetSymbol: "WETH",
        isBase: false,
        assetsDelta: LONG,
        collateralAfter: LONG2,
      }),
    } as never),
  moonwell: () =>
    h(MoonwellEventCard, {
      event: ev(8, "moonwell", {
        eventType: "transfer_out",
        market: "MOONWELL_USDC",
        marketSymbol: "USDC",
        side: "supply",
        mTokensDelta: `-${LONG}`,
        mTokensBefore: LONG2,
        mTokensAfter: "4443.555566665555556666",
      }),
    } as never),
  "moonwell-borrow": () =>
    h(MoonwellEventCard, {
      event: ev(9, "moonwell", {
        eventType: "borrow",
        market: "MOONWELL_USDC",
        marketSymbol: "USDC",
        side: "debt",
        assetsDelta: LONG,
        debtBefore: "0.1",
        debtAfter: "1234.667890123456789012",
      }),
    } as never),
  dolomite: () =>
    h(DolomiteEventCard, {
      event: ev(10, "dolomite", {
        eventType: "deposit",
        marketId: 0,
        marketSymbol: "WETH",
        decimals: 18,
        side: "supply",
        weiDelta: LONG,
        balanceBefore: "0.8",
        balanceAfter: "1.1",
        parBefore: "0.8",
        parAfter: "1.1",
      }),
    } as never),
  morpho: () =>
    h(MorphoEventCard, {
      event: ev(11, "morpho", {
        eventType: "borrow",
        marketId: "0x" + "11".repeat(32),
        loanSymbol: "USDC",
        collateralSymbol: "WETH",
        side: "debt",
        assetsDelta: LONG,
        debtBefore: "0.8",
        debtAfter: "1.1",
        debtChange: LONG,
        borrowedAfter: "1.1",
      }),
    } as never),
  fluid: () =>
    h(FluidEventCard, {
      event: ev(12, "fluid", {
        eventType: "operate",
        vault: "0x" + "12".repeat(20),
        vaultId: 1,
        vaultType: "T1",
        supplySymbol: "WETH",
        borrowSymbol: "USDC",
        nftId: "1",
        colDelta: LONG,
        debtDelta: LONG2,
        colBefore: "0.8",
        colAfter: "1235.367890123456789012",
        debtBefore: "0.8",
        debtAfter: "5678.923456789012345678",
      }),
    } as never),
  maple: () =>
    h(MapleEventCard, {
      event: ev(13, "maple", {
        eventType: "withdraw",
        pool: "0x" + "13".repeat(20),
        poolSymbol: "syrupUSDC",
        assetSymbol: "USDC",
        assetsDelta: `-${LONG}`,
        sharesDelta: `-${LONG2}`,
        sharesBefore: "6000.1",
        sharesAfter: "321.976543210987654322",
      }),
    } as never),
  makerdao: () =>
    h(MakerDAOEventCard, {
      event: ev(14, "makerdao", {
        eventType: "frob",
        ilk: "ETH-A",
        collateralSymbol: "WETH",
        urn: "0x" + "14".repeat(20),
        dink: LONG,
        dart: "0.3",
        inkAfter: "1235.367890123456789012",
        artAfter: "2001.1",
        rateAtBlock: "1.1",
        debtAfter: "2201.21",
        debtChange: "0.33",
      }),
    } as never),
  frankencoin: () =>
    h(FrankencoinEventCard, {
      event: ev(15, "frankencoin", {
        eventType: "adjust",
        hub: "v2",
        position: "0x" + "15".repeat(20),
        collateralToken: "0x" + "16".repeat(20),
        collateralSymbol: "WETH",
        collateralDecimals: 18,
        minted: "1.1",
        mintedBefore: "0.8",
        collateral: "1235.367890123456789012",
        collateralBefore: "0.8",
        liqPrice: "1.1",
        liqPriceBefore: "0.8",
      }),
    } as never),
  fx: () =>
    h(FxEventCard, {
      event: ev(16, "fx", {
        eventType: "operate",
        pool: "wsteth",
        poolSymbol: "wstETH",
        positionId: 1,
        collDelta: "0.3",
        debtDelta: "0.3",
        collBefore: "0.8",
        collAfter: "1.1",
        debtBefore: "0.8",
        debtAfter: "1.1",
        impliedDebtAfter: "1.1",
      }),
    } as never),
  "liquity-v1": () =>
    h(LiquityV1EventCard, {
      event: ev(17, "liquity-v1", {
        eventType: "adjustTrove",
        collDelta: LONG,
        debtDelta: "0.3",
        collBefore: "0.8",
        collAfter: "1235.367890123456789012",
        debtBefore: "2000.8",
        debtAfter: "2001.1",
      }),
    } as never),
  polaris: () =>
    h(PolarisEventCard, {
      event: ev(18, "polaris", {
        eventType: "adjust",
        market: "usdp",
        cdpId: "1",
        stableSymbol: "USDp",
        collChange: LONG,
        debtChange: "0.3",
        collBefore: "0.8",
        debtBefore: "2000.8",
        newColl: "1235.367890123456789012",
        newDebt: "2001.1",
      }),
    } as never),
  ...Object.fromEntries(lidoLend().map((e, i) => [`lido-lend-${i + 1}`, () => h(LidoLendEventCard, { event: e })])),
};

/** An Alchemist line-scope row: `raw` holds the log's unscaled (wad) fields. */
const alchemix = (n: number, eventType: string, raw: Record<string, string>) =>
  h(AlchemixEventCard, {
    legs: [
      ev(n, "alchemix-v3", {
        eventType,
        scope: "line",
        positionKind: "alchemist",
        lineKey: "alusd-eth",
        chainId: 1,
        syntheticSymbol: "alUSD",
        tokenId: null,
        emitter: "0x" + "21".repeat(20),
        raw,
      }),
    ],
    mytSymbol: "myUSDC",
    underlyingDecimals: 6,
  } as never);

// A wad of 22 significant digits: 1,234.567890123456789012.
const WAD_LONG = "1234567890123456789012";
CARDS["alchemix-redemption"] = () => alchemix(30, "redemption", { amount: WAD_LONG });
CARDS["alchemix-batch"] = () =>
  alchemix(31, "batch_liquidated", { amount: WAD_LONG, fee_in_yield: "1100000000000000000" });
CARDS["alchemix-shortfall"] = () =>
  alchemix(32, "fee_shortfall", { requested: "5678123456789012345678", paid: WAD_LONG });

CARDS["polaris-liquidation"] = () =>
  h(PolarisEventCard, {
    event: ev(43, "polaris", {
      eventType: "liquidate",
      market: "usdp",
      cdpId: "1",
      stableSymbol: "USDp",
      collChange: `-${LONG}`,
      debtChange: `-${LONG2}`,
      collBefore: LONG,
      debtBefore: LONG2,
      newColl: "0",
      newDebt: "0",
      collLiquidated: "1100.123456789012345678",
      debtLiquidated: LONG2,
      collSurplus: "134.444433334444444334",
      liquidator: "0x" + "43".repeat(20),
    }),
  } as never);

CARDS.llamalend = () =>
  h(LlamalendEventCard, {
    event: ev(44, "llamalend", {
      eventType: "borrow",
      controller: "0x" + "44".repeat(20),
      collateralSymbol: "WETH",
      collateralDecimals: 18,
      borrowedSymbol: "crvUSD",
      borrowedDecimals: 18,
      borrowedIsCrvusd: true,
      collateralDelta: LONG,
      debtDelta: LONG2,
      collateralAfter: "1235.367890123456789012",
      debtAfter: "5678.923456789012345678",
    }),
  } as never);

const pt = (a: string, symbol: string) => ({ address: "0x" + a.repeat(20), symbol, decimals: 18 });
CARDS.pendle = () =>
  h(PendleEventCard, {
    row: {
      block: 20_000_045,
      timestamp: 1_750_002_700,
      txHash: TX(45),
      txIndex: 1,
      logIndex: 2,
      router: "v4",
      event: "SwapPtAndToken",
      kind: "buy-pt",
      role: "both",
      market: "0x" + "4a".repeat(20),
      legs: [
        { leg: "pt", token: null, amount: wad(LONG2) },
        { leg: "token", token: "0x" + "4f".repeat(20), amount: `-${wad(LONG)}` },
      ],
      syEquivalent: wad("1100.8"),
      syToAsset: "1100000000000000000",
      asset: null,
      impliedApy: 0.05,
      partial: false,
    },
    tokens: {
      market: pt("4a", "PENDLE-LPT"),
      sy: pt("4b", "SY-weETH"),
      pt: pt("4c", "PT-weETH"),
      yt: pt("4d", "YT-weETH"),
      yieldToken: pt("4e", "weETH"),
      asset: { ...pt("4f", "WETH"), type: "token", syDecimals: 18 },
      expiry: 1_790_000_000,
    },
    meta: { ["0x" + "4f".repeat(20)]: { symbol: "WETH", decimals: 18 } },
    side: "wallet",
    isLast: true,
  } as never);

// f(x)'s cell path: the row states no debt before, so useFxSheet answers undefined and the cells draw, with a
// collateral move over 1,000 whose float difference carries noise (1001.1 − 0.8).
CARDS["fx-cells"] = () =>
  h(FxEventCard, {
    event: ev(46, "fx", {
      eventType: "operate",
      pool: "wsteth",
      poolSymbol: "wstETH",
      positionId: 2,
      collDelta: "1000.3",
      debtDelta: "0.3",
      collBefore: "0.8",
      collAfter: "1001.1",
      debtAfter: "1.1",
      impliedDebtAfter: "1.1",
    }),
  } as never);

/** The latest block's prices a page publishes, for a card turned to the today basis. */
function TodayPrices({ children }: { children: ReactNode }) {
  usePublishTodayPrices(
    ["WETH", "ETH"]
      .map((symbol) => ({ symbol, price: 2500 }))
      .concat(["BOLD", "USDaf", "bvUSD", "ebUSD", "USDp", "fxUSD"].map((symbol) => ({ symbol, price: 1 }))),
  );
  return children;
}
// A fork's adjust whose debt is over 1,000 on both sides, drawn with the latest block's prices published, for the
// one-key check. The dollar restating is asserted on the "ledger-today" card.
CARDS["asymmetry-today"] = () =>
  h(
    TodayPricesProvider,
    null,
    h(TodayPrices, {
      children: h(AsymmetryEventCard, {
        event: ev(47, "asymmetry", { ...forkData("adjust"), priceAtBlock: { usd: 2400, source: "oracle" } }),
      } as never),
    }),
  );

/** A ledger cell with a before of 1,000 or more, as the Liquity forks' grid builds it (liquity-fork-state-stats.tsx:
 *  the value at the grid's grouped precision, the dollars at the event's price before and after, the transition from
 *  the row's strings), drawn through both cell builders: chainTruthCells (the forks, chain-truth-event.tsx) and
 *  useChainTruthCells (chain-truth-cells.tsx). The card's price row names WETH, so it turns to the today basis. */
const testProv = (summary: string): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  summary,
  contract: { name: "Test market" },
  verify: { kind: "none", text: "a test figure" },
});
const ledgerStat = (key: string): ChainTruthStat & { key: string } => ({
  key,
  label: `Collateral (${key})`,
  ledger: "collateral",
  value: "12,000.00",
  symbol: "WETH",
  prov: testProv(`WETH collateral after this event (${key}).`),
  usd: { value: 12_000 * 2400, prov: testProv(`Collateral after, in USD (${key}).`) },
  usdBefore: { value: 10_000 * 2400, prov: testProv(`Collateral before, in USD (${key}).`) },
  transition: reconstructTransition({
    after: "12000",
    change: "2000",
    changeProv: testProv(`WETH collateral moved (${key}).`),
    beforeProv: testProv(`WETH collateral before (${key}).`),
  }),
});
const TEST_OFF = { off: "Not on this test card.", standard: "S129" } as const;
function LedgerTodayCard() {
  const hookCells = useChainTruthCells([ledgerStat("cells")]);
  const cells = [...chainTruthCells([ledgerStat("event")]), ...hookCells];
  const head: ChainTruthRowSpec = {
    sameBlock: { off: "No same-block place on a test card.", standard: "S104" },
    label: "Adjust",
    deltas: [],
  };
  const slots: EventCardSlots = {
    event: { id: "ledger-today", family: "test", txHash: TX(48), blockNumber: 20_000_048, timestamp: 1_750_002_880 },
    spine: { icon: "no-change", isLast: true },
    head,
    caption: "Adjust",
    ledgers: TEST_OFF,
    explainer: { body: null },
    learnMore: TEST_OFF,
    cells,
    price: { prices: [{ symbol: "WETH", usd: 2400 }] },
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["ledger-today"] = () => h(TodayPricesProvider, null, h(TodayPrices, { children: h(LedgerTodayCard) }));

CARDS["frankencoin-challenge"] = () =>
  h(FrankencoinEventCard, {
    event: ev(33, "frankencoin", {
      eventType: "challenge_succeeded",
      hub: "v2",
      position: "0x" + "15".repeat(20),
      collateralToken: "0x" + "16".repeat(20),
      collateralSymbol: "WETH",
      collateralDecimals: 18,
      challengeSize: "2.469135780246913578",
      acquiredCollateral: "1.234567890123456789",
      bid: LONG,
    }),
  } as never);

CARDS["moonwell-liquidation"] = () =>
  h(MoonwellEventCard, {
    event: ev(34, "moonwell", {
      eventType: "liquidation",
      market: "MOONWELL_USDC",
      marketSymbol: "USDC",
      side: "debt",
      assetsDelta: `-${LONG}`,
      debtBefore: "2000.8",
      debtAfter: "766.232109876543210988",
      collateralMarket: "MOONWELL_WETH",
      collateralSymbol: "WETH",
      seizeTokens: "61728.39450617283945",
      liquidator: "0x" + "34".repeat(20),
    }),
  } as never);

/** A Liquity V2 state: amounts as numbers with their wad strings, as the timeline serves them. */
const lqState = (debt: string, coll: string) => ({
  debt: Number(debt),
  coll: Number(coll),
  stake: Number(coll),
  annualInterestRate: 5,
  collateralRatio: 200,
  collateralInUsd: Number(coll) * 2500,
  raw: { debt: wad(debt), coll: wad(coll), annualInterestRate: "50000000000000000" },
});
/** A plain decimal as an 18-decimal integer string. */
function wad(d: string): string {
  const neg = d.startsWith("-");
  const [i, f = ""] = d.replace("-", "").split(".");
  const s = (i + f.padEnd(18, "0").slice(0, 18)).replace(/^0+(?=\d)/, "");
  return neg ? `-${s}` : s;
}
CARDS["liquity-v2"] = () =>
  h(LiquityEventCard, {
    event: ev(35, "liquity-v2-troves", {
      eventType: "trove",
      operation: "adjustTrove",
      troveId: "1",
      collateralType: "WETH",
      collateralPrice: 2500,
      protocolName: "liquity-v2",
      assetType: "BOLD",
      stateBefore: lqState("2000.8", "0.8"),
      stateAfter: lqState("2001.1", "1235.367890123456789012"),
      isInBatch: false,
      isZombieTrove: false,
      blockGrouping: { isGrouped: false, sameBlockCount: 1, sameBlockIndex: 1 },
      troveOperation: {
        annualInterestRate: 5,
        debtIncreaseFromRedist: 0,
        debtIncreaseFromUpfrontFee: 0,
        debtChangeFromOperation: 0.3,
        collIncreaseFromRedist: 0,
        collChangeFromOperation: Number(LONG),
        raw: {
          annualInterestRate: "50000000000000000",
          debtIncreaseFromRedist: "0",
          debtIncreaseFromUpfrontFee: "0",
          debtChangeFromOperation: wad("0.3"),
          collIncreaseFromRedist: "0",
          collChangeFromOperation: wad(LONG),
        },
      },
    }),
  } as never);

/** A Liquity V2 fork's adjustment, in the forks' flat shape. */
const forkData = (eventType: string) => ({
  eventType,
  collateralSymbol: "WETH",
  collDelta: LONG,
  debtDelta: "0.3",
  collBefore: "0.8",
  collAfter: "1235.367890123456789012",
  debtBefore: "2000.8",
  debtAfter: "2001.1",
  interestRate: "0.05",
  isBatched: false,
  operation: "adjustTrove",
});
CARDS.asymmetry = () => h(AsymmetryEventCard, { event: ev(36, "asymmetry", forkData("adjust")) } as never);
CARDS.basedollar = () => h(BasedollarEventCard, { event: ev(37, "basedollar", forkData("adjust")) } as never);
CARDS.ebisu = () => h(EbisuEventCard, { event: ev(38, "ebisu", forkData("adjust")) } as never);

CARDS.cow = () =>
  h(CowTradeCard, {
    trade: {
      id: `${TX(39)}:3`,
      blockNumber: 20_000_039,
      timestamp: 1_750_002_340,
      txHash: TX(39),
      txIndex: 1,
      logIndex: 3,
      txFrom: "0x" + "39".repeat(20),
      owner: WALLET,
      sellToken: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      buyToken: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      sellAmount: wad(LONG),
      buyAmount: "5678123456",
      feeAmount: "1100000000000000",
      orderUid: "0x01",
      validTo: null,
      settlementTrades: 1,
    },
    sell: { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", symbol: "WETH", decimals: 18 },
    buy: { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6 },
    isLast: true,
  } as never);

CARDS["sky-savings"] = () =>
  h(SkySavingsEventCard, {
    event: ev(40, "sky-savings", {
      eventType: "deposit",
      holder: WALLET,
      counterparty: WALLET,
      actor: WALLET,
      sharesDelta: wad("1100.123456789012345678"),
      usds: wad(LONG),
      usdsSource: "log",
      chi: "1122222222222222222222222222",
      ssr: "1000000001847694957439350562",
      sharesAfter: wad("1100.923456789012345678"),
      valueAfter: wad("1235.367890123456789012"),
      usdsInAfter: wad("1235.367890123456789012"),
      usdsOutAfter: "0",
      earnedAfter: "0",
      referral: null,
    }),
    previous: null,
  } as never);

CARDS.pwn = () =>
  h(PwnEventCard, {
    event: ev(41, "pwn", {
      eventType: "created",
      loanId: "1",
      version: "v1.3",
      lender: "0x" + "41".repeat(20),
      borrower: WALLET,
      collateralCategory: "ERC20",
      collateralSymbol: "WETH",
      collateralAsset: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      collateralAmount: LONG,
      creditSymbol: "USDC",
      creditAsset: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      creditAmount: LONG2,
      loanRepayAmount: "5678.923456789012345678",
      isOpen: true,
    }),
  } as never);
CARDS["pwn-extended"] = () =>
  h(PwnEventCard, {
    event: ev(42, "pwn", {
      eventType: "extended",
      loanId: "1",
      version: "v1.3",
      lender: "0x" + "41".repeat(20),
      borrower: WALLET,
      creditSymbol: "USDC",
      creditAsset: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      creditAmount: LONG2,
      collateralCategory: "ERC20",
      collateralSymbol: "WETH",
      collateralAsset: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      collateralAmount: LONG,
      originalDefaultTimestamp: "1752000000",
      extendedDefaultTimestamp: "1754592000",
      extendedBy: "0x" + "41".repeat(20),
    }),
  } as never);

const lidoRows = (lidoSample as unknown as { history: { rows: LidoHistoryRow[]; owner: string; checkpoint: number } })
  .history;
const lidoKinds = transferKinds(lidoRows.rows);
// One row of each kind the sample holds.
lidoRows.rows.forEach((row, i) => {
  const kind = lidoKinds[i];
  const key = `lido-${kind}`;
  if (CARDS[key]) return;
  CARDS[key] = () => h(LidoTransferCard, { row, kind, read: lidoRows, id: `${row.txHash}:${row.logIndex}` } as never);
});

/** Cards with an event head the harness does not draw, and explorers with none, each with why. */
export const NOT_RENDERED: Record<string, string> = {
  euler: "no event card: position and wallet cards only",
  uniswap: "no event card: position cards only",
  aerodrome: "no event card: position cards only",
  balancer: "no event card: position cards only",
  "fluid-base": "no event card: position and wallet cards only",
  "liquity-v2 stability pool, V1 stability pool and staking, redeemer, delegate runs, surplus claims":
    "row shapes of their kind (sp-event-card, v1-sp-event-card, v1-staking-event-card, redeemer-event-card, delegate-adjust-run-card, coll-surplus-claim-card); no fixture built for them",
  "cow aave swap": "cow-aave-swap-card reads a settlement's Aave legs; no fixture built for it",
};

class Boundary extends Component<{ name: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.error) return h("div", { "data-render-error": this.props.name }, this.state.error);
    return this.props.children;
  }
}

const root = createRoot(document.getElementById("root")!);
flushSync(() =>
  root.render(
    h(
      AppRouterContext.Provider,
      { value: router as never },
      h(
        PathnameContext.Provider,
        { value: "/test" },
        h(
          SearchParamsContext.Provider,
          { value: new URLSearchParams() as never },
          h(
            PathParamsContext.Provider,
            { value: {} },
            // Each card twice: on its event page (the explanation and the figures together) and as a timeline row
            // (its head and spine, opened, one tab at a time).
            ...Object.entries(CARDS).flatMap(([key, Card], i) => [
              h(
                "section",
                { key: `${key}|page`, "data-family-card": `${key}|page` },
                h(Boundary, { name: key, children: h(EventPageContext.Provider, { value: shell(i + 1) }, h(Card)) }),
              ),
              h(
                "section",
                { key: `${key}|timeline`, "data-family-card": `${key}|timeline` },
                h(Boundary, { name: key, children: h(Card) }),
              ),
            ]),
          ),
        ),
      ),
    ),
  ),
);

(window as unknown as { probe: unknown }).probe = {
  cards: Object.keys(CARDS).flatMap((k) => [`${k}|page`, `${k}|timeline`]),
  notRendered: NOT_RENDERED,
  arm() {
    provInspector.setArmed(true);
  },
  /** The pinned card registry's entries, and whether it keys event-scoped. */
  entries() {
    const pin = provInspector.getPin();
    if (!pin) return null;
    return {
      eventScoped: pin.registry.eventScoped,
      entries: pin.registry.getEntries().map((e) => ({
        id: e.id,
        label: receiptLabel(e.info),
        value: e.value,
        symbol: e.symbol,
        echo: !!e.echo,
      })),
    };
  },
};
