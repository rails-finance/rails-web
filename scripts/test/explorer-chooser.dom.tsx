// The browser entry explorer-chooser.test.mjs bundles: the site menu
// (components/nav/wallet-panel.tsx) with its protocol rows, over a listing's
// address reader, inside the app router's contexts.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { closeWalletPanel, openWalletPanel, WalletPanel } from "@/components/nav/wallet-panel";
import { useUrlSearchParams } from "@/lib/shared/use-url-search-params";

const router = {
  back() {},
  forward() {},
  refresh() {},
  hmrRefresh() {},
  push() {},
  replace() {},
  prefetch() {},
};

/** The search a listing reads its rows by. */
function Listing() {
  return h("output", null, useUrlSearchParams("").toString());
}

const root = createRoot(document.getElementById("root")!);
const at = (path: string) => {
  const { pathname, searchParams } = new URL(path, "http://dom.test");
  window.history.pushState(null, "", path);
  flushSync(() =>
    root.render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          PathnameContext.Provider,
          { value: pathname },
          h(SearchParamsContext.Provider, { value: searchParams as never }, h(Listing), h(WalletPanel)),
        ),
      ),
    ),
  );
};

Object.assign(window, { t: { at, open: () => openWalletPanel(null, "chooser"), close: closeWalletPanel } });
