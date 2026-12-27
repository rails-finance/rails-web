// The browser entry aave-reads.test.mjs bundles: an Aave V3 account's page, or
// one event's address, from the saved sample. `base`: the explorer's path, which
// decides whether that address opens the position's page. Every read goes to the test's
// routes.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import AaveV3PositionView from "@/app/(app)/ethereum/aave-v3/[wallet]/position-view";
import sample from "../fixtures/aave-v3-position-page/sample.json";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const { wallet } = sample;

(window as unknown as { t: unknown }).t = {
  mount(eventId?: string, cutoffBlock: number | null = null, base = "/ethereum/aave-v3") {
    const page = h(AaveV3PositionView, {
      wallet,
      market: "prime",
      initialPosition: sample.positions.rows[0] as never,
      seed: {
        events: sample.timeline.events as never,
        cutoffBlock,
        opening: null,
        grouped: null,
        positionsFailed: false,
        place: null,
        whole: true,
        earlier: null,
        sinceZero: null,
        lastLife: null,
        tooLong: false,
      },
      fixtureChain: sample.chain as never,
    });
    const at = `${base}/${wallet}`;
    history.replaceState(null, "", `${eventId ? `${at}/event/${eventId}` : at}?market=prime`);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: eventId ? `${at}/event/${eventId}` : at },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams("market=prime") as never },
              h(PathParamsContext.Provider, { value: { wallet, ...(eventId ? { eventId } : {}) } }, page),
            ),
          ),
        ),
      ),
    );
  },
};
