// Run by scripts/test/polaris-defensive.test.mjs through tsx (the components
// are .tsx and import through `@/`): the defensive-market fixture's CDP card,
// listing row and notice, and the markets view, rendered on the server
// and printed as JSON (ui-jobs 1024).
import { createElement as h } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderOnPolaris as renderToStaticMarkup } from "./polaris.providers.tsx";
import {
  PolarisPositionCard,
  viewFromChain,
  viewFromSummary,
} from "@/components/protocol/polaris/polaris-position-card";
import { PolarisPositionNotice } from "@/components/protocol/polaris/polaris-position-notice";
import { PolarisMarketsView } from "@/components/protocol/polaris/polaris-markets-view";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { polarisPositionToMarkdown } from "@/lib/polaris/position-to-markdown";
import { liveMcrProv, liveModeProv } from "@/lib/polaris/live-provenance";
import { DEFENSIVE_BOARD, DEFENSIVE_BOOK, DEFENSIVE_CHAIN, DEFENSIVE_SUMMARY } from "./polaris-defensive.fixture.mjs";

// The holder pill and the focus scope read the app router.
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const render = (el) =>
  renderToStaticMarkup(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        PathnameContext.Provider,
        { value: "/sepolia/polaris" },
        h(SearchParamsContext.Provider, { value: new URLSearchParams() }, el),
      ),
    ),
  );

const detail = viewFromChain(POLARIS_2026_08, DEFENSIVE_CHAIN);
const row = viewFromSummary(POLARIS_2026_08, DEFENSIVE_SUMMARY, DEFENSIVE_BOARD);

process.stdout.write(
  JSON.stringify({
    detailMcr: detail.mcr,
    rowMcr: row.mcr,
    card: render(h(PolarisPositionCard, { v: detail, exports: null })),
    row: render(h(PolarisPositionCard, { v: row, surface: "listing" })),
    notice: render(h(PolarisPositionNotice, { v: detail, chain: DEFENSIVE_CHAIN, chainSettled: true, late: false })),
    markets: render(
      h(PolarisMarketsView, { deployment: POLARIS_2026_08, chain: DEFENSIVE_BOARD, book: DEFENSIVE_BOOK }),
    ),
    markdown: polarisPositionToMarkdown(POLARIS_2026_08, {
      view: detail,
      chain: DEFENSIVE_CHAIN,
      events: [],
      generatedAt: new Date(Date.UTC(2026, 11, 10)),
    }),
    // A failed DEFENSIVE_MODE_MCR() / MCR() read arrives as 0.
    marketsNoGate: render(
      h(PolarisMarketsView, {
        deployment: POLARIS_2026_08,
        chain: { ...DEFENSIVE_BOARD, markets: DEFENSIVE_BOARD.markets.map((m) => ({ ...m, defensiveMcr: 0 })) },
        book: DEFENSIVE_BOOK,
      }),
    ),
    markdownNoMcr: polarisPositionToMarkdown(POLARIS_2026_08, {
      view: { ...detail, mcr: 0 },
      chain: { ...DEFENSIVE_CHAIN, mcr: 0 },
      events: [],
      generatedAt: new Date(Date.UTC(2026, 11, 10)),
    }),
    // A market getter that failed arrives as null (ui-jobs 936).
    unread: (() => {
      const chain = {
        ...DEFENSIVE_CHAIN,
        interestRate: null,
        primaryRate: null,
        secondaryRate: null,
        defensiveMode: null,
        reserveToDebtRatio: null,
        mcr: null,
        defensiveMcr: null,
        price: { ...DEFENSIVE_CHAIN.price, curve: null, ethUsd: null, pethUsd: null },
      };
      const view = viewFromChain(POLARIS_2026_08, chain);
      return {
        collUsd: view.collUsd,
        card: render(h(PolarisPositionCard, { v: view, exports: null })),
        notice: render(h(PolarisPositionNotice, { v: view, chain, chainSettled: true, late: false })),
        markdown: polarisPositionToMarkdown(POLARIS_2026_08, {
          view,
          chain,
          events: [],
          generatedAt: new Date(Date.UTC(2026, 11, 10)),
        }),
      };
    })(),
    // The feed's price failed; the curve's and ETH's answered.
    noFeed: (() => {
      const chain = { ...DEFENSIVE_CHAIN, price: { ...DEFENSIVE_CHAIN.price, pethInDebt: null } };
      const view = viewFromChain(POLARIS_2026_08, chain);
      return {
        collUsd: view.collUsd,
        equity: view.equity,
        markdown: polarisPositionToMarkdown(POLARIS_2026_08, {
          view,
          chain,
          events: [],
          generatedAt: new Date(Date.UTC(2026, 11, 10)),
        }),
      };
    })(),
    mcrReceipt: liveMcrProv(POLARIS_2026_08, true, "usdp"),
    modeReceipt: liveModeProv(POLARIS_2026_08, "usdp"),
  }),
);
