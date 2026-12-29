// The browser entry page-heading.test.mjs bundles: the heading of a page of
// each kind (RailHeader, SubPageHeader) inside the app router's contexts, and
// two table rows for the row's border. `probe.render(name)` draws one page.
import { createElement as h, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { RailHeader } from "@/components/shared/rail-header";
import { SubPageHeader } from "@/components/shared/sub-page-header";
import { PROTOCOLS } from "@/lib/shared/protocols";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const entry = (href: string) => PROTOCOLS.find((p) => p.href === href)!;
const h1 = (text: string) => h("h1", { className: "sr-only" }, text);
const rail = (href: string, venue: "listing" | "subPage" | "info", title: string, stamp?: ReactNode) =>
  h("div", null, h(RailHeader, { session: entry(href).session, venue, stamp }), h1(title));

/** [pathname, page] */
const PAGES: Record<string, [string, () => ReactNode]> = {
  listing: ["/ethereum/fluid", () => rail("/ethereum/fluid", "listing", "Fluid Positions", h("i", null, "2 min"))],
  vaults: ["/ethereum/fluid/vaults", () => h(SubPageHeader, { protocol: entry("/ethereum/fluid"), title: "Vaults" })],
  vault: [
    "/ethereum/fluid/vaults/1",
    () => h(SubPageHeader, { protocol: entry("/ethereum/fluid"), title: "ETH / USDC", item: true }),
  ],
  info: ["/ethereum/fluid/info", () => rail("/ethereum/fluid", "info", "About this explorer")],
  assets: ["/ethereum/aave-v3/assets", () => rail("/ethereum/aave-v3", "subPage", "Aave V3 assets")],
  branches: [
    "/ethereum/liquity-v2/branches",
    () =>
      h(SubPageHeader, {
        protocol: entry("/ethereum/liquity-v2"),
        title: "Branches & how redemption reaches them",
        block: 26_000_000,
        learnMore: { title: "Branches", body: "How a branch works." } as never,
      }),
  ],
  unread: [
    "/ethereum/liquity-v2/branches",
    () => h(SubPageHeader, { protocol: entry("/ethereum/liquity-v2"), title: "Branches", block: null }),
  ],
  onePage: ["/ethereum/lido/info", () => rail("/ethereum/lido", "info", "About this explorer")],
  testnet: ["/sepolia/polaris", () => rail("/sepolia/polaris", "listing", "Polaris positions")],
  noSection: [
    "/sepolia/polaris/other",
    () => rail("/sepolia/polaris", "subPage", "Another page", h("i", null, "2 min")),
  ],
  base: ["/base/aave-v3", () => rail("/base/aave-v3", "listing", "Aave V3 positions on Base")],
  arbitrum: ["/arbitrum/aave-v3/info", () => rail("/arbitrum/aave-v3", "info", "About this explorer")],
};

const Rows = () =>
  h(
    "table",
    { className: "dt" },
    h(
      "tbody",
      null,
      ["one", "two"].map((k) =>
        h("tr", { key: k, id: k, "data-anatomy": "D4" }, h("td", null, h("a", { href: "#", id: `${k}-link` }, k))),
      ),
    ),
  );

const root = createRoot(document.getElementById("root")!);
(window as unknown as { probe: unknown }).probe = {
  render(name: string) {
    const [pathname, page] = PAGES[name] ?? ["/", () => h(Rows)];
    flushSync(() =>
      root.render(
        h(
          AppRouterContext.Provider,
          { value: router as never, key: name },
          h(
            PathnameContext.Provider,
            { value: pathname },
            h(
              SearchParamsContext.Provider,
              { value: new URLSearchParams() as never },
              h("div", null, page(), h("div", { style: { height: 3000 } })),
            ),
          ),
        ),
      ),
    );
  },
};
