import { ARBITRUM_CHAIN_ID } from "@/lib/shared/chains";
import { timedRead } from "@/lib/shared/position-read-server";
// One Compound V3 position on Arbitrum: a Comet and a wallet. The Comet read
// and the history are the whole wallet's (one batched call answers every
// Comet); the view draws the market this URL names
// (rails-ops reference/arbitrum-position-first-lane.md).

import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import type { Metadata } from "next";
import { after } from "next/server";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { compoundArbitrumMarketOf } from "@/lib/compound-arbitrum/asset-catalog";
import { compoundArbitrumMarketHref } from "@/lib/compound-arbitrum/routes";
import { loadCompoundArbitrumTail } from "@/lib/compound-arbitrum/position-page-data";
import { recordCompoundArbitrumVisit } from "@/lib/compound-arbitrum/record-visit";
import { compoundBoxAsked, compoundBoxFilterOf } from "@/lib/compound-v3/box-filter";
import CompoundArbitrumMarketView from "./position-view";

interface Props {
  params: Promise<{ market: string; wallet: string }>;
  /** Absent on the event route, which draws this page. */
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

// Every figure is read at one block per request; nothing is cacheable across requests.
export const dynamic = "force-dynamic";

/** The chain reader calls viem's `getAddress`, which throws outside its try —
 *  a malformed wallet is turned away here. */
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { market, wallet } = await params;
  const m = compoundArbitrumMarketOf(market);
  return positionMetadata({
    session: "compound-v3-arbitrum",
    subject: wallet,
    market: m?.label,
    canonicalPath: compoundArbitrumMarketHref(m?.key ?? market, wallet),
    image: "dynamic",
  });
}

export default async function CompoundArbitrumMarketPage({ params, searchParams }: Props) {
  const { market: rawMarket, wallet: raw } = await params;
  const market = compoundArbitrumMarketOf(rawMarket);
  if (!market || !ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  // The four Comets at one block, and the history from rails-server's store;
  // either that misses its budget is left to the client half.
  // A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs 998),
  // from the map's answer, beside the tail.
  const sp = (await searchParams) ?? {};
  const [tail, boxFilter] = await Promise.all([loadCompoundArbitrumTail(wallet), compoundBoxFilterOf(sp, "arbitrum")]);
  // The chain read the figures stand on, as the card states it (ui-jobs 512).
  const read = await timedRead(readOfHeadAnswer(tail.head), ARBITRUM_CHAIN_ID);

  // One post of this render's Comet read, once the response is sent; a stale
  // stub or a missed read posts nothing.
  if (tail.head) {
    const read = tail.head;
    const markets = tail.historyMarketKeys;
    after(() => recordCompoundArbitrumVisit(read, markets));
  }

  return (
    <PositionReadProvider focus={{ source: tail.head }} key={`${market.key}:${wallet}`} read={tail.head ? read : null}>
      <CompoundArbitrumMarketView
        key={`${market.key}:${wallet}`}
        wallet={wallet}
        market={market.key}
        initialWallet={tail.head}
        initialTimeline={tail.timeline}
        boxFilter={boxFilter}
        boxAsked={compoundBoxAsked(sp)}
      />
    </PositionReadProvider>
  );
}
