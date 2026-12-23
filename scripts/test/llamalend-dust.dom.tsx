// The browser entry llamalend-dust.test.mjs bundles: the wallet page's card
// over the page fixture's loan, and the event card with the reads at its block,
// each with the converted balance the test names.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LlamalendEventCard } from "@/components/protocol/llamalend/llamalend-event-card";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { createFlowFocusStore } from "@/lib/shared/flow-focus";
import { WalletPositionCard } from "@/components/wallet/wallet-position-card";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import sample from "../fixtures/llamalend-position-page/sample.json";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const loan = sample.position as unknown as LlamalendPositionSummary;
const TX = `0x${"2c".repeat(32)}`;
const BLOCK = 20_000_044;
const AT = 1_750_002_640;

function draw(node: ReactNode) {
  const el = document.createElement("section");
  document.getElementById("root")!.replaceChildren(el);
  flushSync(() =>
    createRoot(el).render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          PathnameContext.Provider,
          { value: "/test" },
          h(
            SearchParamsContext.Provider,
            { value: new URLSearchParams() as never },
            h(PathParamsContext.Provider, { value: {} }, node),
          ),
        ),
      ),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  /** The wallet page's card, the loan holding `raw` crvUSD wei converted. */
  wallet(raw: string, collateralRaw = loan.collateralRaw) {
    const row = {
      ...loan,
      collateralRaw,
      collateral: Number(collateralRaw) / 1e18,
      convertedRaw: raw,
      converted: Number(raw) / 1e18,
    };
    draw(
      h(WalletPositionCard, {
        position: {
          chain: 1,
          family: "llamalend",
          familyName: "LlamaLend",
          market: row.marketLabel,
          positionId: `${row.controller}:${row.user}`,
          href: null,
          status: "open",
          card: { kind: "llamalend", row },
          headRead: "read",
        } as never,
      }),
    );
  },
  /** An event's card on its event page; `read` is where the page's flow
   *  history stands, with no model. "row" draws it as a timeline row, with
   *  its spine. */
  event(data: Record<string, unknown>, read?: "reading" | "failed" | "row") {
    const event = {
      id: `${TX}:44`,
      txHash: TX,
      blockNumber: BLOCK,
      timestamp: AT,
      wallet: loan.user,
      actionType: String(data.eventType),
      actionLabel: String(data.eventType),
      flows: [],
      context: {
        protocol: "llamalend",
        data: {
          controller: loan.controller,
          collateralSymbol: "WETH",
          collateralDecimals: 18,
          borrowedSymbol: "crvUSD",
          borrowedDecimals: 18,
          borrowedIsCrvusd: true,
          ...data,
        },
      },
    };
    const shell = {
      title: "Event",
      timestamp: AT,
      contract: {
        heading: "Event",
        title: "head",
        facts: [],
        n: 1,
        total: 1,
        blockNumber: BLOCK,
        txHash: TX,
        eventId: event.id,
        previousHref: null,
        nextHref: null,
        timelineHref: "/test",
        description: "",
      },
    };
    if (read === "row") return draw(h(LlamalendEventCard, { event } as never));
    const card = h(EventPageContext.Provider, { value: shell as never }, h(LlamalendEventCard, { event } as never));
    const focus = read && { store: createFlowFocusStore(), model: null, events: [], read };
    draw(focus ? h(FlowFocusContext.Provider, { value: focus }, card) : card);
  },
};
