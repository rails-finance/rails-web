// One Lido Lend market — /ethereum/lido-lend/markets/<market id>. The reads
// are rails-server's (lib/lido-lend/page-data.ts); the view is client-side.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { protocolForSession } from "@/lib/shared/protocols";
import { lidoLendMarket } from "@/lib/lido-lend/deployment";
import { loadLidoLendMarket } from "@/lib/lido-lend/page-data";
import { LidoLendMarketView } from "@/components/protocol/lido-lend/lido-lend-market-view";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ marketId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = lidoLendMarket((await params).marketId);
  return m
    ? {
        title: `Lido Lend ${m.label} market`,
        description: `The ${m.label} market of Lido Lend on Ethereum: its totals, its controls and the lender vault.`,
      }
    : {};
}

export default async function LidoLendMarketRoute({ params }: Props) {
  const data = await loadLidoLendMarket((await params).marketId);
  const protocol = protocolForSession("lido-lend");
  if (!data || !protocol) notFound();
  return <LidoLendMarketView data={data} protocol={protocol} />;
}
