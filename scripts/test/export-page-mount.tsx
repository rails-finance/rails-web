// What the lending families' copy tests mount a position page in, and what
// they read back (export-page.mjs): the clipboard, and every address asked for.
import { createElement as h, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { PageFixtureProvider, type PageFixture } from "@/components/shared/page-fixture";
import { PositionCardStripProvider } from "@/components/shared/position-card-strip";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

/** `page` answers the fixture's page: its element, its address and its route's params. */
export function probeCopy<Saved>(
  page: (saved: Saved) => {
    element: ReactElement;
    path: string;
    params: Record<string, string>;
    /** The position reads its cards ask for, by transaction. */
    positionStates?: PageFixture["positionStates"];
  },
) {
  const asked: string[] = [];
  const copied: string[] = [];
  // `?clipboard`: the browser's.
  if (!location.search.includes("clipboard"))
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (t: string) => {
          if (probe.refuse) throw new Error("refused");
          copied.push(t);
        },
      },
    });
  window.fetch = async (input) => {
    asked.push(String(input));
    return new Response("", { status: 404 });
  };
  const probe = {
    /** The clipboard takes nothing while set. */
    refuse: false,
    asked,
    copied,
    mount(saved: Saved) {
      const { element, path, params, positionStates } = page(saved);
      history.replaceState(null, "", path);
      const within = [
        [AppRouterContext.Provider, router],
        [PathnameContext.Provider, path],
        [SearchParamsContext.Provider, new URLSearchParams()],
        [PathParamsContext.Provider, params],
        [PageFixtureProvider, { name: "sample", positionStates }],
        [PositionCardStripProvider, undefined],
      ] as [never, unknown][];
      flushSync(() =>
        createRoot(document.getElementById("root")!).render(
          within.reduceRight((inner, [Provider, value]) => h(Provider, { value } as never, inner), element),
        ),
      );
    },
  };
  (window as unknown as { probe: unknown }).probe = probe;
}
