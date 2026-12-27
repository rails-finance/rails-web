import type { Metadata } from "next";
import { decodeEventId, eventMetadata, positionMetadata } from "@/lib/shared/page-metadata";
import { normalizeCdpId, normalizeMarket, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { polarisDepositHref } from "@/lib/polaris/routes";
import { loadPolarisDeposit } from "@/lib/polaris/sp-loan-page-data";
import { spEventLabel } from "@/lib/polaris/sp-event-prose";
import { depositEventPageDescription } from "@/lib/polaris/sp-loan-explorer";
import { depositPage } from "./deposit";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ market: string; id: string; eventId: string }>;
}

export const depositEventPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    const { Page: PolarisDepositPage } = depositPage(d);

    // The event's metadata, from the rows the parent page reads in the same
    // request (`loadPolarisDeposit`, cached). An event older than those rows
    // keeps the deposit's title.
    async function generateMetadata({ params }: Props): Promise<Metadata> {
      const { market: rawMarket, id: rawId, eventId } = await params;
      const market = normalizeMarket(rawMarket);
      const id = normalizeCdpId(rawId);
      const stable = market ? POLARIS_MARKET_CONFIG[market].stable.symbol : rawMarket;
      const named = {
        session: d.session,
        subject: `#${id ?? rawId}`,
        market: `${stable} Earn Pool`,
        noun: "Deposit",
      } as const;
      if (!market || !id) {
        return positionMetadata({ ...named, canonicalPath: `${d.basePath}/stability-pool/${rawMarket}/${rawId}` });
      }
      const decoded = decodeEventId(eventId);
      const data = await loadPolarisDeposit(d, market, id);
      const row = data && data !== "missing" ? data.rows.find((r) => r.event_key === decoded) : undefined;
      return eventMetadata({
        ...named,
        canonicalPath: `${polarisDepositHref(d, market, id)}/event/${encodeURIComponent(decoded)}`,
        event: row ? { actionLabel: spEventLabel(row), timestamp: Number(row.block_timestamp) } : null,
        description: row
          ? depositEventPageDescription(market, id, Number(row.block_timestamp))
          : `A Rails replay of this Polaris Earn Pool deposit on Sepolia: every operation from the pool's events, with a receipt on every number. Test tokens only.`,
        image: "explorer",
      });
    }

    // The parent deposit page, same params: the view reads `eventId` from the
    // route and draws the timeline alone in its pinned mode, the card on the
    // shared event page (rails-ops reference/app-anatomy.md, P4).
    async function Page({ params }: Props) {
      return PolarisDepositPage({ params });
    }

    return {
      generateMetadata,
      Page,
    };
  });
