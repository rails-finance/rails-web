// ONE LIDO LEND POSITION — /ethereum/lido-lend/<market id>-<account>.
// Two reads of rails-server's /api/lido-lend, in parallel: the position's row
// and its timeline (lib/lido-lend/page-data.ts). The head read of the chain
// runs in the browser after the page draws (position-view.tsx).

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import { LIDO_LEND_POSITION_ID, lidoLendPositionHref, splitLidoLendPositionId } from "@/lib/lido-lend/deployment";
import { loadLidoLendPosition } from "@/lib/lido-lend/page-data";
import { PositionReadProvider } from "@/components/shared/position-read";
import { LidoLendHistoryLoadingNote } from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import LidoLendPositionView from "./position-view";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ positionId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = decodeURIComponent((await params).positionId).toLowerCase();
  const { market, account } = splitLidoLendPositionId(id);
  return positionMetadata({
    session: "lido-lend",
    subject: LIDO_LEND_POSITION_ID.test(id) ? shortAddress(account) : id,
    canonicalPath: lidoLendPositionHref(market, account),
    image: "dynamic",
  });
}

export default async function LidoLendPositionPage({ params }: Props) {
  const typed = decodeURIComponent((await params).positionId).trim();
  if (!LIDO_LEND_POSITION_ID.test(typed)) notFound();
  const id = typed.toLowerCase();
  if (typed !== id) {
    const { market, account } = splitLidoLendPositionId(id);
    redirect(lidoLendPositionHref(market, account));
  }
  const data = await loadLidoLendPosition(id);
  if (data?.loading)
    return (
      <div className="py-8">
        <LidoLendHistoryLoadingNote />
      </div>
    );
  if (!data || (!data.position && !data.timeline)) notFound();
  // Focus gates the position by its market's tokens. The server render makes
  // no chain read; the head read in the browser reports its block.
  return (
    <PositionReadProvider
      focus={{ source: { loan: data.market.loan, collateral: data.market.collateral } }}
      read={null}
    >
      <LidoLendPositionView key={id} data={data} />
    </PositionReadProvider>
  );
}
