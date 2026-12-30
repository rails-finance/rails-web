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
import { useFluidHeadSpec } from "@/components/protocol/fluid/fluid-event-header";
import { useFluidCells } from "@/components/protocol/fluid/fluid-cells";
import { compoundV2HeadSpec } from "@/components/protocol/compound-v2/compound-v2-event-header";
import { useCompoundV2Cells } from "@/components/protocol/compound-v2/compound-v2-event-detail";
import { useMoonwellHeadSpec } from "@/components/protocol/moonwell/moonwell-event-header";
import { useMoonwellCells } from "@/components/protocol/moonwell/moonwell-event-detail";
import { MapleEventCard } from "@/components/protocol/maple/maple-event-card";
import { MakerDAOEventCard } from "@/components/protocol/makerdao/makerdao-event-card";
import { FrankencoinEventCard } from "@/components/protocol/frankencoin/frankencoin-event-card";
import { FxEventCard } from "@/components/protocol/fx/fx-event-card";
import { LiquityV1EventCard } from "@/components/protocol/liquity-v1/liquity-v1-event-card";
import { liquityV1HeadSpec } from "@/components/protocol/liquity-v1/liquity-v1-event-header";
import { useLiquityV1Opened } from "@/components/protocol/liquity-v1/liquity-v1-event-detail";
import { useLiquityV1Sheet } from "@/components/protocol/liquity-v1/liquity-v1-sheet";
import { useLiquityV1EventReadState, useLiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";
import { redemptionSplit } from "@/lib/liquity-v1/event-figures";
import { EventSheetView, sheetUsd, type EventSheet } from "@/components/shared/event-sheet";
import { sheetSideBullets } from "@/components/shared/timeline-run-card";
import { EventPaneRoot, useEventPane, useFigureTab, type EventPane } from "@/components/shared/event-pane";
import { EventCaptionContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";
import { LiquityV1EventExplainer } from "@/components/protocol/liquity-v1/liquity-v1-event-explainer";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { PolarisEventCard } from "@/components/protocol/polaris/polaris-event-card";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { AlchemixEventCard } from "@/components/protocol/alchemix/alchemix-event-card";
import { LiquityEventCard } from "@/components/protocol/liquity/liquity-event-card";
import { AsymmetryEventCard } from "@/components/protocol/asymmetry/asymmetry-event-card";
import { BasedollarEventCard } from "@/components/protocol/basedollar/basedollar-event-card";
import { EbisuEventCard } from "@/components/protocol/ebisu/ebisu-event-card";
import { CowTradeCard } from "@/components/protocol/cow/cow-trade-card";
import { SkySavingsEventCard } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { PwnEventCard } from "@/components/protocol/pwn/pwn-event-card";
import { LidoTransferCard } from "@/components/protocol/lido/lido-transfer-card";
import { transferKinds, type LidoHistoryRead } from "@/lib/lido/history";
import lidoSample from "../fixtures/lido-history/sample.json";
import { LlamalendEventCard } from "@/components/protocol/llamalend/llamalend-event-card";
import { PendleEventCard } from "@/components/protocol/pendle/pendle-event-card";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { FIXTURE_ACCOUNTS, fixtureTimeline } from "@/lib/lido-lend/fixtures";
import { buildLidoLendTimeline } from "@/lib/lido-lend/rows";
import { useAaveV4HeadSpec } from "@/components/protocol/aave-v4/aave-v4-head";
import { AaveV4EventExplainer } from "@/components/protocol/aave-v4/aave-v4-event-explainer";
import type { AaveV4Event } from "@/lib/aave-v4/event-prose";
import { LiquityV2DepositEventCard } from "@/components/protocol/liquity/sp-event-card";
import { LiquityV1DepositEventCard } from "@/components/protocol/liquity/v1-sp-event-card";
import { LiquityV1StakeEventCard } from "@/components/protocol/liquity/v1-staking-event-card";
import { LiquityV2RedemptionCard } from "@/components/protocol/liquity/redeemer-event-card";
import { DelegateAdjustRunCard } from "@/components/protocol/liquity/delegate-adjust-run-card";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CowAaveSwapCard } from "@/components/protocol/cow/cow-aave-swap-card";
import { FlowMomentCard } from "@/components/shared/flow-moment-card";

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
/** The challenge read's shortfall legs: zero, or a shortfall the reserve covered (the "frankencoin-shortfall" card). */
const shortfallOf = (tx: string | null) =>
  tx === TX(49)
    ? { shortfall: "12.345678901234567891", shortfallFromReserve: "12.345678901234567891", shortfallMinted: "0" }
    : { shortfall: "0", shortfallFromReserve: "0", shortfallMinted: "0" };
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
            ...shortfallOf(url.searchParams.get("tx")),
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
// Liquity V1's receipt read and its CollSurplusPool read, for a full redemption (TX(66)), a draw (TX(67)), a draw
// whose row carries the received and the fee (TX(68)) and a draw in Recovery Mode, which logs no
// LUSDBorrowingFeePaid (TX(69)), and the price for a surplus claim (TX(70)); null for every other transaction, which
// the card takes as a failed read.
const V1_FULL_REDEMPTION = TX(66);
const V1_DRAW = TX(67);
const V1_DRAW_CTX = TX(68);
const V1_CTX_RECEIVED = "4321.987654321098765432";
const V1_CTX_FEE = "21.609938271605493827";
const V1_DRAW_RECOVERY = TX(69);
const V1_RECOVERY_RECEIVED = "3456.789012345678901234";
const V1_CLAIM = TX(70);
// An open and a draw in one transaction (TX(74), a proxy's open-then-adjust): the read sums the transaction's mints
// and fees to the owner, and the index places no fee on either row (two draws in one transaction).
const V1_TWO_DRAWS = TX(74);
// A full redemption whose CollSurplusPool credit (TX(75)) comes from an in-transaction price of $2,499.50, where the
// row carries the block-end $2,500: 5678.123456789012345678 LUSD ÷ 2,499.5 is 2.271703723460296997 ETH taken, against
// 2.271249382715604938 over $2,500, and the pool credited the rest of the 3.506172839506172839.
const V1_FULL_REDEMPTION_READ = TX(75);
const v1Read = (tx: string | null, f: Record<string, unknown>) => ({
  txHash: tx,
  blockNumber: 20_000_066,
  priceUsd: 2500,
  sender: WALLET,
  gas: null,
  borrowingFee: null,
  lusdMintedToOwner: "0",
  lusdBurnedFromOwner: "0",
  reserveMinted: "0",
  reserveBurned: "0",
  ethToOwner: "0",
  liquidation: null,
  ...f,
});
ANSWERS.push([
  "/api/chain/liquity-v1/event",
  (url) => {
    const tx = url.searchParams.get("tx");
    if (tx === V1_FULL_REDEMPTION || tx === V1_FULL_REDEMPTION_READ) return v1Read(tx, { reserveBurned: "200" });
    if (tx === V1_DRAW)
      return v1Read(tx, { borrowingFee: "25.123456789012345678", lusdMintedToOwner: "5000.123456789012345678" });
    if (tx === V1_DRAW_CTX) return v1Read(tx, { borrowingFee: V1_CTX_FEE, lusdMintedToOwner: V1_CTX_RECEIVED });
    if (tx === V1_DRAW_RECOVERY) return v1Read(tx, { lusdMintedToOwner: V1_RECOVERY_RECEIVED });
    if (tx === V1_CLAIM) return v1Read(tx, {});
    if (tx === V1_TWO_DRAWS)
      return v1Read(tx, {
        borrowingFee: "15.005555555550555555",
        lusdMintedToOwner: "3001.11111111011111111",
        reserveMinted: "200",
      });
    return null;
  },
]);
ANSWERS.push([
  "/api/chain/liquity-family/coll-surplus",
  (url) => {
    const tx = url.searchParams.get("tx");
    const raw =
      tx === V1_FULL_REDEMPTION ? "1234923456790567901" : tx === V1_FULL_REDEMPTION_READ ? "1234469116045875842" : null;
    return raw
      ? {
          blockNumber: 20_000_100,
          pool: "0x" + "66".repeat(20),
          surplusRaw: raw,
          balanceRaw: raw,
          claimableRaw: raw,
          decimals: 18,
          claimed: null,
        }
      : null;
  },
]);
// Aave V3's position-state read for an event (TX(90), TX(92)) and the transaction before it (TX(91), TX(93)), so the
// sheet draws its Limits panel with each change since the previous event. The account's still-borrowable room is
// $2,000.0987 after the event: $999.9013 down from the previous event's $3,000 (TX(90)), and no change from the same
// room (TX(92)). Any other transaction's read is refused, as every Aave card's was before.
const AAVE_PREV = { [TX(90)]: TX(91), [TX(92)]: TX(93) } as Record<string, string>;
const WETH_ADDR = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const USDC_ADDR = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const aaveLeg = (before: string, after: string) => ({
  before,
  after,
  scaledBefore: before,
  scaledAfter: after,
  index: "1" + "0".repeat(27),
  rduBlock: 20_000_000,
  rduTxHash: TX(1),
  rduTimestamp: 1_750_000_000,
  rate: "0",
});
const aaveAccount = (collateralBase: string) => {
  // Debt $1,000 against the collateral at an 80% LTV and an 85% threshold.
  const coll = Number(collateralBase) / 1e8;
  return {
    totalCollateralBase: collateralBase,
    totalDebtBase: "100000000000",
    ltvBps: 8000,
    liquidationThresholdBps: 8500,
    healthFactor: String(BigInt(Math.round(((coll * 0.85) / 1000) * 1e4)) * BigInt(10) ** BigInt(14)),
  };
};
const aaveState = (tx: string, block: number, weth: [string, string], before: string, after: string) => ({
  wallet: WALLET,
  market: "0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2",
  marketKey: "core",
  block,
  txHash: tx,
  txIndex: 0,
  blockTimestamp: 1_750_000_000 + (block - 20_000_000) * 60,
  complete: true,
  reserves: [
    {
      reserve: WETH_ADDR,
      symbol: "WETH",
      decimals: 18,
      supply: aaveLeg(...weth),
      debt: aaveLeg("0", "0"),
      collateral: { before: true, after: true },
      priceBase: "250000000000",
      ltvBps: 8000,
      liquidationThresholdBps: 8500,
      inEmode: false,
    },
    {
      reserve: USDC_ADDR,
      symbol: "USDC",
      decimals: 6,
      supply: aaveLeg("0", "0"),
      debt: aaveLeg("1000000000", "1000000000"),
      collateral: { before: false, after: false },
      priceBase: "100000000",
      ltvBps: 7500,
      liquidationThresholdBps: 7800,
      inEmode: false,
    },
  ],
  emode: { before: 0, after: 0, categories: {} },
  account: { before: aaveAccount(before), after: aaveAccount(after) },
  sources: {
    balances: "scaled-deltas",
    settings: "pool-events",
    market: "chain-read-at-block",
    marketReadBlock: block,
    poolRevision: null,
  },
  notes: [],
});
ANSWERS.push([
  "/api/aave-v3/position-state",
  (url) => {
    const tx = url.searchParams.get("tx") ?? "";
    const block = Number(url.searchParams.get("block"));
    // The event withdraws 0.5 WETH; the previous transaction supplied the 2 WETH it starts from.
    if (AAVE_PREV[tx]) return aaveState(tx, block, [wad("2"), wad("1.5")], "500000000000", "375012345678");
    if (tx === TX(91)) return aaveState(tx, block, ["0", wad("2")], "0", "500000000000");
    // The same room as the event leaves: the change is zero.
    if (tx === TX(93)) return aaveState(tx, block, ["0", wad("2")], "0", "375012345678");
    return undefined;
  },
]);
window.fetch = async (input: RequestInfo | URL) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  const hit = ANSWERS.find(([path]) => url.pathname === path);
  // A handler with no answer for the request (undefined) refuses it as an unknown path does.
  const body = hit?.[1](url);
  return body !== undefined
    ? new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })
    : new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
};

const lidoLend = (): LidoLendEvent[] =>
  (buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)!)!.events as LidoLendEvent[]).slice(0, 3);

/** Each card, by the family it stands for. */
export /** A Polaris card in the August testnet's context, as its route's layout draws it. */
const onPolaris = (props: Parameters<typeof PolarisEventCard>[0]) =>
  h(PolarisDeploymentProvider, { apiId: POLARIS_2026_08.apiId, children: h(PolarisEventCard, props) });

const CARDS: Record<string, () => ReactNode> = {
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
  // A withdrawal read with the transaction before it: the sheet's Limits panel states each change since then.
  ...Object.fromEntries(
    [
      ["aave-v3-prev", 90],
      ["aave-v3-prev-flat", 92],
    ].map(([key, n]) => [
      key,
      () =>
        h(AaveV3CtEventCard, {
          event: ev(n as number, "aave-v3", {
            eventType: "withdraw",
            amount: "0.5",
            reserveSymbol: "WETH",
            reserve: WETH_ADDR,
            supplyBefore: "2",
            supplyAfter: "1.5",
          }),
          market: "core",
          previous: { blockNumber: 20_000_000 + (n as number) - 50, txHash: TX((n as number) + 1) },
        } as never),
    ]),
  ),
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
        previousRateAtBlock: "1.0998",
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
    onPolaris({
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
  onPolaris({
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

// The two with their block's price: the row's price, and the liquidation's valued block.
CARDS["polaris-priced"] = () =>
  onPolaris({
    event: ev(80, "polaris", {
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
      priceAtBlock: { pethInDebt: 4861.78, raw: "4861780000000000000000" },
    }),
  } as never);
CARDS["polaris-liquidation-priced"] = () =>
  onPolaris({
    event: ev(81, "polaris", {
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
      collateralComp: "0.1",
      priceAtBlock: { pethInDebt: 4861.78, raw: "4861780000000000000000" },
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
    price: { prices: [{ symbol: "WETH", usd: 2400, info: testProv("WETH price at this event.") }] },
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["ledger-today"] = () => h(TodayPricesProvider, null, h(TodayPrices, { children: h(LedgerTodayCard) }));

/** A group's merged debt side in dollars alone, drawn with the explanation's "went from … to …" bullet
 *  (sheetSideBullets): the bullet echoes the sheet's before and total on their cents. */
const usdSide = (cents: number, what: string) => ({ text: sheetUsd(cents), cents, info: testProv(`${what}, in USD.`) });
const runUsdSheet = (before: number, after: number): EventSheet => ({
  sides: [
    {
      side: "debt",
      icons: [],
      carry: [
        {
          key: "last",
          label: "Last event",
          usd: usdSide(Math.round((before - 10) * 100) / 100, "Debt at the last event"),
        },
        { key: "interest", label: "Interest", usd: usdSide(10, "Interest since the last event") },
      ],
      before: { key: "before", label: "Before", usd: usdSide(before, "Debt before these events") },
      rows: [],
      total: usdSide(after, "Debt after these events"),
    },
  ],
  panels: [],
});
const RUN_USD_SHEET = runUsdSheet(2000.8, 2201.21);
function RunUsdCard() {
  const slots: EventCardSlots = {
    event: { id: "run-usd", family: "test", txHash: TX(80), blockNumber: 20_000_080, timestamp: 1_750_002_880 },
    spine: { icon: "no-change", isLast: true },
    head: { label: "Adjust", deltas: [] } as never,
    caption: "Adjust",
    ledgers: TEST_OFF,
    cells: [],
    explainer: {
      body: h(
        "div",
        null,
        h(EventSheetView, { sheet: RUN_USD_SHEET, breakdown: true }),
        ...sheetSideBullets(RUN_USD_SHEET, new Set()),
      ),
    },
    learnMore: TEST_OFF,
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["run-usd"] = () => h(RunUsdCard);

/** The quiet-day moment card (flow-moment-card.tsx) at the close of a day between events: two collateral assets at
 *  the day's prices, WETH grown by its index (its held and interest rows), and a BOLD debt at its $1 face built at
 *  its rate. Each dollar cell keys on its cents, the face cell on its token figure. `unit`: the model's figures are
 *  USDC units (a FlowUnit), and the cells key on the units they print. */
const MOMENT_DAY = 20_010;
const momentRow = (side: "collateral" | "debt", symbol: string, amount: number, usd: number, price: number) => ({
  side,
  symbol,
  amount,
  usd,
  priced: { day: MOMENT_DAY, series: true, price, block: 20_000_010 },
});
const momentAsset = (
  side: "collateral" | "debt",
  symbol: string,
  f: { recorded: number; tokens: number; usd: number | null; price: number | null; rowUsd: number; rowPrice: number },
  g?: { interest: number; interestUsd: number; heldUsd: number; anchor: number; index: number },
) => ({
  symbol,
  recorded: f.recorded,
  tokens: f.tokens,
  usd: f.usd,
  price: f.price,
  row: momentRow(side, symbol, f.tokens, f.rowUsd, f.rowPrice),
  grown: g
    ? {
        recorded: f.recorded,
        recordedDay: MOMENT_DAY - 5,
        anchor: g.anchor,
        index: g.index,
        indexDay: MOMENT_DAY,
        basis: "reserve-data",
      }
    : null,
  interest: g?.interest ?? null,
  interestUsd: g?.interestUsd ?? null,
  heldUsd: g ? g.heldUsd : f.usd,
});
function momentFixture(unit: boolean, face = false) {
  // In a unit model every figure is the token in 10^-scale units: 6, or the 1 a peak of about 1,234 takes
  // (unitScaleFor) where the debt is a $1-face side.
  const scale = face ? 1 : 6;
  const k = unit ? 10 ** scale : 1;
  const weth = momentAsset(
    "collateral",
    "WETH",
    { recorded: 1.2, tokens: 1.234567, usd: 3086.42 * k, price: 2500, rowUsd: 3086.42 * k, rowPrice: 2500 },
    { interest: 0.034567, interestUsd: 86.42 * k, heldUsd: 3000 * k, anchor: 1, index: 1.028805833333 },
  );
  const wsteth = momentAsset("collateral", "wstETH", {
    recorded: 0.8,
    tokens: 0.8,
    // A figure off the cent (0.8 at 2,900.62): the face is drawn from its cents, $2,320.50.
    usd: 2320.496 * k,
    price: 2900.62,
    rowUsd: 2320.496 * k,
    rowPrice: 2900.62,
  });
  // 2,000.496 BOLD: to the cent 2,000.50, so the carry cell and the total each read $2,001.
  const bold = momentAsset("debt", "BOLD", {
    recorded: 2000.2,
    tokens: 2000.496,
    usd: null,
    price: null,
    rowUsd: 2000.5,
    rowPrice: 1.000161714,
  });
  // A $1-face side in a token unit (PWN, Alchemix, Maple): 1,234.4951 USDC, to the cent 1,234.50.
  const usdc = momentAsset("debt", "USDC", {
    recorded: 1234.2,
    tokens: 1234.4951,
    usd: null,
    price: null,
    rowUsd: 1234.4951 * k,
    rowPrice: 1,
  });
  const moment = {
    endTs: (MOMENT_DAY + 1) * 86_400 - 1,
    day: MOMENT_DAY,
    stop: 10,
    lastDay: MOMENT_DAY - 5,
    nextDay: null,
    last: null,
    accrual: { rate: 5.9, seconds: 5 * 86_400, factor: 1.000161714 },
    sides: {
      collateral: { assets: [weth, wsteth], face: false, priced: true, held: 5406.916 * k },
      debt: face
        ? { assets: [usdc], face: true, priced: true, held: 1234.4951 * k }
        : { assets: [bold], face: !unit, priced: true, held: 2000.496 * k },
    },
  };
  const model = {
    ...(unit ? { unit: { symbol: "USDC", scale } } : {}),
    buckets: [
      { key: "supply", label: "Supplied", side: "collateral", dir: "in" },
      { key: "borrow", label: "Borrowed", side: "debt", dir: "in" },
    ],
    start: (MOMENT_DAY - 10) * 86_400_000,
    ticks: [],
    daily: true,
    labels: { collateral: "Collateral", debt: "Debt" },
    words: { moment: unit && !face ? {} : { face: ["debt"] } },
  };
  return { moment, model };
}
for (const [name, unit, face] of [
  ["flow-moment", false, false],
  ["flow-moment-unit", true, false],
  ["flow-moment-unit-face", true, true],
] as const)
  CARDS[name] = () =>
    h(FlowMomentCard, {
      ...momentFixture(unit, face),
      prev: null,
      next: null,
      today: MOMENT_DAY + 3,
      flash: false,
    } as never);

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
      // 16 significant digits at 8 decimals: a float keeps 15 (12,345,678.1234568).
      seizeTokens: "12345678.12345678",
      liquidator: "0x" + "34".repeat(20),
    }),
  } as never);

CARDS["compound-v2-liquidation"] = () =>
  h(CompoundV2EventCard, {
    event: ev(78, "compound-v2", {
      eventType: "liquidation",
      market: "usdc",
      marketSymbol: "USDC",
      side: "debt",
      assetsDelta: `-${LONG}`,
      debtBefore: "2000.8",
      debtAfter: "766.232109876543210988",
      collateralMarket: "eth",
      collateralSymbol: "ETH",
      seizeTokens: "12345678.12345678",
      liquidator: "0x" + "78".repeat(20),
    }),
  } as never);

/** A liquidation's title-mode head beside the card's cells, so the head's seized leg registers with the cell that
 *  repeats it. It guards the title-mode spec, which no live page draws: the event page draws no T1, and timeline
 *  rows use mode "row". */
function TitleHeadCard({
  n,
  family,
  head,
  cells,
}: {
  n: number;
  family: string;
  head: ChainTruthRowSpec;
  cells: EventCardSlots["cells"];
}) {
  const slots: EventCardSlots = {
    event: { id: `${TX(n)}:${n}`, family, txHash: TX(n), blockNumber: 20_000_000 + n, timestamp: 1 },
    spine: { icon: "warning", isLast: true },
    head,
    caption: "Liquidation",
    ledgers: TEST_OFF,
    cells,
    explainer: { body: h("p", null, "Liquidation") },
    learnMore: TEST_OFF,
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
function cellsInput(n: number, data: Record<string, unknown>) {
  return { ctx: data as never, txHash: TX(n), blockNumber: 20_000_000 + n, wallet: WALLET, eventId: `${TX(n)}:${n}` };
}
const seizeLiquidation = (market: string, sym: string, collMarket: string, collSym: string) => ({
  eventType: "liquidation",
  market,
  marketSymbol: sym,
  side: "debt",
  assetsDelta: `-${LONG}`,
  debtBefore: "2000.8",
  debtAfter: "766.232109876543210988",
  collateralMarket: collMarket,
  collateralSymbol: collSym,
  seizeTokens: "12345678.12345678",
});
function CompoundV2TitleCard() {
  const n = 80;
  const data = seizeLiquidation("usdc", "USDC", "eth", "ETH");
  const head = compoundV2HeadSpec({
    actionLabel: "Liquidation",
    ctx: data as never,
    txHash: TX(n),
    blockNumber: 20_000_000 + n,
  });
  const { cells } = useCompoundV2Cells({ ...cellsInput(n, data), eventTs: 1 });
  return h(TitleHeadCard, { n, family: "compound-v2", head, cells });
}
function MoonwellTitleCard() {
  const n = 81;
  const data = seizeLiquidation("MOONWELL_USDC", "USDC", "MOONWELL_WETH", "WETH");
  const head = useMoonwellHeadSpec({
    actionLabel: "Liquidation",
    ctx: data as never,
    txHash: TX(n),
    blockNumber: 20_000_000 + n,
  });
  const { cells } = useMoonwellCells({ ...cellsInput(n, data), eventTs: 1 });
  return h(TitleHeadCard, { n, family: "moonwell", head, cells });
}
function FluidTitleCard() {
  const n = 82;
  const data = { ...fluidLiquidation, vault: "0x" + "82".repeat(20) };
  const head = useFluidHeadSpec({
    actionLabel: "Liquidated",
    ctx: data as never,
    timestamp: 1,
    txHash: TX(n),
    blockNumber: 20_000_000 + n,
    wallet: WALLET,
  });
  const { cells } = useFluidCells({ ctx: data as never, txHash: TX(n), blockNumber: 20_000_000 + n, wallet: WALLET });
  return h(TitleHeadCard, { n, family: "fluid", head, cells });
}
CARDS["compound-v2-liquidation-title"] = () => h(CompoundV2TitleCard);
CARDS["moonwell-liquidation-title"] = () => h(MoonwellTitleCard);
CARDS["fluid-liquidation-title"] = () => h(FluidTitleCard);

// Seized and Cleared are before − after on the vault's two settled reads: 1000.1 − 999.9 and 5678.3 − 5678.1,
// each 0.2 by its strings and 0.200000000000045 and 0.199999999999818 by floats.
const fluidLiquidation = {
  eventType: "liquidated",
  vault: "0x" + "79".repeat(20),
  vaultId: 1,
  vaultType: 10000,
  supplySymbol: "WETH",
  borrowSymbol: "USDC",
  nftId: "1",
  liqSupplyBefore: "1000.1",
  liqSupplyAfter: "999.9",
  liqBorrowBefore: "5678.3",
  liqBorrowAfter: "5678.1",
  liquidator: "0x" + "7a".repeat(20),
  liqSource: "liquidate",
  oraclePriceAtBlock: {
    debtPerCol: 2500,
    source: "fluid-oracle-liquidate",
    oracle: "0x" + "7b".repeat(20),
    liquidationPenaltyPct: 1,
  },
};
CARDS["fluid-liquidation"] = () => h(FluidEventCard, { event: ev(79, "fluid", fluidLiquidation) } as never);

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

// A Liquity V2 adjust after a batched event (its batch's management fee known), with an upfront fee: the sheet's carry
// rows (the interest, its split into interest and fee, the debt before this event) and the upfront fee's row each
// state their dollars under receipts in dollars.
const LQ_FEE = "1.987654321098765432";
const LQ_MOVE = "1000.123456789012345678";
const lqOp = (move: string, fee: string) => ({
  annualInterestRate: 5,
  debtIncreaseFromRedist: 0,
  debtIncreaseFromUpfrontFee: Number(fee),
  debtChangeFromOperation: Number(move),
  collIncreaseFromRedist: 0,
  collChangeFromOperation: 0,
  raw: {
    annualInterestRate: "50000000000000000",
    debtIncreaseFromRedist: "0",
    debtIncreaseFromUpfrontFee: wad(fee),
    debtChangeFromOperation: wad(move),
    collIncreaseFromRedist: "0",
    collChangeFromOperation: "0",
  },
});
const lqTrove = (n: number, before: [string, string], after: [string, string], f: Record<string, unknown>) =>
  ev(n, "liquity-v2-troves", {
    eventType: "trove",
    operation: "adjustTrove",
    troveId: "1",
    collateralType: "WETH",
    collateralPrice: 2500,
    protocolName: "liquity-v2",
    assetType: "BOLD",
    stateBefore: lqState(...before),
    stateAfter: lqState(...after),
    isInBatch: false,
    isZombieTrove: false,
    blockGrouping: { isGrouped: false, sameBlockCount: 1, sameBlockIndex: 1 },
    ...f,
  });
CARDS["liquity-v2-carry"] = () =>
  h(LiquityEventCard, {
    // The debt after: 2,000.8 before, 0.6 accrued (0.5 interest, 0.1 fee at 5% and 1%), the move and the fee.
    event: lqTrove(95, ["2000.8", "1.5"], ["3003.511111110111111110", "1.5"], {
      troveOperation: lqOp(LQ_MOVE, LQ_FEE),
    }),
    previousEvent: lqTrove(94, ["1000", "1.5"], ["2000.8", "1.5"], {
      isInBatch: true,
      batchUpdate: { annualManagementFee: 1 },
      troveOperation: lqOp("1000.8", "0"),
    }),
  } as never);

// A Liquity V2 close that applied a pending redistribution (an operation that is neither an adjust nor a redistribution): the
// log's collateral move is the Trove's whole collateral, the redistribution's share included, which the sheet's event
// row states beside its Redistribution row; the head states the move plus the redistribution (after − before).
CARDS["liquity-v2-close-redist"] = () =>
  h(LiquityEventCard, {
    event: ev(75, "liquity-v2-troves", {
      eventType: "trove",
      operation: "closeTrove",
      troveId: "1",
      collateralType: "WETH",
      collateralPrice: 2500,
      protocolName: "liquity-v2",
      assetType: "BOLD",
      stateBefore: lqState("2000.8", "1.5"),
      stateAfter: lqState("0", "0"),
      isInBatch: false,
      isZombieTrove: false,
      blockGrouping: { isGrouped: false, sameBlockCount: 1, sameBlockIndex: 1 },
      troveOperation: {
        annualInterestRate: 5,
        debtIncreaseFromRedist: 10.5,
        debtIncreaseFromUpfrontFee: 0,
        debtChangeFromOperation: -2011.3,
        collIncreaseFromRedist: 0.123456789012345678,
        collChangeFromOperation: -1.623456789012345678,
        raw: {
          annualInterestRate: "50000000000000000",
          debtIncreaseFromRedist: wad("10.5"),
          debtIncreaseFromUpfrontFee: "0",
          debtChangeFromOperation: wad("-2011.3"),
          collIncreaseFromRedist: wad("0.123456789012345678"),
          collChangeFromOperation: wad("-1.623456789012345678"),
        },
      },
    }),
  } as never);

// A Liquity V2 redemption: 1,022 BOLD cleared for 0.4 WETH at $2,500, a profit of $22.
CARDS["liquity-v2-redemption"] = () =>
  h(LiquityEventCard, {
    event: lqTrove(96, ["3000", "2"], ["1978", "1.6"], {
      operation: "redeemCollateral",
      troveOperation: {
        annualInterestRate: 5,
        debtIncreaseFromRedist: 0,
        debtIncreaseFromUpfrontFee: 0,
        debtChangeFromOperation: -1022,
        collIncreaseFromRedist: 0,
        collChangeFromOperation: -0.4,
        raw: {
          annualInterestRate: "50000000000000000",
          debtIncreaseFromRedist: "0",
          debtIncreaseFromUpfrontFee: "0",
          debtChangeFromOperation: wad("-1022"),
          collIncreaseFromRedist: "0",
          collChangeFromOperation: wad("-0.4"),
        },
      },
    }),
  } as never);

// A redemption that cleared the Trove's whole debt and left 1.234567890123456789 WETH, read with WETH at $2,000 today.
CARDS["liquity-v2-redemption-zombie"] = () =>
  h(LiquityEventCard, {
    event: lqTrove(97, ["1022", "1.634567890123456789"], ["0", "1.234567890123456789"], {
      operation: "redeemCollateral",
      isZombieTrove: true,
      redemption: { ETHSent: 0.4, actualBoldAmount: 1022 },
      troveOperation: {
        annualInterestRate: 5,
        debtIncreaseFromRedist: 0,
        debtIncreaseFromUpfrontFee: 0,
        debtChangeFromOperation: -1022,
        collIncreaseFromRedist: 0,
        collChangeFromOperation: -0.4,
        raw: {
          annualInterestRate: "50000000000000000",
          debtIncreaseFromRedist: "0",
          debtIncreaseFromUpfrontFee: "0",
          debtChangeFromOperation: wad("-1022"),
          collIncreaseFromRedist: "0",
          collChangeFromOperation: wad("-0.4"),
        },
      },
    }),
    currentPrice: 2000,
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
// A Basedollar adjustment with TroveOperation's decomposition: the act's own moves, the upfront fee, a liquidated
// neighbour's redistribution landing on the same touch and the accrued interest left over.
CARDS["basedollar-operation"] = () =>
  h(BasedollarEventCard, {
    event: ev(71, "basedollar", {
      ...forkData("adjust"),
      collDelta: "2.234567900123456789",
      collBefore: "1.5",
      collAfter: "3.734567900123456789",
      debtDelta: "1014.999999887888888877",
      debtBefore: "2000.8",
      debtAfter: "3015.799999887888888877",
      operation: {
        debtFromOperation: "1000.123456789012345678",
        debtUpfrontFee: "1.987654321098765432",
        debtFromRedist: "12.345678901234567891",
        collFromOperation: "2.123456789012345678",
        collFromRedist: "0.111111111111111111",
        accruedInterest: "0.543209876543209876",
      },
    }),
  } as never);
// A Basedollar redemption with the branch's Redemption log and the fee the redeemer left in the Trove.
CARDS["basedollar-redemption"] = () =>
  h(BasedollarEventCard, {
    event: ev(72, "basedollar", {
      ...forkData("redeemCollateral"),
      collDelta: "-0.493827156049382715",
      collBefore: "2.5",
      collAfter: "2.006172843950617285",
      debtDelta: "-1234.567890123456789012",
      debtBefore: "3000.8",
      debtAfter: "1766.232109876543210988",
      priceAtBlock: { usd: 2500, source: "oracle" },
      redemption: {
        feeKeptColl: "0.001234567890123456",
        attempted: "5000.123456789012345678",
        actual: "4000.987654321098765432",
        collSent: "1.600395061728395061",
      },
    }),
  } as never);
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

const lidoRows = (lidoSample as unknown as { history: LidoHistoryRead }).history;
const lidoKinds = transferKinds(lidoRows.rows);
// One row of each kind the sample holds.
lidoRows.rows.forEach((row, i) => {
  const kind = lidoKinds[i];
  const key = `lido-${kind}`;
  if (CARDS[key]) return;
  CARDS[key] = () => h(LidoTransferCard, { row, kind, read: lidoRows, id: `${row.txHash}:${row.logIndex}` } as never);
});

CARDS["frankencoin-shortfall"] = () =>
  h(FrankencoinEventCard, {
    event: ev(49, "frankencoin", {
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

// An Aave V4 liquidation drawn as a timeline row and on its page; and the head of a liquidation and a supply in the
// event page's title mode, which the page draws only where the explanation states no first sentence, beside the
// explanation that echoes it.
const aaveV4Liquidation = {
  eventType: "liquidation",
  reserveSymbol: "USDC",
  reserveId: 2,
  spokeName: "Main",
  collateralSymbol: "WETH",
  liquidatedCollateralAmount: "1.234567890123456789",
  debtToCover: LONG2,
  amount: LONG2,
  supplyBefore: "2.5",
  supplyAfter: "1.265432109876543211",
  debtBefore: "6000.1",
  debtAfter: "321.976543210987654322",
};
CARDS["aave-v4-liquidation"] = () => h(AaveV4EventCard, { event: ev(50, "aave-v4", aaveV4Liquidation) } as never);
function AaveV4TitleCard({ n, data }: { n: number; data: Record<string, unknown> }) {
  const event = ev(n, "aave-v4", data) as unknown as AaveV4Event;
  const ctx = event.context.data;
  const head = useAaveV4HeadSpec({ ctx, txHash: event.txHash, blockNumber: event.blockNumber, mode: "title" });
  const slots: EventCardSlots = {
    event: { id: event.id, family: "aave-v4", txHash: event.txHash, blockNumber: event.blockNumber, timestamp: 1 },
    spine: { icon: "warning", isLast: true },
    head,
    caption: "Liquidation",
    ledgers: TEST_OFF,
    cells: [],
    explainer: { body: h(AaveV4EventExplainer, { ctx, event }) },
    learnMore: TEST_OFF,
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["aave-v4-title"] = () => h(AaveV4TitleCard, { n: 51, data: aaveV4Liquidation });
CARDS["aave-v4-supply-title"] = () =>
  h(AaveV4TitleCard, {
    n: 65,
    data: {
      eventType: "supply",
      amount: LONG,
      reserveSymbol: "WETH",
      reserveId: 1,
      spokeName: "Main",
      supplyBefore: "0.8",
      supplyAfter: "1235.367890123456789012",
    },
  });

// A Liquity V1 partial redemption at a captured price: the head's Reduced and Cleared legs, the sheet and the notes.
CARDS["liquity-v1-redemption"] = () =>
  h(LiquityV1EventCard, {
    event: ev(52, "liquity-v1", {
      eventType: "redemption",
      collDelta: `-${LONG}`,
      debtDelta: `-${LONG2}`,
      collBefore: "2000.8",
      collAfter: "766.232109876543210988",
      debtBefore: "8000.8",
      debtAfter: "2322.676543210987654322",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
    }),
  } as never);

// A Liquity V1 full redemption with both reads in hand: the head's surplus clause, the sheet's Surplus row and the
// notes key on the CollSurplusPool's credit; the notes' redeemed and reserve lines on the row's debt change.
CARDS["liquity-v1-full-redemption"] = () =>
  h(LiquityV1EventCard, {
    event: ev(66, "liquity-v1", {
      eventType: "redemption",
      collDelta: "-3.506172839506172839",
      debtDelta: "-5878.123456789012345678",
      collBefore: "3.506172839506172839",
      collAfter: "0",
      debtBefore: "5878.123456789012345678",
      debtAfter: "0",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
    }),
  } as never);
// The full redemption whose surplus read differs from LUSD ÷ the row's price (TX(75)): every site keys the ETH taken
// and the surplus on the read.
const V1_FULL_READ_ROW = {
  eventType: "redemption",
  collDelta: "-3.506172839506172839",
  debtDelta: "-5878.123456789012345678",
  collBefore: "3.506172839506172839",
  collAfter: "0",
  debtBefore: "5878.123456789012345678",
  debtAfter: "0",
  priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
};
CARDS["liquity-v1-full-redemption-read"] = () =>
  h(LiquityV1EventCard, { event: ev(75, "liquity-v1", V1_FULL_READ_ROW) } as never);
// A full redemption of a dust debt above the reserve: the redeemer's ETH is 0.0002 LUSD ÷ $2,500, 0.00000008 on the
// decimal strings, where a float prints 0.000000080000000003.
CARDS["liquity-v1-dust-redemption"] = () =>
  h(LiquityV1EventCard, {
    event: ev(73, "liquity-v1", {
      eventType: "redemption",
      collDelta: "-1",
      debtDelta: "-200.0002",
      collBefore: "1",
      collAfter: "0",
      debtBefore: "200.0002",
      debtAfter: "0",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
    }),
  } as never);
// The cells of the full redemption above and of a draw whose receipt read states the LUSD received and the borrowing
// fee. The card draws the cells' notes where no sheet stands; here they stand beside the sheet, in one registry.
// `head`: the head's title-mode spec and the explanation stand beside them too.
function LiquityV1CellsCard({
  n,
  data,
  head,
  tx,
}: {
  n: number;
  data: Record<string, unknown>;
  head?: boolean;
  /** The transaction, where another card's row shares it. */
  tx?: number;
}) {
  const event = ev(
    n,
    "liquity-v1",
    data,
    tx == null ? {} : { id: `${TX(tx)}:${n}`, txHash: TX(tx), blockNumber: 20_000_000 + tx },
  ) as unknown as {
    id: string;
    txHash: string;
    blockNumber: number;
    wallet: string;
    context: { data: never };
  };
  const args = { ctx: event.context.data, txHash: event.txHash, blockNumber: event.blockNumber, wallet: event.wallet };
  const opened = useLiquityV1Opened(args);
  const sheet = useLiquityV1Sheet({ ...args, active: true });
  // The card's head takes the receipt read, and a full redemption's surplus read, as the card does once it opens.
  const { read } = useLiquityV1EventReadState(event.txHash, event.wallet);
  const full = !!redemptionSplit(args.ctx)?.full;
  const surplusRaw = useLiquityV1Surplus(full ? event.txHash : null, full ? event.wallet : null)?.surplusRaw ?? null;
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber };
  const sheetView = sheet ? h(EventSheetView, { sheet, breakdown: true }) : null;
  const slots: EventCardSlots = {
    event: { id: event.id, family: "liquity-v1", txHash: event.txHash, blockNumber: event.blockNumber, timestamp: 1 },
    spine: { icon: "warning", isLast: true },
    head: head
      ? liquityV1HeadSpec("Event", args.ctx, coords, "title", { read, surplusRaw })
      : ({ label: "Event", deltas: [] } as never),
    caption: "Event",
    ledgers: TEST_OFF,
    cells: opened.cells ?? [],
    notes: opened.notes,
    explainer: {
      body: head ? h("div", null, sheetView, h(LiquityV1EventExplainer, { ...args, ownerOutcome: null })) : sheetView,
    },
    learnMore: TEST_OFF,
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["liquity-v1-full-redemption-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 66,
    data: {
      eventType: "redemption",
      collDelta: "-3.506172839506172839",
      debtDelta: "-5878.123456789012345678",
      collBefore: "3.506172839506172839",
      collAfter: "0",
      debtBefore: "5878.123456789012345678",
      debtAfter: "0",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
    },
  });
CARDS["liquity-v1-full-redemption-read-cells"] = () =>
  h(LiquityV1CellsCard, { n: 75, data: V1_FULL_READ_ROW, head: true });
// A draw whose row carries the LUSD received and the borrowing fee (`ctx.lusdReceived`, `ctx.borrowingFee`): the
// head, the sheet and the explanation key on the row, the debt cell's notes on the receipt read of TX(68).
CARDS["liquity-v1-draw-ctx-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 68,
    head: true,
    data: {
      eventType: "adjustTrove",
      collDelta: "0",
      debtDelta: "4343.597592592704259259",
      collBefore: "3.5",
      collAfter: "3.5",
      debtBefore: "2000.8",
      debtAfter: "6344.397592592704259259",
      lusdReceived: V1_CTX_RECEIVED,
      borrowingFee: V1_CTX_FEE,
    },
  });
// The two rows of TX(74): each card states its row's debt added, the read's sums dividing neither.
CARDS["liquity-v1-two-draws-open-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 74,
    head: true,
    data: {
      eventType: "openTrove",
      collDelta: "3.5",
      debtDelta: "2210.124074072957407406",
      collBefore: "0",
      collAfter: "3.5",
      debtBefore: "0",
      debtAfter: "2210.124074072957407406",
    },
  });
CARDS["liquity-v1-two-draws-adjust-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 76,
    tx: 74,
    head: true,
    data: {
      eventType: "adjustTrove",
      collDelta: "0",
      debtDelta: "1005.992592592704259259",
      collBefore: "3.5",
      collAfter: "3.5",
      debtBefore: "2210.124074072957407406",
      debtAfter: "3216.116666665661666665",
    },
  });
// A draw in Recovery Mode: no fee is charged and none logged, so the read's fee is null and the debt added is the
// LUSD received.
CARDS["liquity-v1-draw-recovery-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 69,
    head: true,
    data: {
      eventType: "adjustTrove",
      collDelta: "0",
      debtDelta: V1_RECOVERY_RECEIVED,
      collBefore: "3.5",
      collAfter: "3.5",
      debtBefore: "2000.8",
      debtAfter: "5457.589012345678901234",
    },
  });
CARDS["liquity-v1-draw-cells"] = () =>
  h(LiquityV1CellsCard, {
    n: 67,
    data: {
      eventType: "adjustTrove",
      collDelta: "0",
      debtDelta: "5025.246913578024691356",
      collBefore: "3.5",
      collAfter: "3.5",
      debtBefore: "2000.8",
      debtAfter: "7026.046913578024691356",
    },
  });

// Liquity V1's head in the event page's title mode, which the page draws only where the explanation states no first
// sentence, beside the explanation that echoes it: an adjustment and a partial redemption.
function LiquityV1TitleCard({ n, data }: { n: number; data: Record<string, unknown> }) {
  const event = ev(n, "liquity-v1", data) as unknown as {
    id: string;
    txHash: string;
    blockNumber: number;
    wallet: string;
    context: { data: never };
  };
  const ctx = event.context.data;
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber };
  const slots: EventCardSlots = {
    event: { id: event.id, family: "liquity-v1", txHash: event.txHash, blockNumber: event.blockNumber, timestamp: 1 },
    spine: { icon: "warning", isLast: true },
    head: liquityV1HeadSpec("Event", ctx, coords, "title"),
    caption: "Event",
    ledgers: TEST_OFF,
    cells: [],
    explainer: {
      body: h(LiquityV1EventExplainer, {
        ctx,
        txHash: event.txHash,
        blockNumber: event.blockNumber,
        wallet: event.wallet,
        ownerOutcome: null,
      }),
    },
    learnMore: TEST_OFF,
  };
  return h(EventCard, { slots, avatar: null, detailOpen: true });
}
CARDS["liquity-v1-title"] = () =>
  h(LiquityV1TitleCard, {
    n: 63,
    data: {
      eventType: "adjustTrove",
      collDelta: LONG,
      debtDelta: LONG2,
      collBefore: "0.8",
      collAfter: "1235.367890123456789012",
      debtBefore: "2000.8",
      debtAfter: "7678.923456789012345678",
    },
  });
CARDS["liquity-v1-redemption-title"] = () =>
  h(LiquityV1TitleCard, {
    n: 64,
    data: {
      eventType: "redemption",
      collDelta: `-${LONG}`,
      debtDelta: `-${LONG2}`,
      collBefore: "2000.8",
      collAfter: "766.232109876543210988",
      debtBefore: "8000.8",
      debtAfter: "2322.676543210987654322",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
    },
  });

// A fork's liquidation: the head's surplus clause, the forensics and the explanation's echoes of the Liquidation
// log's legs.
CARDS["asymmetry-liquidation"] = () =>
  h(AsymmetryEventCard, {
    event: ev(53, "asymmetry", {
      ...forkData("liquidate"),
      operation: "liquidate",
      collDelta: `-${LONG}`,
      collBefore: LONG,
      collAfter: "0",
      debtDelta: "-2000.8",
      debtBefore: "2000.8",
      debtAfter: "0",
      priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
      liquidation: {
        debtOffsetBySP: "1500.123456789012345678",
        debtRedistributed: "500.676543210987654322",
        collSentToSP: "0.654321098765432109",
        collRedistributed: "0.222222222222222222",
        collSurplus: "1233.567890123456789012",
        collGasCompensation: "0.123456789012345679",
      },
    }),
  } as never);

/** A Liquity V2 Stability Pool touch, in 18-decimal integers. */
const spRow = (n: number, f: Record<string, string | number>) => ({
  collateral_type: "WETH",
  depositor: WALLET,
  event_key: `${TX(n)}:${n}`,
  operation: 0,
  block_number: String(20_000_000 + n),
  tx_index: 1,
  log_index: n,
  tx_hash: TX(n),
  block_timestamp: String(1_750_000_000 + n * 60),
  tx_from: WALLET,
  gas_used: null,
  effective_gas_price: null,
  deposit_loss: "0",
  top_up_or_withdrawal: "0",
  yield_gain_since: "0",
  yield_gain_claimed: "0",
  coll_gain_since: "0",
  coll_gain_claimed: "0",
  deposit_before: "0",
  deposit_after: "0",
  stash_before: "0",
  stash_after: "0",
  deposited_to_here: "0",
  withdrawn_to_here: "0",
  burned_to_here: "0",
  yield_gain_to_here: "0",
  yield_claimed_to_here: "0",
  coll_gain_to_here: "0",
  coll_claimed_to_here: "0",
  ...f,
});
CARDS["liquity-v2-sp"] = () =>
  h(LiquityV2DepositEventCard, {
    row: spRow(54, {
      top_up_or_withdrawal: wad(LONG),
      deposit_before: wad("0.8"),
      deposit_after: wad("1235.367890123456789012"),
      coll_gain_since: wad("0.123456789012345678"),
      coll_gain_claimed: wad("0.123456789012345678"),
      deposited_to_here: wad("1235.367890123456789012"),
    }),
    isLast: true,
  } as never);
// A compound: the yield joins the deposit and the collateral stays stashed, each stated by the head.
CARDS["liquity-v2-sp-compound"] = () =>
  h(LiquityV2DepositEventCard, {
    row: spRow(55, {
      operation: 1,
      yield_gain_since: wad("12.345678901234567891"),
      coll_gain_since: wad("0.123456789012345678"),
      deposit_before: wad("1235.367890123456789012"),
      deposit_after: wad("1247.713569024691356903"),
      stash_after: wad("0.123456789012345678"),
    }),
    isLast: true,
  } as never);

CARDS["liquity-v1-sp"] = () =>
  h(LiquityV1DepositEventCard, {
    row: {
      depositor: WALLET,
      event_key: `${TX(56)}:56`,
      operation: "provideToSP",
      block_number: "20000056",
      tx_index: 1,
      log_index: 56,
      tx_hash: TX(56),
      block_timestamp: "1750003360",
      front_end: "0x" + "00".repeat(20),
      deposit_loss: "0",
      top_up_or_withdrawal: wad(LONG),
      eth_gain: wad("0.123456789012345678"),
      lqty_gain: wad("5.678901234567890123"),
      deposit_before: wad("0.8"),
      deposit_after: wad("1235.367890123456789012"),
      deposited_to_here: wad("1235.367890123456789012"),
      withdrawn_to_here: "0",
      burned_to_here: "0",
      eth_gain_to_here: wad("0.123456789012345678"),
      lqty_gain_to_here: wad("5.678901234567890123"),
    },
    isLast: true,
  } as never);

CARDS["liquity-v1-staking"] = () =>
  h(LiquityV1StakeEventCard, {
    row: {
      staker: WALLET,
      event_key: `${TX(57)}:57`,
      operation: "stake",
      block_number: "20000057",
      tx_index: 1,
      log_index: 57,
      tx_hash: TX(57),
      block_timestamp: "1750003420",
      stake_change: wad(LONG),
      lusd_gain: wad("5.678901234567890123"),
      eth_gain: wad("0.123456789012345678"),
      stake_before: wad("0.8"),
      stake_after: wad("1235.367890123456789012"),
      staked_to_here: wad("1235.367890123456789012"),
      unstaked_to_here: "0",
      lusd_gain_to_here: wad("5.678901234567890123"),
      eth_gain_to_here: wad("0.123456789012345678"),
    },
    isLast: true,
  } as never);

CARDS["liquity-v2-redeemer"] = () =>
  h(LiquityV2RedemptionCard, {
    row: {
      collateral_type: "WETH",
      trove_id: "1",
      bold_raw: wad(LONG2),
      coll_raw: wad("2.271249382715604938"),
      rate_raw: "50000000000000000",
      block_number: "20000058",
      block_timestamp: "1750003480",
      transaction_hash: TX(58),
      transaction_index: 1,
      log_index: 58,
      contract_address: "0x" + "58".repeat(20),
    },
    isLast: true,
  } as never);

/** A batch manager's rate change on a Liquity V2 Trove: a delegate run's member. */
const delegateMember = (n: number, from: number, to: number) =>
  ev(n, "liquity-v2-troves", {
    eventType: "trove",
    operation: "setBatchManagerAnnualInterestRate",
    troveId: "1",
    collateralType: "WETH",
    collateralPrice: 2500,
    protocolName: "liquity-v2",
    assetType: "BOLD",
    batchManager: "0x" + "59".repeat(20),
    stateBefore: { ...lqState("2000.8", "1.1"), annualInterestRate: from },
    stateAfter: { ...lqState("2001.1", "1.1"), annualInterestRate: to },
    isInBatch: true,
    isZombieTrove: false,
    blockGrouping: { isGrouped: false, sameBlockCount: 1, sameBlockIndex: 1 },
  });
CARDS["liquity-v2-delegate-run"] = () => {
  const events = [delegateMember(59, 5, 5.5), delegateMember(60, 5.5, 6.25)];
  return h(DelegateAdjustRunCard, {
    count: 2,
    fromRate: 5,
    toRate: 6.25,
    lowRate: 5,
    highRate: 6.25,
    moves: "up",
    firstTimestamp: 1_750_003_540,
    lastTimestamp: 1_750_003_600,
    isLast: true,
    events,
    children: events.map((event) => h(LiquityEventCard, { key: (event as { id: string }).id, event } as never)),
  } as never);
};

CARDS["surplus-claim"] = () =>
  h(CollSurplusClaimCard, {
    event: ev(61, "liquity-coll-surplus-claim", {
      family: "liquity-v2",
      protocolName: "Liquity V2",
      symbol: "WETH",
      decimals: 18,
      pool: "0x" + "61".repeat(20),
      owner: WALLET,
      amount: Number("1.234567890123456789"),
      amountRaw: "1234567890123456789",
      paid: Number("1.358024679135802467"),
      paidRaw: "1358024679135802467",
      creditTx: TX(43),
      creditKind: "liquidation",
      creditAt: 1_750_002_580,
      price: 2500,
    }),
    persistPrefix: "liquity-v2",
  } as never);

// A Liquity V1 surplus claim, valued at the price its receipt read carries (TX(70)).
CARDS["surplus-claim-v1"] = () =>
  h(CollSurplusClaimCard, {
    event: ev(70, "liquity-coll-surplus-claim", {
      family: "liquity-v1",
      protocolName: "Liquity V1",
      symbol: "ETH",
      decimals: 18,
      pool: "0x" + "70".repeat(20),
      owner: WALLET,
      amount: Number("1.234567890123456789"),
      amountRaw: "1234567890123456789",
      paid: Number("1.358024679135802467"),
      paidRaw: "1358024679135802467",
      creditTx: TX(66),
      creditKind: "redemption",
      creditAt: 1_750_002_580,
    }),
    persistPrefix: "liquity-v1",
  } as never);

CARDS["cow-aave-swap"] = () =>
  h(CowAaveSwapCard, {
    family: "aave-v3",
    swap: {
      swapKey: `${TX(62)}:62`,
      txHash: TX(62),
      logIndex: 62,
      block: 20_000_062,
      timestamp: 1_750_003_720,
      wallet: WALLET,
      market: "core",
      kind: "collateral_swap",
      route: "cow",
      given: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      received: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      givenAmount: wad("1.234567890123456789"),
      receivedAmount: "5678123456",
      trade: {
        orderKind: "sell",
        shape: "received",
        token: { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6 },
        surplus: "12345678",
        feeGap: "2345678",
        feeBp: 4.1,
        price: { usd: "1", block: 20_000_062, source: "aave-oracle", asset: "USDC" },
        unpriced: null,
        surplusUsd: 12.345678,
        feeUsd: 2.345678,
        flashPremium: null,
      },
    },
    labels: {
      "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": { symbol: "WETH", decimals: 18 },
      "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { symbol: "USDC", decimals: 6 },
    },
    isLast: true,
  } as never);

/** Cards with an event head the harness does not draw, and explorers with none, each with why. */
export const NOT_RENDERED: Record<string, string> = {
  euler: "no event card: position and wallet cards only",
  uniswap: "no event card: position cards only",
  aerodrome: "no event card: position cards only",
  balancer: "no event card: position cards only",
  "fluid-base": "no event card: position and wallet cards only",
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

/** Where on the sheet a figure draws: its panel's `data-sheet-side` and its row's `data-sheet-row`, or a footnote's
 *  `data-sheet-note`; null off the sheet. */
function sheetSiteOf(el: HTMLElement | null): string | null {
  const note = el?.closest("[data-sheet-note]")?.getAttribute("data-sheet-note");
  if (note != null) return `note/${note}`;
  const row = el?.closest("[data-sheet-row]")?.getAttribute("data-sheet-row");
  const side = el?.closest("[data-sheet-side]")?.getAttribute("data-sheet-side");
  return row != null ? `${side ?? "panel"}/${row}` : null;
}

(window as unknown as { probe: unknown }).probe = {
  cards: Object.keys(CARDS).flatMap((k) => [`${k}|page`, `${k}|timeline`]),
  /** The "went from … to …" bullets a run's dollars-only debt side gives, from `before` to `after` (cents), as their
   *  text. */
  runBullets(before: number, after: number) {
    const el = document.createElement("div");
    const r = createRoot(el);
    flushSync(() =>
      r.render(
        h("div", null, ...sheetSideBullets(runUsdSheet(before, after), new Set()).map((b, i) => h("p", { key: i }, b))),
      ),
    );
    const out = [...el.querySelectorAll("p")].map((p) => p.textContent);
    r.unmount();
    return out;
  },
  notRendered: NOT_RENDERED,
  families: Object.keys(CARDS),
  /** The card's figures in the position page's panel with every tab asked for: the parts it says it has, and for
   *  each tab asked, the tab that stands and the sides and panels drawn. */
  async panel(key: string) {
    const el = document.body.appendChild(document.createElement("div"));
    const r = createRoot(el);
    let pane: EventPane | null = null;
    const Take = () => ((pane = useEventPane()), h("i", { "data-tab": useFigureTab() ?? "" }));
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    r.render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          EventPaneRoot,
          null,
          h(Take),
          h("b"),
          h(
            SpineViewProvider,
            null,
            h(EventCaptionContext.Provider, { value: { kind: "Event", ts: 1 } as never }, h(CARDS[key])),
          ),
        ),
      ),
    );
    await wait(30);
    const figures = el.querySelector("b")!;
    const card = el.querySelector("[data-pane-card]")?.getAttribute("data-pane-card") ?? null;
    pane!.set({ tab: "figures", eventSeen: true, card, figureParts: FIGURE_PARTS, slots: { figures } });
    // The reads answer at once, and a card's retries are over in five seconds.
    for (let i = 0; i < 120 && (i < 3 || figures.querySelector("[data-sheet-skeleton], [aria-busy]")); i++)
      await wait(50);
    const tabs: Record<string, { stands: string; drawn: string[] }> = {};
    for (const tab of ["overview", ...FIGURE_PARTS] as const) {
      pane!.set({ figureTab: tab });
      await wait(20);
      tabs[tab] = {
        stands: el.querySelector("[data-tab]")!.getAttribute("data-tab")!,
        drawn: [...figures.querySelectorAll("[data-sheet-side], [data-sheet-panel]")].map(
          (n) => n.getAttribute("data-sheet-side") ?? `panel ${n.getAttribute("data-sheet-panel")}`,
        ),
      };
    }
    const held = pane!.get().figureHeld;
    const text = figures.innerText;
    r.unmount();
    el.remove();
    return { card, held, tabs, text };
  },
  arm() {
    provInspector.setArmed(true);
  },
  /** The inspector off, so a click reaches the card (a value's swap to its change). */
  disarm() {
    provInspector.setArmed(false);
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
        // The figure as it reads, and the sheet row or footnote that draws it (`<side>/<row>`, `note/<key>`).
        display: e.display,
        sheet: sheetSiteOf(e.el),
        symbol: e.symbol,
        echo: !!e.echo,
        // The log field or read the figure comes from: two labels over one value and one source are one figure.
        via: e.info.via ?? null,
        // The whole receipt, for a word no receipt may hold (JSON turns NaN into null).
        info: JSON.parse(JSON.stringify(e.info, (_, v) => (typeof v === "number" && Number.isNaN(v) ? "NaN" : v))),
        // The receipt's input rows, for a figure worked from amounts it states there (a valued leg's amount).
        inputs: (e.info.inputs ?? []).map((i) => ({ label: i.label, value: i.value ?? null, kind: i.kind })),
      })),
    };
  },
};
