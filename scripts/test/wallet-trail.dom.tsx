// The browser entry wallet-trail.test.mjs bundles: a position page's top
// (DetailTopRow with its owner, the wallet heading and the trail, H13) inside
// the app router's contexts, with a probe card that publishes the page's
// position name as a detail card does. `probe.render(name)` draws one case;
// the summary read (/api/chain/wallet/<address>/summary) is the test's route.
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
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
  usePublishProtocolRowWords,
} from "@/components/shared/position-card-strip";
import type { HeldHere } from "@/components/shared/position-heading";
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

function ProbeCard({ name, chainName }: { name: PositionName; chainName?: string }) {
  usePublishPositionCardName(name, null, chainName);
  return null;
}

/** A first view's heading words, published as the shell publishes them. */
interface FirstViewCase {
  protocol: string;
  icon: string;
  /** The name's market. */
  market?: string;
  /** The market's words where they differ from the name's (Sky's "sUSDS"). */
  marketText?: string;
  noun: string;
  id: string;
  /** The ID's words, as the family writes them. */
  idText?: string;
}

function ProbeFirstView({ f }: { f: FirstViewCase }) {
  const market = f.marketText ?? f.market;
  usePublishProtocolRowWords({
    protocol: { icon: f.icon, text: f.protocol, label: f.protocol },
    market: market ? { text: market, label: market, tip: `${market}, explained` } : null,
    id: f.idText ? { text: f.idText, label: "ID", tip: "The ID, explained" } : null,
    name: positionName({ market: f.market, noun: f.noun, id: f.id }),
    menu: null,
  });
  return null;
}

export interface TrailCase {
  session: SessionProtocol;
  pathname: string;
  search?: string;
  /** The route's event, on an event page. */
  eventId?: string;
  owner: PositionOwner;
  /** A Polaris page: the owner takes Polaris's trail inputs (ui-jobs 944). */
  polaris?: boolean;
  /** The probe card's name; none on a page with no card. */
  card?: { market?: string; noun: string; id: string; chainName?: string };
  /** A wallet's page in one protocol, and what it says it holds there. */
  walletPage?: boolean;
  held?: HeldHere;
  /** A first view's words in the card's place. */
  firstView?: FirstViewCase;
}

function Page({ c, extra }: { c: TrailCase; extra?: ReactNode }) {
  const search = useMemo(() => new URLSearchParams(c.search ?? ""), [c.search]);
  const owner = c.polaris ? { ...c.owner, trail: polarisTrail(POLARIS_2026_08, c.owner.wallet) } : c.owner;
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
          { value: c.eventId ? { eventId: c.eventId } : {} },
          h(
            PositionCardStripProvider,
            null,
            h(DetailTopRow, {
              walletPage: c.walletPage,
              held: c.held,
              session: c.session,
              wallet: c.owner.wallet,
              owner,
              tools: false,
              card: true,
            }),
            c.card
              ? h(ProbeCard, {
                  name: positionName({ market: c.card.market, noun: c.card.noun, id: c.card.id }),
                  chainName: c.card.chainName,
                })
              : null,
            c.firstView ? h(ProbeFirstView, { f: c.firstView }) : null,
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
