import type { Metadata } from "next";
import { decodeEventId, eventMetadata, positionMetadata } from "@/lib/shared/page-metadata";
import { polarisPethAccountHref } from "@/lib/polaris/routes";
import { PETH_ACCOUNT_DESCRIPTION, pethAddressForMetadata, pethAddressOf } from "@/lib/polaris/peth-address";
import { isPethRefusal, loadPolarisPeth } from "@/lib/polaris/peth-page-data";
import { pethKindLabel, pethRowId } from "@/lib/polaris/peth-ledger";
import { pethPage } from "./peth";
import { openPage } from "./open-page";
import type { PolarisDeployment } from "@/lib/polaris/deployments";

interface Props {
  params: Promise<{ address: string; eventId: string }>;
}

export const pethEventPage = (record: PolarisDeployment | null) =>
  openPage<Props>(record, (d) => {
    const { Page: PolarisPethPage } = pethPage(d);

    // The row's metadata, from the account page's read (`loadPolarisPeth`,
    // cached for the request).
    async function generateMetadata({ params }: Props): Promise<Metadata> {
      const { address: raw, eventId } = await params;
      const address = pethAddressForMetadata(raw);
      const subject = address ? `${address.slice(0, 6)}…${address.slice(-4)}` : decodeURIComponent(raw);
      const named = { session: d.session, subject, noun: "pETH account" } as const;
      if (!address)
        return positionMetadata({ ...named, canonicalPath: polarisPethAccountHref(d, decodeURIComponent(raw)) });
      const decoded = decodeEventId(eventId);
      const data = await loadPolarisPeth(d, address);
      const row =
        data && !isPethRefusal(data)
          ? (data.rows ?? []).find((r) => pethRowId(r) === decoded.toLowerCase())
          : undefined;
      return eventMetadata({
        ...named,
        canonicalPath: `${polarisPethAccountHref(d, address)}/event/${encodeURIComponent(decoded)}`,
        event: row ? { actionLabel: pethKindLabel(row.kind), timestamp: Number(row.block_timestamp ?? 0) } : null,
        description: PETH_ACCOUNT_DESCRIPTION,
        image: "explorer",
      });
    }

    // The account page: its view reads `eventId` from the route and draws the
    // timeline alone in its pinned mode (rails-ops reference/app-anatomy.md, P4).
    async function Page({ params }: Props) {
      const p = await params;
      await pethAddressOf(d, p.address, `/event/${encodeURIComponent(decodeEventId(p.eventId))}`);
      return PolarisPethPage({ params: Promise.resolve(p) });
    }

    return {
      generateMetadata,
      Page,
    };
  });
