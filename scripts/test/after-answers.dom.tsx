// The browser entry after-answers.test.mjs bundles: what the Chart tab's read
// answers for a chosen event as the page's replay lands, and a SparkLend read
// written out here.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useStateReadAfter } from "@/components/protocol/aave-v3/read-after";
import { useCompoundReadAfter } from "@/components/protocol/compound/read-after";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { PageFixtureProvider, type PageFixture } from "@/components/shared/page-fixture";
import { useReplayReadAfter, type ReplayStates } from "@/components/shared/replay-read-after";
import type { AaveV3PositionState } from "@/lib/aave-v3/position-state";
import { marketOf } from "@/lib/compound/asset-catalog";
import { compoundFlowEvents, compoundFlowReplay } from "@/lib/compound/flows";
import type { FlowsRead } from "@/lib/shared/flows-read";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { SPARK_POOL_IDENTITY } from "@/lib/spark/pool-identity";
import COMPOUND from "../fixtures/compound-v3-position-page/sample.json";

const Answer = ({ after, event }: { after: ReadAfter; event: BaseActivityEvent }) => {
  const got = after.useRead(event);
  const said = !got
    ? "waiting"
    : got.status === "none"
      ? "why" in got && got.why
      : got.status === "ready" && [got.sides.collateral, got.sides.debt].map((s) => s?.usd).join(" ");
  return h("p", null, said);
};
let land: (n: number) => void = () => {};

const EVENT = { id: "e", txHash: "0x1", blockNumber: 1, timestamp: 1_700_000_000 } as BaseActivityEvent;
const held = (symbol: string, amount: number, price: number) => ({ symbol, amount, before: amount, price, block: 1 });
/** `n`: 0 before the replay, then an account of `n` WETH at $3,000 owing 1,500 USDC. */
function Replay() {
  const [n, setN] = useState(0);
  land = setN;
  const [events] = useState(() => [{ id: "e", tx: "0x1", legs: [] }]);
  const focus = {
    model: n ? { buckets: [] } : null,
    events,
    read: n ? "done" : "reading",
  } as unknown as FlowFocusValue;
  const state = {
    balances: { collateral: [held("WETH", n, 3000)], debt: [held("USDC", 1500, 1)] },
    moved: { collateral: false, debt: false },
  };
  const states = n ? (new Map([["e", state]]) as ReplayStates) : null;
  return h(Answer, { after: useReplayReadAfter(states, focus), event: EVENT });
}

/** `n`: 0 before the replay, else the sample's. */
function Compound() {
  const [n, setN] = useState(0);
  land = setN;
  const events = COMPOUND.timeline.events as unknown as BaseActivityEvent[];
  const [rp] = useState(() => {
    const m = marketOf(COMPOUND.market)!;
    const at = COMPOUND.prices.atBlock as unknown as [number, Record<string, number>][];
    return compoundFlowReplay(compoundFlowEvents(events, m.baseToken, m.baseDecimals, new Map(at)), {
      ...m,
      comet: m.label,
      now: 1_800_000_000,
      live: null,
      dailyPrices: COMPOUND.prices.daily,
    } as unknown as Parameters<typeof compoundFlowReplay>[1]);
  });
  const read: FlowsRead = n ? "done" : "reading";
  return h(Answer, {
    after: useCompoundReadAfter(n ? rp : null, read),
    event: events.find((e) => e.id.endsWith("-1") && e.id.startsWith("0xa01f"))!,
  });
}

const NONE = new Set<number>();
const spark = () => "spark";
const noFee = () => false;
function Spark() {
  return h(Answer, { after: useStateReadAfter("0xw", spark, NONE, noFee, SPARK_POOL_IDENTITY), event: EVENT });
}
/** 2 WETH at $3,000 held, 1,500.5 DAI at $1 owed after the event; 1 WETH and nothing before. */
const leg = (before: string, after: string) => ({
  before,
  after,
  scaledBefore: before,
  scaledAfter: after,
  index: `1${"0".repeat(27)}`,
  rduBlock: 0,
  rduTxHash: "0x1",
  rduTimestamp: 1_699_999_988,
  rate: "0",
});
const reserve = (address: string, symbol: string, priceBase: string, supply: object, debt: object) => ({
  reserve: address,
  symbol,
  decimals: 18,
  supply,
  debt,
  collateral: { before: true, after: true },
  priceBase,
  ltvBps: 7700,
  liquidationThresholdBps: 8000,
  inEmode: false,
});
const E18 = "0".repeat(18);
const STATE = {
  wallet: "0xw",
  market: "SparkLend",
  marketKey: "spark",
  block: 1,
  txHash: "0x1",
  txIndex: 1,
  blockTimestamp: 1_700_000_000,
  complete: true,
  reserves: [
    reserve(
      "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
      "WETH",
      "300000000000",
      leg(`1${E18}`, `2${E18}`),
      leg("0", "0"),
    ),
    reserve(
      "0x6b175474e89094c44da98b954eedeac495271d0f",
      "DAI",
      "100000000",
      leg("0", "0"),
      leg("0", "1500500000000000000000"),
    ),
  ],
  emode: { before: 0, after: 0, categories: {} },
  account: {
    before: {
      totalCollateralBase: "300000000000",
      totalDebtBase: "0",
      ltvBps: 7700,
      liquidationThresholdBps: 8000,
      healthFactor: null,
    },
    after: {
      totalCollateralBase: "600000000000",
      totalDebtBase: "150050000000",
      ltvBps: 7700,
      liquidationThresholdBps: 8000,
      healthFactor: null,
    },
  },
  sources: {
    balances: "chain-read-at-block",
    settings: "pool-events",
    market: "chain-read-at-block",
    marketReadBlock: 1,
    poolRevision: null,
  },
  notes: [],
} as unknown as AaveV3PositionState;

/** SparkLend's answer on a page fixture. */
const sparkOn = (fixture: PageFixture) => h(PageFixtureProvider, { value: fixture, children: h(Spark) });
const PAGES = {
  replay: () => h(Replay),
  compound: () => h(Compound),
  spark: () => sparkOn({ name: "x", positionStates: { "0x1": STATE } }),
  sparkUnread: () => sparkOn({ name: "x" }),
};
(window as unknown as { t: unknown }).t = {
  mount: (name: keyof typeof PAGES) =>
    flushSync(() => createRoot(document.getElementById("root")!).render(PAGES[name]())),
  land: (n: number) => flushSync(() => land(n)),
};
