// One Uniswap-family position (rails-ops ui-jobs 556, door 1; 568, 573, 575),
// at `<route>/position/<id>` under each explorer (`/ethereum/uniswap-v3`,
// `/base/uniswap-v3`, `/arbitrum/pancakeswap-v3`…): the position card, then
// the readout under it. One read of rails-server's at-block route
// (lib/api/fetch-uniswap.ts) serves both. An Ethereum Uniswap position whose
// events all have their time and place draws the shared position page instead
// (position-page.tsx). A staked PancakeSwap position
// belongs to its staker, whose wallet the head links.
//
// SERVER-ONLY: the read uses the bearer token.

import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { HistoryTitleRow } from "@/components/shared/history-tag";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";
import { AimGate } from "@/components/shared/aim-gate";
import { lastHeldBy } from "@/components/protocol/uniswap/last-held-by";
import { poolTokenKeys } from "@/components/protocol/uniswap/pool-focus-keys";
import { UniswapPositionFocus } from "@/components/protocol/uniswap/uniswap-focus";
import { UniswapPositionCard } from "@/components/protocol/uniswap/uniswap-position-card";
import { UniswapReadout } from "@/components/protocol/uniswap/uniswap-readout";
import { UniswapV4History } from "@/components/protocol/uniswap/uniswap-v4-history";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { UniswapPosition } from "@/components/protocol/uniswap/position-page";
import { fetchUniswapPosition, type UniAnswer } from "@/lib/api/fetch-uniswap";
import { eventTitleWords } from "@/lib/shared/event-title";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { uniEventDescription, uniEventTitle } from "@/lib/uniswap/explorer";
import { eventsPlaced, uniHistory } from "@/lib/uniswap/position-events";
import { uniswapFixture } from "@/lib/uniswap/position-page-fixture";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { uniExplorer, type UniChainId, type UniProtocol } from "@/lib/uniswap/deployments";
import { poolPosition } from "@/lib/uniswap/position";
import { marketPair } from "@/lib/shared/position-name";
import { cardProv } from "@/lib/uniswap/provenance";
import type { Provenance } from "@/components/shared/provenance";
import { PositionRead, PositionUnread } from "@/components/shared/position-on-visit";
import type { UniPositionRead, UniToken, UniswapVersion } from "@/lib/uniswap/types";
import { POSITION_PAGE, isClosed, isPositionId, num } from "@/lib/uniswap/words";

/** One read per request: the metadata and the page share it. */
export const loadUniswapPosition = cache(
  (version: UniswapVersion, id: string, protocol: UniProtocol = "uniswap", chainId: UniChainId = 1) =>
    fetchUniswapPosition(version, id, protocol, chainId),
);

type Search = Promise<{ fixture?: string | string[] }> | undefined;

/** The page's answer: a sample's where `?fixture=` names one, else the read. */
async function positionAnswer(
  version: UniswapVersion,
  id: string,
  protocol: UniProtocol,
  chainId: UniChainId,
  search: Search,
): Promise<{ answer: UniAnswer<UniPositionRead>; fixture: string | null }> {
  const sample = protocol === "uniswap" && chainId === 1 ? await uniswapFixture(search, version, id) : null;
  return sample
    ? { answer: sample.data ? { kind: "ok", data: sample.data } : { kind: "not-found" }, fixture: sample.name }
    : { answer: await loadUniswapPosition(version, id, protocol, chainId), fixture: null };
}

/** The position's pair for its tab title, as its card's name gives it
 *  (lib/shared/position-name.ts), off the read the page makes; undefined where
 *  the read did not answer, and the tab names the id alone. */
export async function uniswapTabMarket(
  version: UniswapVersion,
  id: string,
  protocol: UniProtocol = "uniswap",
  chainId: UniChainId = 1,
  search?: Search,
): Promise<string | undefined> {
  if (!isPositionId(id)) return undefined;
  const { answer } = (await positionAnswer(version, id, protocol, chainId, search).catch(() => null)) ?? {};
  if (answer?.kind !== "ok") return undefined;
  const p = poolPosition(answer.data, protocol);
  return marketPair(p.base.symbol, p.quote.symbol);
}

/** The metadata of one event's address on Ethereum, off the same read. */
export async function uniswapEventMetadata(
  version: UniswapVersion,
  id: string,
  eventId: string,
  search: Search,
): Promise<Metadata> {
  const decoded = decodeEventId(eventId);
  const read = isPositionId(id) ? await positionAnswer(version, id, "uniswap", 1, search).catch(() => null) : null;
  const r = read?.answer.kind === "ok" ? read.answer.data : null;
  const p = r && poolPosition(r);
  const e = r && eventsPlaced(r) ? uniHistory(r).events.find((x) => x.id === decoded) : undefined;
  const session = version === "v3" ? "uniswap-v3" : "uniswap-v4";
  return eventMetadata({
    session,
    subject: id,
    market: p ? marketPair(p.base.symbol, p.quote.symbol) : undefined,
    canonicalPath: `${uniExplorer("uniswap", 1, version).route}/position/${id}/event/${encodeURIComponent(decoded)}`,
    event: p && e ? { actionLabel: eventTitleWords(uniEventTitle(e, p)), timestamp: e.time } : null,
    description: p && e ? uniEventDescription(p, e.time) : undefined,
    image: "explorer",
  });
}

/** The top row's price strip for a pool position: its worth first, then the pool's price, quote per
 *  base, flipped where that reads below 0.001. Aerodrome's page draws it too. */
export function poolAssets({
  base,
  quote,
  valueNow,
  price,
  closed,
  worthInfo,
  priceInfo,
}: {
  base: UniToken;
  quote: UniToken;
  valueNow: number;
  price: number;
  /** A closed position has no worth to show: the chip leads with the pool's price. */
  closed: boolean;
  worthInfo: Provenance;
  priceInfo: Provenance;
}) {
  return [
    ...(closed
      ? []
      : [
          {
            symbol: quote.symbol,
            address: quote.address,
            price: valueNow,
            unit: quote.symbol,
            figure: `${num(valueNow)} ${quote.symbol}`,
            triggerLabel: "Worth",
            label: `The position's worth in ${quote.symbol}, at the pool's price`,
            info: worthInfo,
          },
        ]),
    price >= 0.001
      ? {
          symbol: base.symbol,
          address: base.address,
          price,
          unit: quote.symbol,
          figure: `${num(price)} ${quote.symbol}`,
          label: `One ${base.symbol} in ${quote.symbol}, at the pool's price`,
          info: priceInfo,
        }
      : {
          symbol: quote.symbol,
          address: quote.address,
          price: 1 / price,
          unit: base.symbol,
          figure: `${num(1 / price)} ${base.symbol}`,
          label: `One ${quote.symbol} in ${base.symbol}, at the pool's price`,
          info: priceInfo,
        },
  ];
}

interface PageProps {
  version: UniswapVersion;
  id: string;
  protocol?: UniProtocol;
  chainId?: UniChainId;
  /** The page's query, for its samples. */
  search?: Search;
}

export async function UniswapPositionPage(props: PageProps) {
  const { version, id, protocol = "uniswap", chainId = 1, search } = props;
  if (!isPositionId(id)) notFound();
  const x = uniExplorer(protocol, chainId, version);
  return (
    <PositionRead
      read={positionAnswer(version, id, protocol, chainId, search)}
      session={x.id as SessionProtocol}
      home={x.route}
      title={POSITION_PAGE.unnamed(id)}
    >
      <Answered {...props} />
    </PositionRead>
  );
}

async function Answered({ version, id, protocol = "uniswap", chainId = 1, search }: PageProps) {
  const { answer, fixture } = await positionAnswer(version, id, protocol, chainId, search);
  if (answer.kind === "not-found") notFound();
  const x = uniExplorer(protocol, chainId, version);
  const session = x.id as SessionProtocol;
  const home = x.route;
  if (answer.kind === "error" || answer.kind === "ceiling")
    return (
      <PositionUnread
        session={session}
        home={home}
        title={POSITION_PAGE.unnamed(id)}
        ceiling={answer.kind === "ceiling"}
        why={
          answer.kind === "error" && answer.code === "burned_unread"
            ? POSITION_PAGE.burnedUnread
            : POSITION_PAGE.unanswered
        }
      />
    );
  const r = answer.data;
  const p = poolPosition(r, protocol);
  const title = POSITION_PAGE.title(p);
  // The shared position page, once every event has its time and its place.
  const events = protocol === "uniswap" && chainId === 1 && eventsPlaced(r);
  const sampled = (node: ReactNode) =>
    fixture ? <PageFixtureProvider value={{ name: fixture }}>{node}</PageFixtureProvider> : node;
  const focused = (node: ReactNode) => (
    <AimGate keys={poolTokenKeys(1, [r.token0, r.token1])} chain={1} what="This position">
      {node}
    </AimGate>
  );
  // A sample reads nothing, the holder's name included.
  const facts = fixture ? null : startHolderFacts(() => p.holder, chainId, { explorer: session, sample: null });
  const holderHref = `${home}/${p.holder.toLowerCase()}`;
  const known = (node: ReactNode) =>
    facts ? (
      <HolderFactsGate read={facts} found>
        {node}
      </HolderFactsGate>
    ) : (
      node
    );
  if (events) return sampled(focused(known(<UniswapPosition key={`${version}:${id}`} r={r} />)));
  const page = known(
    <div className="min-h-screen">
      <div className="py-8">
        <header className="mb-5" data-skel-section="page-header">
          <DetailTopRow
            session={session}
            fallbackHref={holderHref}
            showStamp={false}
            assets={poolAssets({
              base: p.base,
              quote: p.quote,
              valueNow: p.valueNow,
              price: p.price,
              closed: isClosed(p),
              worthInfo: cardProv("worth", { p, r }),
              priceInfo: cardProv("price", { p, r }),
            })}
            priceReason={ORACLE_USD_REASON[session]}
            owner={{
              prefix: lastHeldBy({ p, r }),
              wallet: p.holder,
              filterProtocol: null,
              href: holderHref,
              ...(chainId === 1 ? {} : { chain: chainId }),
            }}
            tools={false}
          />
          <HistoryTitleRow id={session}>
            <h2 className="text-lg font-semibold text-foreground" data-uniswap-position={`${version}:${id}`}>
              {title}
            </h2>
          </HistoryTitleRow>
          <p className="text-xs text-rb-500">{POSITION_PAGE.sub(p)}</p>
        </header>
        <div className="flex flex-col gap-6">
          <UniswapPositionCard r={r} protocol={protocol} />
          <UniswapReadout r={r} title={title} protocol={protocol} />
          <UniswapV4History r={r} title={title} protocol={protocol} />
        </div>
      </div>
      <ProvInspectorLayer />
    </div>,
  );
  // Focus (ui-jobs 557): the position is in focus when either side of its pair is.
  return chainId === 1 ? (
    sampled(focused(page))
  ) : (
    <UniswapPositionFocus tokens={[r.token0.address, r.token1.address]} protocol={protocol} chain={chainId}>
      {page}
    </UniswapPositionFocus>
  );
}
