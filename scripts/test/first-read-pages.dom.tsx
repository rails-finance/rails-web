// The browser entry first-read-pages.test.mjs bundles: Maple's and PWN's
// position pages, handed nothing by their server.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import MaplePositionView from "@/app/(app)/ethereum/maple/[wallet]/position-view";
import PwnLoanView from "@/app/(app)/ethereum/pwn/[wallet]/position-view";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const unread = { initialEvents: null, initialCutoffBlock: null, initialOpening: null };

type Fiber = { memoizedProps: { value?: Record<string, unknown> } | null; return: Fiber | null };

(window as unknown as { t: unknown }).t = {
  /** Display's "Group like events", through the context the toolbar sets. */
  group(on: boolean) {
    const el = document.querySelector("[data-group-frame]")!;
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))!;
    let at = (el as unknown as Record<string, Fiber | null>)[key];
    while (at && typeof at.memoizedProps?.value?.setRowStamp !== "function") at = at.return;
    const set = at!.memoizedProps!.value!.set as (k: string, v: boolean) => void;
    flushSync(() => set("groupEvents", on));
  },
  mount(family: "maple" | "pwn", wallet: string) {
    const page =
      family === "maple"
        ? h(MaplePositionView, {
            ...unread,
            wallet,
            initialPosition: null,
            initialPoolState: null,
            initialGrouped: null,
          })
        : h(PwnLoanView, { ...unread, wallet, loanParam: null, initialSummaries: null });
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(
          AppRouterContext.Provider,
          { value: router as never },
          h(
            PathnameContext.Provider,
            { value: `/ethereum/${family}/${wallet}` },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h(PathParamsContext.Provider, { value: { wallet } }, page),
            ),
          ),
        ),
      ),
    );
  },
};
