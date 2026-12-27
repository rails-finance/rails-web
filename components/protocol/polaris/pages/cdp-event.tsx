import type { Metadata } from "next";
import { eventMetadata, decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import { normalizeCdpId, normalizeMarket, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { loadPolarisPositionTail } from "@/lib/polaris/position-page-data";
import { polarisFixtureEvents } from "@/lib/polaris/position-page-fixture";
import { polarisPositionHref } from "@/lib/polaris/routes";
import { polarisEventHeading, polarisEventPageDescription } from "@/lib/polaris/explorer";
import { cdpPage } from "./cdp";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ market: string; id: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const cdpEventPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    const { Page: PolarisPositionPage } = cdpPage(d);

    // NOT reused from the parent (./cdp.tsx's own `generateMetadata`) — this
    // segment names the EVENT, which the parent's metadata knows nothing about.
    // `loadPolarisPositionTail` is the same `cache()`-wrapped read the parent
    // page and its own opengraph-image already call, so finding the event here
    // costs no second backend round trip within one request.
    //
    // The parent's own gate applies first: a segment that names neither market,
    // or an id that is not a number, names no CDP, and the parent page below
    // answers `notFound()` for it. Metadata for that case is the parent's own
    // position shape for the raw segments — never a throw from here.
    async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
      const { market: rawMarket, id: rawId, eventId } = await params;
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      if (!market || !id) {
        return positionMetadata({
          session: "polaris",
          subject: `#${rawId}`,
          canonicalPath: `${d.basePath}/${rawMarket}/${rawId}`,
          image: "dynamic",
        });
      }
      const decoded = decodeEventId(eventId);
      const fixture = await polarisFixtureEvents(searchParams, market, id);
      const events = fixture ? fixture.events : (await loadPolarisPositionTail(d, market, id)).events;
      const event = events?.find((e) => e.id === decoded) ?? null;
      return eventMetadata({
        session: "polaris",
        subject: `#${id}`,
        market: POLARIS_MARKET_CONFIG[market].stable.symbol,
        canonicalPath: `${polarisPositionHref(d, market, id)}/event/${encodeURIComponent(decoded)}`,
        event: event ? { actionLabel: polarisEventHeading(event), timestamp: event.timestamp } : null,
        description: event ? polarisEventPageDescription(market, id, event.timestamp) : undefined,
      });
    }

    // The parent CDP page, which finds it is on an event route from
    // `useParams().eventId`. `?fixture=` reaches it through `searchParams`.
    //
    // The Polaris tail is read WHOLE (lib/api/fetch-polaris-timeline.ts: no
    // window), so every event of every CDP is among `tl.sortedEvents` and the
    // pinned card never misses on a served-window cut the way a windowed family's
    // can. A miss here is a fabricated or stale id, and the timeline's own
    // not-found notice states that.
    async function Page({ params, searchParams }: Props) {
      return PolarisPositionPage({ params, searchParams });
    }

    return {
      generateMetadata,
      Page,
    };
  });
