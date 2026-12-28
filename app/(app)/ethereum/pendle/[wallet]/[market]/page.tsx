import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PendlePositionPage } from "@/components/protocol/pendle/position-page";
import { PendleWalletView } from "@/components/protocol/pendle/pendle-wallet-view";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { marketName } from "@/lib/pendle/format";
import { isPendleAddress, loadPendlePosition, pendleTitleData, positionIn } from "@/lib/pendle/position-page-data";
import { pendleFixture } from "@/lib/pendle/position-page-fixture";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { positionMetadata } from "@/lib/shared/page-metadata";

// One wallet's position in one Pendle market. The wallet's answer carries every
// market it names; the page draws the one in the URL. `?fixture=<name>`: on a
// preview or in local dev, a made-up answer (lib/pendle/position-page-fixture.ts).

interface Props {
  params: Promise<{ wallet: string; market: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { wallet: rawWallet, market: rawMarket } = await params;
  const wallet = rawWallet.toLowerCase();
  const market = rawMarket.toLowerCase();
  // The market as the page names it; none where the read did not answer.
  const data = await pendleTitleData(searchParams, wallet, market);
  const p = data && positionIn(data, market);
  return positionMetadata({
    session: "pendle",
    subject: wallet,
    market: p ? marketName(p.tokens) : undefined,
    canonicalPath: `/ethereum/pendle/${wallet}/${market}`,
  });
}

export default async function PendlePositionRoute({ params, searchParams }: Props) {
  const { wallet: rawWallet, market: rawMarket } = await params;
  const wallet = rawWallet.toLowerCase();
  const market = rawMarket.toLowerCase();
  if (!isPendleAddress(wallet) || !isPendleAddress(market)) notFound();
  const fixture = await pendleFixture(searchParams, wallet, market);
  if (fixture)
    return (
      <PageFixtureProvider value={{ name: fixture.name }}>
        <PendlePositionPage data={fixture.data ?? notFound()} market={market} />
      </PageFixtureProvider>
    );
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(wallet, 1, { explorer: "pendle", sample: null });
  const read = await loadPendlePosition(wallet, market);
  if (!read.ok) return <PendleWalletView wallet={wallet} data={null} failure={read} />;
  if (!positionIn(read.data, market)) notFound();
  return (
    <HolderFactsGate read={facts} found>
      <PendlePositionPage key={`${wallet}:${market}`} data={read.data} market={market} />
    </HolderFactsGate>
  );
}
