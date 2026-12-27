import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listingMetadata, positionMetadata } from "@/lib/shared/page-metadata";
import { normalizeCdpId, normalizeMarket, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { loadPolarisPositionTail } from "@/lib/polaris/position-page-data";
import { NEVER_MINTED } from "@/lib/polaris/no-record";
import { polarisPositionHref } from "@/lib/polaris/routes";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PolarisPositionPage as CdpPage } from "@/components/protocol/polaris/position-page";
import { polarisFixtureEvents } from "@/lib/polaris/position-page-fixture";
import { polarisSummaryFromEvents } from "@/lib/polaris/summary-from-events";
import { AimGate } from "@/components/shared/aim-gate";
import { polarisMarketKeys } from "@/lib/polaris/focus-keys";
import { POLARIS_CHAIN_ID } from "@/lib/polaris/asset-catalog";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { foundPosition } from "@/lib/shared/holder-facts";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ market: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const cdpPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    /** The metadata a never-minted number gets — the same words the 404 body
     *  leads with, so the tab and the page agree. */
    const NOT_A_CDP_TITLE = "Not a position";

    async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
      const { market: rawMarket, id: rawId } = await params;
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      // A number nobody ever minted must not be indexed as "USDp CDP #999999"
      // with a share card drawn for it. The loader is wrapped in React `cache`,
      // so asking it here costs no second read — this is the same call the page
      // body below makes.
      if (
        market &&
        id &&
        !(await polarisFixtureEvents(d, searchParams, market, id)) &&
        (await loadPolarisPositionTail(d, market, id)).missing
      ) {
        return {
          ...listingMetadata({
            title: NOT_A_CDP_TITLE,
            canonicalPath: d.basePath,
            description: NEVER_MINTED,
          }),
          robots: { index: false, follow: true },
        };
      }
      return positionMetadata({
        session: d.session,
        subject: `#${id ?? rawId}`,
        market: market ? POLARIS_MARKET_CONFIG[market].stable.symbol : undefined,
        canonicalPath: market && id ? polarisPositionHref(d, market, id) : `${d.basePath}/${rawMarket}/${rawId}`,
        image: "dynamic",
      });
    }

    async function Page({ params, searchParams }: Props) {
      const { market: rawMarket, id: rawId } = await params;
      // A CDP is (market, id). A segment that names neither market, or an id that
      // is not a number, names no CDP at all.
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      if (!market || !id) notFound();

      // A fixture of another CDP is a 404: a fixture page never falls through to
      // live reads.
      const fixture = await polarisFixtureEvents(d, searchParams, market, id);
      if (fixture) {
        const { name, events } = fixture;
        if (!events) notFound();
        // The rows do not hold a minted CDP's holder; the index's summary does, and
        // here the opening transaction's sender stands in for it.
        const summary = polarisSummaryFromEvents(market, id, events);
        return (
          <PageFixtureProvider value={{ name }}>
            <CdpPage
              key={`${market}:${id}`}
              market={market}
              cdpId={id}
              initialSummary={summary && { ...summary, owner: summary.owner || summary.ownerAtOpen }}
              initialEvents={events}
              fixtureChain={fixture.chain}
              fixtureNow={fixture.now}
            />
          </PageFixtureProvider>
        );
      }

      // The index lane only. The chain lane — the CDP's own getters at head, and
      // this page's primary truth — stays in the client half; see the loader.
      const tailRead = loadPolarisPositionTail(d, market, id);
      const holder = startHolderFacts(() => tailRead.then((t) => t.position?.owner), POLARIS_CHAIN_ID, {
        explorer: d.session,
        sample: null,
      });
      const tail = await tailRead;

      // A number nobody ever minted on this market. Only the index ANSWERING with
      // nothing, confirmed against head state, reaches this — a backend that
      // failed to answer leaves `missing` false and hands the client an unseeded
      // view to retry, exactly as before. See the loader for the whole rule.
      //
      // This resolves to a real 404 because no Suspense boundary sits above the
      // segment: `layout.tsx` beside this file is a fragment and a probe. A
      // boundary here would flush the shell first and pin the status at 200. The
      // body comes from `not-found.tsx` alongside this file.
      if (tail.missing) notFound();

      // Focus (ui-jobs 557): the position is held behind the gate when neither its
      // market's stablecoin nor pETH is in focus; its events' addresses draw this page.
      return (
        <AimGate keys={polarisMarketKeys(d, market)} chain={POLARIS_CHAIN_ID} what="This Polaris position">
          <HolderFactsGate read={holder} found={foundPosition(tail)}>
            <CdpPage
              key={`${market}:${id}`}
              market={market}
              cdpId={id}
              initialSummary={tail.position}
              initialEvents={tail.events}
              initialPositionsFailed={tail.positionsFailed}
            />
          </HolderFactsGate>
        </AimGate>
      );
    }

    return {
      generateMetadata,
      Page,
    };
  });
