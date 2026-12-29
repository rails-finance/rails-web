// The browser entry polaris-holder-pages.test.mjs bundles: an Earn Pool
// deposit's, a Floor Loan's and a pETH account's page over a saved first
// read. Every address the page asks for answers 404.
import { type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import PethView from "@/app/(app)/sepolia/polaris/peth/[address]/peth-view";
import LoanView from "@/app/(app)/sepolia/polaris/reserve-loans/[id]/loan-view";
import DepositView from "@/app/(app)/sepolia/polaris/stability-pool/[market]/[id]/deposit-view";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { HolderFactsProvider } from "@/components/shared/holder-facts";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";

const asked: string[] = [];
window.fetch = async (input) => {
  asked.push(String(input));
  return new Response("{}", { status: 404 });
};
const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

type Page = { path: string; params: Record<string, string>; view: (initial: never) => ReactNode };
const PAGES: Record<string, (holder: string) => Page> = {
  deposit: () => ({
    path: "stability-pool/usdp/40",
    params: { market: "usdp", id: "40" },
    view: (initial) => <DepositView market="usdp" tokenId="40" initial={initial} />,
  }),
  loan: () => ({
    path: "reserve-loans/63",
    params: { id: "63" },
    view: (initial) => <LoanView loanId="63" initial={initial} />,
  }),
  peth: (address) => ({
    path: `peth/${address}`,
    params: { address },
    view: (initial) => <PethView address={address} initial={initial} eventMap={null} />,
  }),
};

(window as unknown as { t: unknown }).t = {
  /** `came`: what the page came with about its holder. */
  mount(page: string, holder: string, initial: never, came: { name?: string | null } | null) {
    const { path, params, view } = PAGES[page](holder);
    const facts = came && { address: holder, chainId: SEPOLIA_CHAIN_ID, kind: undefined, ipor: null, ...came };
    history.replaceState(null, "", `/sepolia/polaris/${path}`);
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value={`/sepolia/polaris/${path}`}>
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <PathParamsContext.Provider value={params}>
                <PolarisDeploymentProvider apiId={POLARIS_2026_08.apiId}>
                  <HolderFactsProvider value={facts as never}>{view(initial)}</HolderFactsProvider>
                </PolarisDeploymentProvider>
              </PathParamsContext.Provider>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      ),
    );
  },
  asked: () => asked,
};
