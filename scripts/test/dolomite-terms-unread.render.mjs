// Run by scripts/test/dolomite-terms-unread.test.mjs through tsx: one Dolomite
// account and the markets page, read whole and with one call failing at a time.
import { A, h, markup, n, stub, summaries } from "./market-loaders.mjs";

const { loadDolomitePositionFromChain } = await import("@/lib/sources/chain/dolomite-position");
const { loadDolomiteMarkets } = await import("@/lib/sources/chain/dolomite-markets");
const { dolomiteRiskRows, dolomiteHasRisk } = await import("@/components/protocol/dolomite/dolomite-risk-slot");
const { DolomiteAccountNotice } = await import("@/components/protocol/dolomite/dolomite-account-notice");
const { dolomitePositionToMarkdown } = await import("@/lib/dolomite/position-to-markdown");
const { DolomiteMarketsPage, marketsMarkdown } = await import("@/lib/dolomite/product");

const fail = () => {
  throw new Error("no answer");
};
const e = (x, d) => n(Math.round(x * 1e6)) * n(10) ** n(d - 6);
const whole = {
  getNumMarkets: n(2),
  getAccountBalances: [
    [n(0), n(1)],
    [A(12), A(13)],
    [
      { sign: true, value: e(10, 18) },
      { sign: false, value: e(5, 18) },
    ],
    [
      { sign: true, value: e(10, 6) },
      { sign: false, value: e(5, 18) },
    ],
  ],
  getAccountValues: [{ value: e(10, 36) }, { value: e(5, 36) }],
  getAdjustedAccountValues: [{ value: e(10, 36) }, { value: e(5, 36) }],
  getAccountStatus: 0,
  getAccountRiskOverrideByAccount: [{ value: n(0) }, { value: n(0) }],
  getMarginRatioForAccount: { value: e(0.15, 18) },
  getMarginRatio: { value: e(0.15, 18) },
  getLiquidationSpread: { value: e(0.05, 18) },
  getEarningsRate: { value: e(0.8, 18) },
  getMarketTokenAddress: (c) => A(12 + Number(c.args[0])),
  getMarketPrice: (c) => ({ value: e(1, c.args[0] === n(0) ? 30 : 18) }),
  getMarketMarginPremium: { value: n(0) },
  getMarketSpreadPremium: { value: n(0) },
  getMarketTotalPar: { supply: e(100, 18), borrow: e(50, 18) },
  getMarketCurrentIndex: { supply: e(1, 18), borrow: e(1, 18), lastUpdate: 1 },
  getMarketInterestRate: { value: n("1000000000") },
  getMarketIsClosing: false,
  getDefaultAccountRiskOverrideSetter: A(9),
};
const view = {
  status: "open",
  supplies: [
    { marketId: 0, symbol: "TKN", decimals: 6, par: 10, parRaw: "10000000", current: 10, currentRaw: "10000000" },
  ],
  borrows: [
    {
      marketId: 1,
      symbol: "TKN",
      decimals: 18,
      par: 5,
      parRaw: `-5${"0".repeat(18)}`,
      current: 5,
      currentRaw: `5${"0".repeat(18)}`,
    },
  ],
  priceByMarket: { 0: 1, 1: 1 },
  peakSupplies: [],
  peakBorrows: [],
  txCount: 1,
};
const text = (node) =>
  markup(node)
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;|’/g, "'")
    .replace(/\s+/g, " ");
const under = { getAdjustedAccountValues: [{ value: e(5, 36) }, { value: e(5, 36) }] };
const cases = {
  read: {},
  status: { getAccountStatus: fail },
  forAccount: { getMarginRatioForAccount: fail },
  override: { getMarginRatioForAccount: fail, getAccountRiskOverrideByAccount: fail },
  overrideAlone: { getAccountRiskOverrideByAccount: fail },
  ratio: { getMarginRatio: fail },
  spread: { ...under, getLiquidationSpread: fail },
  under,
  earnings: { getEarningsRate: fail },
  premium: { getMarketMarginPremium: fail },
  spreadPremium: { getMarketSpreadPremium: fail },
  closing: { getMarketIsClosing: fail },
};
const out = {};
for (const [k, over] of Object.entries(cases)) {
  stub({ ...whole, ...over });
  const chain = await loadDolomitePositionFromChain(A(5), "0");
  const Rows = () => dolomiteRiskRows(chain).map((r) => h("p", { key: r.id }, r.label, " ", r.value));
  const rows = h(Rows);
  const markets = await loadDolomiteMarkets();
  out[k] = {
    chain,
    hasRisk: dolomiteHasRisk(chain),
    rows: text(rows),
    receipts: summaries(rows),
    tips: dolomiteRiskRows(chain)
      .map((r) => r.tip)
      .join(" "),
    notice: text(h(DolomiteAccountNotice, { view, live: chain, actedByOther: false })),
    // What its Learn more says past the line.
    behind: (
      /data-past-line="([^"]*)"/.exec(
        markup(h(DolomiteAccountNotice, { view, live: chain, actedByOther: false })),
      )?.[1] ?? ""
    ).replace(/&#x27;/g, "'"),
    markdown: dolomitePositionToMarkdown({
      owner: A(5),
      accountNumber: "0",
      view,
      chain,
      events: [],
      generatedAt: new Date(0),
    }),
    markets: { stale: markets.chainStale, summary: markets.summary, risk: markets.risk, rows: markets.markets },
    page: text(h(DolomiteMarketsPage, { data: markets })),
    marketsMarkdown: marketsMarkdown(markets),
  };
}
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
