"use client";

// The wallet overview's cards: one Compound card per Comet at its listing
// surface, each the link to its market page, as a listing row wraps its card
// (components/shared/chain-truth-listing.tsx) without the listing's toolbar or
// paging. The receipts name the Arbitrum lane the market page names
// (components/protocol/compound/compound-wallet-page.tsx, MarketSection).

import Link from "next/link";
import { CompoundPositionCard, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { COMPOUND_ARBITRUM_PAGE } from "@/lib/compound-arbitrum/page-deployment";
import type { CaptureSource } from "@/lib/shared/capture-source";
import { markNavStart } from "@/lib/perf/settle-marks";
import { ScopeNote, useScopedRows } from "@/components/shared/asset-scope-note";
import { rowAssetKeys } from "@/lib/shared/focus-row-keys";
import { overviewCardFocusSource } from "@/lib/compound/overview-focus";

export interface OverviewCard {
  key: string;
  /** The Comet's market page. */
  href: string;
  view: CompoundPositionView;
  /** The Comet read for this Comet; null where it holds nothing now. */
  live: CompoundMarketChainResponse | null;
}

const D = COMPOUND_ARBITRUM_PAGE;

export function CompoundArbitrumOverviewCards({
  cards,
  captureSource,
}: {
  cards: OverviewCard[];
  captureSource: CaptureSource;
}) {
  // Focus (ui-jobs 557): the Comets whose base token or held collateral is in
  // focus.
  const chain = D.deployment.chainId;
  const scoped = useScopedRows(
    cards,
    (c) =>
      rowAssetKeys(
        overviewCardFocusSource(
          D.deployment.markets.find((m) => m.key === c.key),
          c.live,
        ),
        chain,
      ),
    () => chain,
  );
  return (
    <div className="flex flex-col gap-3" data-compound-arbitrum-overview={cards.length} {...scoped.listProps}>
      <ScopeNote scoped={scoped} noun={["market", "markets"]} />
      {scoped.rows.map(({ key, href, view, live }) => (
        <div key={key} data-overview-market={key}>
          {/* Default prefetch; the reason is at `ListingRowLink` (components/shared/chain-truth-listing.tsx). */}
          <Link href={href} className="group/listing-row block" data-anatomy="N2" onClick={() => markNavStart(href)}>
            <CompoundPositionCard
              v={view}
              surface="listing"
              live={live ?? undefined}
              vocab={D.vocab(false)}
              session={D.session}
              lane={D.lane ? { ...D.lane, source: captureSource } : undefined}
              pagePath={href}
            />
          </Link>
        </div>
      ))}
    </div>
  );
}
