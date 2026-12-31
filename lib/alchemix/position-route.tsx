// The Alchemist position route, written once for both explorers.
// ----------------------------------------------------------------------------
// Alchemix runs as two roster entries — one per chain — because a position's
// identity is the (chain, line) pair and a token id on one chain says nothing
// about the same number on the other (rails-ops decisions/0016). What the two
// routes do NOT need is two copies of this: the deployment record carries the
// chain, the route and the session key, and every chain-dependent thing below
// is read from it. Each chain's `page.tsx` is then the deployment it names.
//
// The line key is checked AGAINST THE CHAIN before anything is read. A key that
// is real on the other chain is a 404 here, not a position served by the wrong
// explorer: the two would be different positions wearing the same id.

import { PositionReadProvider } from "@/components/shared/position-read";
import { alchemistFocusSource } from "@/lib/alchemix/focus-source";
import { indexReadAt } from "@/lib/shared/position-read-server";
import { chainRead } from "@/lib/shared/position-read";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, eventMetadata, positionMetadata } from "@/lib/shared/page-metadata";
import { positionImage } from "@/lib/share/position-image";
import { eventCardModel } from "@/lib/share/event-model";
import { eventImage } from "@/lib/share/event-image";
import { alchemixEventPageDescription } from "@/lib/alchemix/explorer";
import { alchemixEventSentence } from "@/lib/alchemix/event-sentence";
import { AlchemixPositionView } from "@/components/protocol/alchemix/position-view";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { alchemixPageFixturePath, readAlchemixPageFixture } from "@/lib/alchemix/position-page-fixture";
import { AlchemistPositionView } from "@/components/protocol/alchemix/alchemist-position-view";
import { isLineOnChain, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { loadAlchemistPositionTail, loadAlchemistLiveState } from "@/lib/alchemix/position-page-data";
import { alchemixShareCardModel } from "@/lib/alchemix/share-card";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { loadAlchemixV2Position } from "@/lib/alchemix/v2-page-data";
import type { AlchemixV2History } from "@/hooks/useAlchemistPosition";
import { ALCHEMIX_TOKEN_ID } from "@/lib/sources/api/alchemix-position-backend";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export interface AlchemixPositionParams {
  lineKey: string;
  tokenId: string;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function alchemixPositionMetadata(
  deployment: AlchemixDeployment,
  { lineKey, tokenId }: AlchemixPositionParams,
  fixture?: string | string[],
): Promise<Metadata> {
  // The page's own cached read, so the title costs no second request. A
  // fixture page reads nothing live, for its title either.
  const file = alchemixPageFixturePath(one(fixture), process.env, process.cwd());
  const tail = file
    ? await readAlchemixPageFixture(file, lineKey, tokenId)
    : await loadAlchemistPositionTail(deployment.chainId, lineKey, tokenId);
  return positionMetadata({
    session: deployment.session,
    subject: tokenId,
    // "Alchemix alUSD Position 1221": the naming ruling (lib/alchemix/naming.ts)
    // in the house title's capitalisation. The line key stands in only when
    // the read failed.
    market: alchemixMarketWord(tail?.position?.syntheticSymbol ?? lineKey),
    canonicalPath: `${deployment.basePath}/${lineKey}/${tokenId}`,
    // This route carries its own opengraph-image; the static per-explorer PNG
    // stays its fallback.
    image: "dynamic",
  });
}

export async function AlchemixPositionPage({
  deployment,
  params,
  fixture: fixtureParam,
}: {
  deployment: AlchemixDeployment;
  params: AlchemixPositionParams;
  /** `?fixture=<name>`: on a preview or in local dev, the page's reads from
   *  scripts/fixtures/alchemix-position-page. A fixture made for another
   *  position is a 404: a fixture page never falls through to live reads. */
  fixture?: string | string[];
}) {
  const { lineKey, tokenId } = params;
  const fixtureName = one(fixtureParam);
  const fixtureFile = alchemixPageFixturePath(fixtureName, process.env, process.cwd());
  if (fixtureFile && fixtureName) {
    const f = await readAlchemixPageFixture(fixtureFile, lineKey, tokenId);
    if (!f) notFound();
    const at = fixtureReadOf(f);
    return (
      <PageFixtureProvider value={{ name: fixtureName }}>
        <PositionReadProvider
          focus={{ source: alchemistFocusSource(deployment, f.position, f.live) }}
          key={`${lineKey}:${tokenId}`}
          read={(f.live ? chainRead(f.live.asOfBlock, f.live.readAt) : null) ?? (at && { kind: "index", ...at })}
        >
          <AlchemixPositionView
            key={`${lineKey}:${tokenId}`}
            deployment={deployment}
            lineKey={lineKey}
            tokenId={tokenId}
            position={f.position}
            events={f.events}
            totalEvents={null}
            lineScopedNote={null}
            lineEventWindow={f.lineEventWindow}
            initialLiveState={f.live}
            v2History={f.v2History}
            fixtureBound={f.bound}
          />
        </PositionReadProvider>
      </PageFixtureProvider>
    );
  }
  const tail = await loadAlchemistPositionTail(deployment.chainId, lineKey, tokenId);
  // Only an ANSWERED backend with no such position is a 404.
  if (tail.missing) notFound();
  if (!tail.position || !tail.events)
    return (
      <RouteNotFound
        unread
        session={deployment.session}
        heading="This position could not be read just now"
        backHref={deployment.basePath}
        backLabel="Browse Alchemix positions"
      >
        The backend did not answer in time. Reloading the page reads the position again.
      </RouteNotFound>
    );

  // The current figures, read at render. Best-effort and separate from the
  // tail: earmarked accrues every block, so this is where a CURRENT figure can
  // come from, and its absence leaves a slot that says so rather than a stored
  // figure standing in for one.
  // The holder's name and kind, read beside the page's reads.
  const held = tail.position;
  const facts = startHolderFacts(() => held.owner, deployment.chainId, {
    explorer: deployment.session,
    sample: null,
  });
  const [live, indexRead] = await Promise.all([
    loadAlchemistLiveState(deployment.chainId, lineKey, tokenId),
    indexReadAt(deployment.chainId),
  ]);
  // The card states the live read where the figures stand on it, else the index head (ui-jobs 512).
  const read = (live ? chainRead(live.asOfBlock, live.readAt) : null) ?? indexRead;

  // The V2 account this position's holder closed on 2026-04-02, where the
  // successor table links one. Its rows join the timeline, marked V2, so a
  // wallet that migrated reads as one story; the version filter shows or hides
  // them and nothing on the page sums across the two. They join only a WHOLE
  // V3 history: V2's rows are all older than V3's, so on a windowed page they
  // would sit past a cut the page has not drawn.
  const v2History = await loadV2History(deployment, tail.position.v2Predecessors ?? [], !tail.hasMore);

  // Base keeps its page as it is while it is paused.
  const View = deployment.chainId === MAINNET_CHAIN_ID ? AlchemixPositionView : AlchemistPositionView;

  return (
    <HolderFactsGate read={facts} found>
      <PositionReadProvider
        focus={{ source: alchemistFocusSource(deployment, tail.position, live) }}
        key={`${lineKey}:${tokenId}`}
        read={read}
      >
        <View
          // Keyed on the position so a client-side move to another one remounts
          // with the new server tail as its initial state.
          key={`${lineKey}:${tokenId}`}
          deployment={deployment}
          lineKey={lineKey}
          tokenId={tokenId}
          position={tail.position}
          events={tail.events}
          totalEvents={tail.hasMore ? tail.totalEvents : null}
          lineScopedNote={tail.lineScopedNote}
          lineEventWindow={tail.lineEventWindow}
          initialLiveState={live}
          v2History={v2History}
        />
      </PositionReadProvider>
    </HolderFactsGate>
  );
}

async function loadV2History(
  deployment: AlchemixDeployment,
  links: { lineKey: string; account: string }[],
  whole: boolean,
): Promise<AlchemixV2History | null> {
  if (links.length === 0) return null;
  const reads = await Promise.all(links.map((l) => loadAlchemixV2Position(deployment.chainId, l.lineKey, l.account)));
  const positions = reads.flatMap((r) => (r.position ? [r.position] : []));
  // All or nothing: a V2 history with one account's rows missing would read as
  // that account having none.
  const joined = whole && positions.length === links.length && positions.every((p) => !p.eventsTruncated);
  return {
    links: links.map((l) => ({
      ...l,
      syntheticSymbol:
        positions.find((p) => p.lineKey === l.lineKey && p.account === l.account)?.syntheticSymbol ?? null,
    })),
    events: joined ? positions.flatMap((p) => p.events) : [],
    joined,
  };
}

export interface AlchemixEventParams extends AlchemixPositionParams {
  eventId: string;
}

/** The event page's metadata (rails-ops TO-DO-ui-jobs 236): the event named
 *  through the adapter, found in the page's cached tail. An event past the
 *  served window takes the generic words. */
export async function alchemixEventMetadata(
  deployment: AlchemixDeployment,
  { lineKey, tokenId, eventId }: AlchemixEventParams,
  fixture?: string | string[],
): Promise<Metadata> {
  const decoded = decodeEventId(eventId);
  // A fixture page reads nothing live, for its title either.
  const file = alchemixPageFixturePath(one(fixture), process.env, process.cwd());
  const tail = file
    ? await readAlchemixPageFixture(file, lineKey, tokenId)
    : await loadAlchemistPositionTail(deployment.chainId, lineKey, tokenId);
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  const sym = tail?.position?.syntheticSymbol ?? lineKey;
  return eventMetadata({
    session: deployment.session,
    subject: tokenId,
    market: alchemixMarketWord(sym),
    canonicalPath: `${deployment.basePath}/${lineKey}/${tokenId}/event/${encodeURIComponent(decoded)}`,
    event:
      event && tail?.events
        ? {
            actionLabel: alchemixEventSentence(event, tail.events, {
              mytSymbol: tail.position?.figures.collateral?.mytSymbol,
              underlyingDecimals: tail.position?.figures.collateral?.underlying?.decimals,
            }),
            timestamp: event.timestamp,
          }
        : null,
    description: event ? alchemixEventPageDescription(deployment, sym, tokenId, event.timestamp) : undefined,
  });
}

/** The event's share card, from the page's cached tail; an event past the
 *  served window falls back to the static roster card. */
export function alchemixEventImage(deployment: AlchemixDeployment, params: AlchemixEventParams) {
  return eventImage({
    session: deployment.session,
    load: async () => {
      const { lineKey, tokenId, eventId } = params;
      if (!isLineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_TOKEN_ID.test(tokenId)) return null;
      const decoded = decodeEventId(eventId);
      const tail = await loadAlchemistPositionTail(deployment.chainId, lineKey, tokenId);
      const event = tail.events?.find((e) => e.id === decoded);
      if (!event) return null;
      return eventCardModel(event, {
        session: deployment.session,
        subject: tokenId,
        market: alchemixMarketWord(tail.position?.syntheticSymbol ?? lineKey),
      });
    },
  });
}

/** The position's share card — a second consumer of the same server read the
 *  page awaits, never a read of its own. */
export function alchemixPositionImage(deployment: AlchemixDeployment, params: AlchemixPositionParams) {
  return positionImage({
    session: deployment.session,
    load: async () => {
      const { lineKey, tokenId } = params;
      // The page's own gate, applied BEFORE anything is read: a malformed
      // parameter must cost zero outbound requests.
      if (!isLineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_TOKEN_ID.test(tokenId)) return null;
      const tail = await loadAlchemistPositionTail(deployment.chainId, lineKey, tokenId);
      return alchemixShareCardModel(tail, deployment, tokenId);
    },
  });
}
