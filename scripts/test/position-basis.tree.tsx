// A position card under the page's read (components/shared/position-read.tsx),
// rendered on the server by position-basis.render.mjs: the frame's
// `data-position-basis` follows the read the stamp states. A .tsx file, so the
// card reads the module instances the pages do.
import type { ReactNode } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LidoLendPositionCard } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { PositionReadProvider } from "@/components/shared/position-read";
import { FIXTURE_ACCOUNTS, fixturePositions } from "@/lib/lido-lend/fixtures";
import { lidoLendSummary } from "@/lib/lido-lend/rows";
import type { PositionRead } from "@/lib/shared/position-read";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

function Shell({ children }: { children: ReactNode }) {
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/ethereum/lido-lend">
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>{children}</SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

/** The borrower's card under a page read of `read`; `provider: false`, under
 *  none; `listing`, its listing card. */
export function BasisTree({
  read,
  provider = true,
  listing = false,
}: {
  read: PositionRead | null;
  provider?: boolean;
  listing?: boolean;
}) {
  const p = lidoLendSummary(fixturePositions({ user: FIXTURE_ACCOUNTS.borrower }).rows)!;
  const card = <LidoLendPositionCard p={p} surface={listing ? "listing" : "detail"} />;
  return <Shell>{provider ? <PositionReadProvider read={read}>{card}</PositionReadProvider> : card}</Shell>;
}
