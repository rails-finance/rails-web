// The browser entry wallet-trail.test.mjs bundles: a position page's top
// (DetailTopRow with its owner, the wallet heading and the trail, H13) inside
// the app router's contexts, with a probe card that publishes the page's
// position name as a detail card does. `probe.render(name)` draws one case;
// the summary read (/api/chain/wallet/<address>/summary) is the test's route.
import { createElement as h, useMemo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import {
  PositionCardStripProvider,
  usePublishPositionCardName,
  type TrailStatus,
} from "@/components/shared/position-card-strip";
import type { PositionOwner } from "@/components/shared/wallet-heading";
import { positionName, type PositionName } from "@/lib/shared/position-name";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { WALLET_TRAIL_CASES } from "./wallet-trail.cases";

const router = {
  back() {},
  forward() {},
  refresh() {},
  hmrRefresh() {},
  push() {},
  replace() {},
  prefetch() {},
};

function ProbeCard({ name, status }: { name: PositionName; status: TrailStatus | null }) {
  usePublishPositionCardName(name, status);
  return null;
}

export interface TrailCase {
  session: SessionProtocol;
  pathname: string;
  search?: string;
  owner: PositionOwner;
  /** A Polaris page: the owner takes Polaris's trail inputs (ui-jobs 944). */
  polaris?: boolean;
  /** The probe card's name and status; none on a page with no card. */
  card?: { market?: string; noun: string; id: string; status: TrailStatus | null };
}

function Page({ c, extra }: { c: TrailCase; extra?: ReactNode }) {
  const search = useMemo(() => new URLSearchParams(c.search ?? ""), [c.search]);
  const owner = c.polaris ? { ...c.owner, trail: polarisTrail(c.owner.wallet) } : c.owner;
  return h(
    AppRouterContext.Provider,
    { value: router as never },
    h(
      PathnameContext.Provider,
      { value: c.pathname },
      h(
        SearchParamsContext.Provider,
        { value: search as never },
        h(
          PathParamsContext.Provider,
          { value: {} },
          h(
            PositionCardStripProvider,
            null,
            h(DetailTopRow, { session: c.session, wallet: c.owner.wallet, owner, tools: false, card: true }),
            c.card
              ? h(ProbeCard, {
                  name: positionName({ market: c.card.market, noun: c.card.noun, id: c.card.id }),
                  status: c.card.status,
                })
              : null,
            extra,
          ),
        ),
      ),
    ),
  );
}

const root = createRoot(document.getElementById("root")!);
(window as unknown as { probe: unknown }).probe = {
  render(name: string | null) {
    const c = name ? (WALLET_TRAIL_CASES as Record<string, TrailCase>)[name] : null;
    flushSync(() => root.render(c ? h(Page, { key: name, c }) : null));
  },
};
