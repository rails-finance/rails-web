// Run by scripts/test/compound-v2-unread.test.mjs through tsx: one Compound V2
// account read whole, and with one call failing at a time, printed with what
// the page, its card, its notice and its exports make of each answer.
import { A, h, markup, n, stub, summaries } from "./market-loaders.mjs";

const { loadCompoundV2PositionFromChain } = await import("@/lib/sources/chain/compound-v2-position");
const { resolveCompoundV2MarketState } = await import("@/lib/sources/chain/compound-v2-market-state");
const { buildCompoundV2PositionRows } = await import("@/lib/sources/api/compound-v2-positions");
const { COMPOUND_V2_MARKET_BY_KEY: M } = await import("@/lib/compound-v2/asset-catalog");
const { CompoundV2PositionCard, viewFromSummary } = await import(
  "@/components/protocol/compound-v2/compound-v2-position-card"
);
const { CompoundV2AccountNotice } = await import("@/components/protocol/compound-v2/compound-v2-account-notice");
const { CompoundV2FirstView } = await import("@/components/protocol/compound-v2/compound-v2-first-view");
const { COMPOUND_V2_POSITIONS_TABLE } = await import("@/components/protocol/compound-v2/positions-table");
const { compoundV2WithLiveDebts } = await import("@/lib/compound-v2/live-view");
const { compoundV2PositionToMarkdown } = await import("@/lib/compound-v2/position-to-markdown");
const { compoundV2ShareCardModel } = await import("@/lib/compound-v2/share-card");
const { collateralNow } = await import("@/lib/compound-v2/flow-totals");

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const fail = () => {
  throw new Error("no answer");
};
const E18 = "0".repeat(18);
// DAI: 1,000 cDAI at 0.02 is 20 DAI. USDC owes 5, ZRX holds nothing.
const calls = (over = {}) => {
  const per = (of) => (c) => {
    const key = Object.keys(M).find((k) => same(M[k].ctoken, c.functionName === "markets" ? c.args[0] : c.address));
    const lost = over[c.functionName];
    if (lost?.[key] !== undefined) return lost[key] === "fail" ? fail() : lost[key];
    return of(key);
  };
  return {
    getAssetsIn: [M.dai.ctoken],
    getAccountLiquidity: [n(0), n(over.shortfall ? 0 : `10${E18}`), n(over.shortfall ? `2${E18}` : 0)],
    closeFactorMantissa: over.closeFactorMantissa ? fail : n("500000000000000000"),
    liquidationIncentiveMantissa: over.liquidationIncentiveMantissa ? fail : n("1080000000000000000"),
    oracle: A(9),
    balanceOf: per((k) => n(k === "dai" ? "100000000000" : 0)),
    borrowBalanceStored: per((k) => n(k === "usdc" ? "5000000" : 0)),
    exchangeRateStored: per((k) => n(k === "dai" ? `200000000${E18}` : "200000000000000")),
    markets: per(() => [true, n("750000000000000000"), false]),
    interestRateModel: A(8),
    blocksPerYear: n(2_628_000),
    getUnderlyingPrice: (c) => n(`1${"0".repeat(same(c.args[0], M.usdc.ctoken) ? 30 : 18)}`),
    getConfig: { underlyingAssetDecimals: 18, priceFeed: A(6), fixedPrice: n(0) },
  };
};
const raw = {
  wallet: A(5),
  status: "open",
  everLiquidated: false,
  markets: [
    { market: "dai", ctokenBalanceRaw: "100000000000", debtBalanceRaw: "0", supplyPrincipalRaw: `19${E18}` },
    { market: "usdc", ctokenBalanceRaw: "0", debtBalanceRaw: "4000000", supplyPrincipalRaw: "0" },
  ],
  peakMarkets: [],
  liquidationCount: 0,
  txCount: 2,
  eventCount: 2,
  lastActivityAt: 1_790_000_000,
  lastBlockNumber: 25_000_000,
};
const text = (node) =>
  markup(node)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const cases = {
  read: {},
  zeroBalance: { balanceOf: { dai: n(0) } },
  balance: { balanceOf: { dai: "fail" } },
  zeroDebt: { borrowBalanceStored: { usdc: n(0) } },
  debt: { borrowBalanceStored: { usdc: "fail" } },
  rate: { exchangeRateStored: { dai: "fail" } },
  factor: { markets: { dai: "fail" } },
  elsewhere: { borrowBalanceStored: { usdc: n(0), zrx: "fail" } },
  past: { shortfall: true },
  pastClose: { shortfall: true, closeFactorMantissa: true },
  pastIncentive: { shortfall: true, liquidationIncentiveMantissa: true },
  pastDebt: { shortfall: true, borrowBalanceStored: { usdc: "fail" } },
};
const out = {};
for (const [k, over] of Object.entries(cases)) {
  stub(calls(over));
  const chain = await loadCompoundV2PositionFromChain(A(5));
  const [row] = await buildCompoundV2PositionRows([raw], await resolveCompoundV2MarketState());
  const view = compoundV2WithLiveDebts(viewFromSummary(row), chain);
  const card = h(CompoundV2PositionCard, { v: view, surface: "detail", chain });
  const flows = {
    read: null,
    timeline: null,
    days: null,
    told: { read: null, life: null, endedInLiquidation: false, peaks: null },
  };
  // The unread supply came in by transfer: the account deposited none of it.
  const [byTransfer] = await buildCompoundV2PositionRows(
    [
      {
        ...raw,
        markets: [
          { ...raw.markets[0], supplyPrincipalRaw: "0" },
          { market: "zrx", ctokenBalanceRaw: "100000000000", debtBalanceRaw: "0", supplyPrincipalRaw: `1${E18}` },
        ],
      },
    ],
    await resolveCompoundV2MarketState(),
  );
  out[k] = {
    chain,
    card: text(card),
    unread: summaries(card).filter((s) => /was not (read|worked out)/.test(s)),
    first: text(h(CompoundV2FirstView, { v: view, live: chain, flows, priceAssets: [], menu: null })),
    notice: text(h(CompoundV2AccountNotice, { view, live: chain })),
    // What its Learn more says past the line.
    behind: (
      /data-past-line="([^"]*)"/.exec(markup(h(CompoundV2AccountNotice, { view, live: chain })))?.[1] ?? ""
    ).replace(/&#x27;/g, "'"),
    markdown: compoundV2PositionToMarkdown({ wallet: A(5), view, chain, events: [], generatedAt: new Date(0) }),
    listing: {
      card: text(h(CompoundV2PositionCard, { v: viewFromSummary(row) })),
      held: COMPOUND_V2_POSITIONS_TABLE.sides.map((s) => s.held(row).map((x) => [x.symbol, x.amount])),
      share: compoundV2ShareCardModel(row, A(5)).stats,
      shareByTransfer: compoundV2ShareCardModel(byTransfer, A(5)).stats.map((s) => s.label),
    },
    now: collateralNow(
      Object.fromEntries(chain.markets.map((m) => [m.market, { supply: m.supplyUnderlying, price: m.priceUsd }])),
      (m) => m,
    ),
  };
}
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
