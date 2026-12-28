// A wallet's share of one Balancer V3 pool (rails-ops ui-jobs 569), at
// `/<chain>/balancer-v3/position/<pool>/<wallet>`: the card, then the
// readout under it. One read of rails-server's at-block route
// (lib/api/fetch-balancer.ts) serves both. The layout is Uniswap's
// (components/protocol/uniswap/uniswap-position-page.tsx). On Ethereum, an
// answer that holds the wallet's whole history draws the shared position page
// instead (position-page.tsx).
//
// SERVER-ONLY: the read uses the bearer token.

import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { HistoryTitleRow } from "@/components/shared/history-tag";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { PositionRead, PositionUnread } from "@/components/shared/position-on-visit";
import { AimGate } from "@/components/shared/aim-gate";
import { assetKey } from "@/lib/shared/asset-family";
import { isWallet } from "@/components/protocol/uniswap/uniswap-wallet-positions";
import { BalancerPositionCard } from "@/components/protocol/balancer/balancer-position-card";
import { BalancerReadout } from "@/components/protocol/balancer/balancer-readout";
import { BalancerPosition } from "@/components/protocol/balancer/position-page";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { fetchBalancerPosition, type BalAnswer } from "@/lib/api/fetch-balancer";
import { balEventDescription, balEventTitle } from "@/lib/balancer/explorer";
import { balHistory, historyPlaced } from "@/lib/balancer/position-events";
import { balancerFixture } from "@/lib/balancer/position-page-fixture";
import type { BalPositionRead, BalShareValues } from "@/lib/balancer/types";
import { eventTitleWords } from "@/lib/shared/event-title";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { balPosition } from "@/lib/balancer/position";
import { BAL_CHAINS, type BalChainId } from "@/lib/balancer/chains";
import { POSITION_PAGE, REFUSED } from "@/lib/balancer/words";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

/** One read per request: the metadata and the page share it. */
export const loadBalancerPosition = cache((chainId: BalChainId, pool: string, wallet: string) =>
  fetchBalancerPosition(chainId, pool, wallet),
);

type Search = Promise<{ fixture?: string | string[] }> | undefined;

/** The page's answer: a sample's where `?fixture=` names one, with its values
 *  per BPT, else the read. */
async function positionAnswer(
  chainId: BalChainId,
  pool: string,
  wallet: string,
  search: Search,
): Promise<{ answer: BalAnswer<BalPositionRead>; sample: { name: string; values: BalShareValues | null } | null }> {
  const s = chainId === 1 ? await balancerFixture(search, pool, wallet) : null;
  return s
    ? {
        answer: s.data ? { kind: "ok", data: s.data.position } : { kind: "not-found" },
        sample: { name: s.name, values: s.data?.values ?? null },
      }
    : { answer: await loadBalancerPosition(chainId, pool.toLowerCase(), wallet.toLowerCase()), sample: null };
}

/** The tab's name for a pool share, as its card's name gives it
 *  (lib/shared/position-name.ts): the pool's symbol and the wallet, off the
 *  read the page makes; null where the read did not answer. */
export async function balancerTabName(
  chainId: BalChainId,
  pool: string,
  wallet: string,
  search?: Search,
): Promise<{ market: string; subject: string } | null> {
  if (!isWallet(pool) || !isWallet(wallet)) return null;
  const { answer } = (await positionAnswer(chainId, pool, wallet, search).catch(() => null)) ?? {};
  if (answer?.kind !== "ok") return null;
  return { market: balPosition(answer.data).symbol, subject: wallet.toLowerCase() };
}

/** The metadata of one event's address on Ethereum, off the same read. */
export async function balancerEventMetadata(
  pool: string,
  wallet: string,
  eventId: string,
  search: Search,
): Promise<Metadata> {
  const decoded = decodeEventId(eventId);
  const read =
    isWallet(pool) && isWallet(wallet) ? await positionAnswer(1, pool, wallet, search).catch(() => null) : null;
  const r = read?.answer.kind === "ok" ? read.answer.data : null;
  const p = r && balPosition(r);
  const e = r && historyPlaced(r) ? balHistory(r).events.find((x) => x.id === decoded) : undefined;
  return eventMetadata({
    session: "balancer-v3",
    subject: wallet.toLowerCase(),
    market: p?.symbol,
    canonicalPath: `${BAL_CHAINS[1].home}/position/${pool}/${wallet}/event/${encodeURIComponent(decoded)}`,
    event: p && e ? { actionLabel: eventTitleWords(balEventTitle(e, p)), timestamp: e.time } : null,
    description: p && e ? balEventDescription(p, e.time) : undefined,
    image: "explorer",
  });
}

interface PageProps {
  chainId: BalChainId;
  pool: string;
  wallet: string;
  /** The page's query, for its samples. */
  search?: Search;
}

const named = (chainId: BalChainId, pool: string, wallet: string) => ({
  session: BAL_CHAINS[chainId].session,
  home: `${BAL_CHAINS[chainId].home}/${wallet}`,
  title: POSITION_PAGE.unnamed(pool),
  wallet,
});

export async function BalancerPositionPage(props: PageProps) {
  const { chainId, pool, wallet, search } = props;
  if (!isWallet(pool) || !isWallet(wallet)) notFound();
  return (
    <PositionRead read={positionAnswer(chainId, pool, wallet, search)} {...named(chainId, pool, wallet.toLowerCase())}>
      <Answered {...props} />
    </PositionRead>
  );
}

async function Answered({ chainId, pool, wallet: raw, search }: PageProps) {
  const wallet = raw.toLowerCase();
  // The holder's name and kind, read beside the page's reads. A sample reads
  // nothing, the name included.
  const sampled = chainId === 1 && (await balancerFixture(search, pool, wallet)) != null;
  const holder = sampled
    ? null
    : startHolderFacts(wallet, chainId, { explorer: BAL_CHAINS[chainId].session, sample: null });
  const { answer, sample } = await positionAnswer(chainId, pool, wallet, search);
  if (answer.kind === "not-found") notFound();
  const chain = BAL_CHAINS[chainId];
  const session = chain.session;
  const home = chain.home;
  if (answer.kind === "error" || answer.kind === "refused" || answer.kind === "ceiling")
    return (
      <PositionUnread
        {...named(chainId, pool, wallet)}
        ceiling={answer.kind === "ceiling"}
        why={answer.kind === "refused" ? REFUSED[answer.code] : POSITION_PAGE.unanswered}
        code={answer.kind === "refused" ? answer.code : ""}
      />
    );
  const r = answer.data;
  const p = balPosition(r);
  const title = POSITION_PAGE.title(p);
  // Focus (ui-jobs 557): the pool share is in focus when one of the pool's tokens is.
  const wrapped = (node: ReactNode) => {
    const gated = (
      <AimGate keys={r.tokens.map((t) => assetKey(chainId, t.address))} chain={chainId} what="This BPT holding">
        {node}
      </AimGate>
    );
    const known = holder ? (
      <HolderFactsGate read={holder} found>
        {gated}
      </HolderFactsGate>
    ) : (
      gated
    );
    return sample ? <PageFixtureProvider value={{ name: sample.name }}>{known}</PageFixtureProvider> : known;
  };
  if (chainId === 1 && historyPlaced(r))
    return wrapped(
      <BalancerPosition key={`${r.pool}:${r.wallet}`} r={r} {...(sample ? { sample: sample.values } : {})} />,
    );
  return wrapped(
    <div className="min-h-screen">
      <div className="py-8">
        <header className="mb-5" data-skel-section="page-header">
          <DetailTopRow
            session={session}
            fallbackHref={`${home}/${wallet}`}
            showStamp={false}
            priceReason={ORACLE_USD_REASON[session]}
            owner={{
              wallet,
              filterProtocol: null,
              href: `${home}/${wallet}`,
              position: { market: p.symbol, noun: POSITION_NOUN[session] },
            }}
            tools={false}
          />
          <HistoryTitleRow id={session}>
            <h2 className="text-lg font-semibold text-foreground" data-balancer-position={`${r.pool}:${r.wallet}`}>
              {title}
            </h2>
          </HistoryTitleRow>
          <p className="text-xs text-rb-500">{POSITION_PAGE.sub(p, chain.name)}</p>
        </header>
        <div className="flex flex-col gap-6">
          <BalancerPositionCard r={r} />
          <BalancerReadout r={r} title={title} />
        </div>
      </div>
      <ProvInspectorLayer />
    </div>,
  );
}
