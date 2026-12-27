// The browser entry history-unread.test.mjs bundles: a link to an event, over
// the shared position page and over a timeline that stands by itself.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const HELD = [1, 2].map((n) => ({
  id: `held-${n}`,
  txHash: `0x${String(n).repeat(64)}`,
  blockNumber: n * 100,
  timestamp: 1_700_000_000 + n * 3600,
  actionType: "supply",
  actionLabel: "Supply",
  flows: [],
  context: { protocol: "moonwell", data: {} },
}));
const w = window as unknown as { t: unknown; retries: number };
w.retries = 0;

function Page({ shared, rows, unread }: { shared: boolean; rows: number; unread: boolean }) {
  const tl = useTimelineEvents(HELD.slice(0, rows) as never, { protocolKey: "moonwell" } as never);
  const timeline = {
    tl,
    renderCard: (e: { id: string }) => h("p", null, e.id),
    retryHistory: unread ? () => void w.retries++ : undefined,
  } as never as Parameters<typeof ChainTruthTimeline>[0];
  return shared
    ? h(LendingPositionPage, {
        ...timeline,
        heading: null,
        overview: null,
        positionNotice: null,
        flows: { none: "No flows here.", standard: "S87" },
      } as never)
    : h(ChainTruthTimeline, timeline);
}

w.t = {
  /** `shared`: the shared position page, by the event's address; else a
   *  timeline outside it, by `?at=`. */
  mount(shared: boolean, rows: number, unread: boolean) {
    const at = shared ? "/ethereum/moonwell/0x11" : "/base/moonwell/0x11";
    const path = shared ? `${at}/event/gone-1` : at;
    history.replaceState(null, "", shared ? path : `${path}?at=gone-1`);
    const params = shared ? { wallet: "0x11", eventId: "gone-1" } : { wallet: "0x11" };
    const page = h(Page, { shared, rows, unread });
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: path },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams(location.search) as never },
              h(PathParamsContext.Provider, { value: params }, page),
            ),
          ),
        ),
      ),
    );
  },
};
