// Receipts whose rows are built when they open (lib/shared/flows-timeline-provenance.ts,
// `lazyProv` and `summedProv`), made here from saved positions: check:operands reads
// their rows, and scripts/test/since-last-event.test.mjs their sums.
// No network, no server.

import { readFileSync } from "node:fs";
import { registerAppResolver } from "./app-resolver.mjs";

registerAppResolver();
const lib = (path) => import(`../../lib/${path}.ts`);
const { assetsAt, buildFlowModel, flowLeg, stateAt, unitOf } = await lib("shared/flows-timeline");
const { flowAssetProv, flowSegmentProv, flowTokenProv, ledgerPartProv, legsProv } = await lib(
  "shared/flows-timeline-provenance",
);
const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

const wei = (n) => BigInt(Math.round(n * 1e6)) * 10n ** 12n;

/** Each family whose line adds, today, an amount no event records: its saved
 *  position at the chain's read. Where the saved read has none, `planted` is one. */
export async function modelsSinceLast() {
  const out = [];
  const add = (name, timeline, planted) => out.push({ name, planted, model: buildFlowModel(timeline) });

  {
    const { spDepositFlows } = await lib("liquity-v2/sp-flow-timelines");
    const { depositLifetime, depositNow } = await lib("liquity-v2/sp-math");
    const { ASYMMETRY_SP } = await lib("liquity-v2/sp-deployment");
    const f = json("fixtures/liquity-v2-sp-page/open.json");
    const rows = [...f.timeline.rows].reverse();
    const now = depositNow(depositLifetime(f.timeline.position), f.chain);
    const o = { open: true, now, nowSec: f.capturedAt, liquidations: f.liquidations };
    add("Liquity V2 deposit", spDepositFlows(f.collateralType, rows, o).timeline);
    add("fork deposit", spDepositFlows(ASYMMETRY_SP.pools[0].symbol, rows, o, ASYMMETRY_SP).timeline);
  }
  {
    const { spDepositFlows } = await lib("liquity-v1/sp-flow-timelines");
    const { depositLifetime, depositNow } = await lib("liquity-v1/sp-math");
    const f = json("fixtures/liquity-v1-pool-pages/deposit-open.json");
    const now = depositNow(depositLifetime(f.timeline.position), f.chain);
    add(
      "Liquity V1 deposit",
      spDepositFlows([...f.timeline.rows].reverse(), { open: true, now, nowSec: f.capturedAt }).timeline,
    );
  }
  const { POLARIS_2026_08 } = await lib("polaris/deployments");
  {
    const { depositFlows, loanFlows } = await lib("polaris/sp-loan-flow-timelines");
    const { depositNowFromChain } = await lib("polaris/sp-loan-math");
    const nowSec = 20_774 * 86_400 + 3_600;
    const { rows } = json("verify/fixtures/polaris-sp-deposit-35.json");
    const recorded = BigInt(rows.at(-1).new_deposit);
    const now = depositNowFromChain({
      blockNumber: 11_900_000,
      recordedRaw: String(recorded),
      compoundedRaw: String(recorded - wei(0.08)),
      stableGainRaw: String(wei(0.02)),
      bcGainRaw: String(wei(0.5)),
      stashedRaw: "0",
    });
    add("Polaris deposit", depositFlows(POLARIS_2026_08, "usdp", rows, { open: true, now, nowSec }).timeline, true);
    const loan = json("verify/fixtures/polaris-loan-63.json");
    const chain = {
      blockNumber: 11_900_000,
      collRaw: "1200000000000000000",
      sharesRaw: "1510977534844989209",
      debtRaw: "1516324653726002190",
      floorPriceRaw: "2018524449911335826",
    };
    add("Polaris loan", loanFlows(POLARIS_2026_08, loan.rows, { open: true, chain, nowSec }).timeline, true);
  }
  {
    const { buildPolarisTimeline } = await lib("sources/api/polaris-timeline");
    const P = await lib("polaris/flows");
    const f = json("fixtures/polaris-position-page/sample.json");
    const { events } = buildPolarisTimeline(POLARIS_2026_08, f.rows, f.market, f.id, f.totalEvents);
    const live = P.polarisFlowLive(f.chain);
    const rp = P.replayPolaris(P.polarisFlowRows(events), live, f.now);
    add("Polaris CDP", P.polarisFlowTimeline(rp, { stable: "USDp", now: f.now, open: true, live, daily: null }));
  }
  {
    const { llamalendFlowEvents, llamalendFlowTimeline } = await lib("llamalend/flows");
    const f = json("fixtures/llamalend-position-page/sample.json");
    const { chain: c } = f;
    add(
      "LlamaLend",
      llamalendFlowTimeline(llamalendFlowEvents(f.timeline.events), {
        collSymbol: "WETH",
        debtSymbol: "crvUSD",
        now: f.timeline.events.at(-1).timestamp + 20 * 86_400,
        open: true,
        live: { price: c.priceOracle, coll: c.collateral, debt: c.debt, converted: c.converted, block: c.blockNumber },
      }),
    );
  }
  {
    const P = await lib("pwn/flows");
    const { loanDeadlineAt, viewFromSummary } = await lib("pwn/economics");
    const { formatUnitsExact } = await lib("utils/format");
    const now = 1_790_900_000;
    for (const f of json("verify/fixtures/pwn-flows.json").fixtures) {
      const v = viewFromSummary(f.summary);
      if (v.collateral.category !== "ERC20") continue;
      // As `pwnFlowLoan` (hooks/usePwnFlows.ts) hands a loan to the replay.
      const loan = {
        loanId: v.loanId,
        version: v.version,
        createdAt: v.createdAt,
        collSymbol: v.collateral.symbol,
        collAmount: v.collateral.amount,
        collExact: formatUnitsExact(v.collateral.amountRaw, v.collateral.decimals),
        collTokenId: null,
        creditSymbol: v.credit.symbol,
        creditDecimals: v.credit.decimals,
        principalRaw: v.credit.amountRaw,
        repayRaw: v.repayAmountRaw,
        apr: v.accruingInterestApr,
        fixedRaw: v.fixedInterestRaw ?? null,
        deadline: loanDeadlineAt(v),
      };
      const rp = P.pwnFlowReplay(loan, P.pwnFlowEvents(f.events, f.loanId), { now });
      const t = rp && P.pwnFlowTimeline(rp, { now });
      if (t?.live.pending) add("PWN", t);
    }
  }
  {
    const { liquityFlowTimeline, liquityForkFlowEvents } = await lib("shared/liquity-flows");
    const { isEbisuEvent } = await lib("shared/types/event-shape");
    const f = json("fixtures/liquity-fork-trove-page/ebisu-sample.json");
    const { chain: c } = f;
    add(
      "Trove",
      liquityFlowTimeline(liquityForkFlowEvents(f.events, isEbisuEvent), {
        collSymbol: c.symbol,
        debtSymbol: "ebUSD",
        surplusClaimed: false,
        now: f.events.at(-1).timestamp + 86_400,
        live: {
          price: c.priceUsd,
          block: c.blockNumber,
          coll: c.entireColl + 0.05,
          debt: c.entireDebt + 120,
          redistColl: 0.05,
          redistDebt: 100,
          batchFee: 20,
        },
      }),
      true,
    );
  }
  return out;
}

/** Each line of a model at a stop with its receipt and its tokens' receipts. */
export function lineReceipts(m, stop = m.liveStop) {
  const isLive = stop >= m.liveStop;
  const when = isLive ? "now" : "the end of the day";
  const st = stateAt(m, stop);
  return ["collateral", "debt"].flatMap((side) => {
    const unit = unitOf(m, side);
    return [...st[side].sources, ...st[side].bar]
      .filter((s) => (s.fill === "in" || s.fill === "out") && !s.unpriced?.length)
      .map((seg) => ({
        seg,
        side,
        unit,
        prov: flowSegmentProv(seg, side, when, isLive, m.daily, unit),
        tokens: (assetsAt(m, stop).flows.get(seg.key) ?? []).map((t) => ({
          ...t,
          prov: flowAssetProv(t.symbol, seg, side, when, isLive, m.daily, unit),
        })),
      }));
  });
}

const leg = (amount, price, extra = {}) =>
  flowLeg({ bucket: "in", symbol: "USDC", amount, price, block: 19_000_000, priceNote: "its price", ...extra });
const stated = (usd, amount) => ({
  ...{ bucket: "in", symbol: "WETH", amount, usd, price: null, stated: true, block: 19_000_000 },
  priceNote: "the value its event states",
});
const total = (which) => ({ ...stated(500.05, 500), sumOf: { events: 4, which, whose: "the day's" } });

/** One of every receipt built on opening, by file, then by the function that writes it: `from`, `prov`. */
export async function builtReceipts() {
  const out = [];
  const add = (from, prov) => out.push({ from, prov });
  for (const legs of [
    [leg(100, 1.0002)],
    [leg(100, 1.0002), leg(250, 0.9998)],
    [leg(100, 1, { face: true })],
    [leg(100, 1, { face: true }), leg(40, 1, { face: true })],
    [total("on 4 Jul 2022"), total("on 5 Jul 2022")],
    [stated(1200.5, 0.4)],
    [stated(1200.5, 0.4), stated(300.25, 0.1)],
  ])
    add("legsProv", legsProv("Supplied", "now", legs));
  for (const { model } of await modelsSinceLast())
    for (const stop of [model.liveStop, model.liveStop - 1])
      for (const { prov, tokens } of lineReceipts(model, stop)) {
        add("segmentProv", prov);
        for (const t of tokens) add("flowAssetProv", t.prov);
      }
  const span = () => ({ events: 3, first: 1_700_000_000, last: 1_710_000_000 });
  add("flowTokenProv", flowTokenProv("Deposited", "WETH", "this event", "line", { span }));
  for (const unit of ["WETH", "USD"])
    add("ledgerPartProv", ledgerPartProv("Deposited before", unit, "this event", "before", { span }));
  return { "lib/shared/flows-timeline-provenance.ts": out };
}
