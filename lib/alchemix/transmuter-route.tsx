// The Transmuter position route, written once for both explorers.
// ----------------------------------------------------------------------------
// The twin of position-route.tsx. The line key is checked against the chain
// before anything is read, and the page, its metadata and its share card share
// one cached read per request.

import { PositionReadProvider } from "@/components/shared/position-read";
import { transmuterFocusSource } from "@/lib/alchemix/focus-source";
import { indexReadAt } from "@/lib/shared/position-read-server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, eventMetadata, positionMetadata } from "@/lib/shared/page-metadata";
import { eventCardModel } from "@/lib/share/event-model";
import { eventImage } from "@/lib/share/event-image";
import { alchemixEventPageDescription } from "@/lib/alchemix/explorer";
import { alchemixEventSentence } from "@/lib/alchemix/event-sentence";
import { transmuterEarlyClaim } from "@/lib/alchemix/transmuter-early-claim";
import { positionImage } from "@/lib/share/position-image";
import type { PositionCardModel } from "@/lib/share/position-card";
import { formatNumber } from "@/lib/utils/format";
import { TransmuterPositionView } from "@/components/protocol/alchemix/transmuter-position-view";
import { transmuterState } from "@/components/protocol/alchemix/transmuter-position-card";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { isLineOnChain, transmuterPositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { loadTransmuterClaimValue, loadTransmuterPosition } from "@/lib/alchemix/transmuter-page-data";
import {
  readTransmuterPageFixture,
  transmuterPageFixturePath,
  type TransmuterPageFixture,
} from "@/lib/alchemix/transmuter-position-page-fixture";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { ALCHEMIX_TOKEN_ID } from "@/lib/sources/api/alchemix-position-backend";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export interface TransmuterPositionParams {
  lineKey: string;
  nftId: string;
}

type FixtureParam = string | string[] | undefined;
const one = (v: FixtureParam) => (Array.isArray(v) ? v[0] : v);

type TransmuterReads = Awaited<ReturnType<typeof loadTransmuterPosition>> & {
  fixture: (TransmuterPageFixture & { name: string }) | null;
};

/** The page's read: the fixture's where `?fixture=` names one, which never
 *  falls through to a live read (a file for another position is `missing`). */
async function readTransmuter(
  deployment: AlchemixDeployment,
  { lineKey, nftId }: TransmuterPositionParams,
  fixture: FixtureParam,
): Promise<TransmuterReads> {
  const name = one(fixture);
  const file = transmuterPageFixturePath(name, process.env, process.cwd());
  if (!file || !name) return { ...(await loadTransmuterPosition(deployment.chainId, lineKey, nftId)), fixture: null };
  const f = await readTransmuterPageFixture(file, lineKey, nftId);
  return { position: f?.position ?? null, missing: f == null, fixture: f && { ...f, name } };
}

export async function transmuterPositionMetadata(
  deployment: AlchemixDeployment,
  params: TransmuterPositionParams,
  fixture?: FixtureParam,
): Promise<Metadata> {
  const { lineKey, nftId } = params;
  const { position } = await readTransmuter(deployment, params, fixture);
  return positionMetadata({
    session: deployment.session,
    subject: nftId,
    // "Alchemix alUSD Transmuter Position 12": the naming ruling, in the house
    // title's capitalisation. The line key stands in only when the read failed.
    market: alchemixMarketWord(position?.syntheticSymbol ?? lineKey, "transmuter"),
    canonicalPath: transmuterPositionPath(deployment, lineKey, nftId),
    image: "dynamic",
  });
}

export async function TransmuterPositionPage({
  deployment,
  params,
  fixture,
}: {
  deployment: AlchemixDeployment;
  params: TransmuterPositionParams;
  /** `?fixture=<name>`: on a preview or in local dev, the page's reads from
   *  scripts/fixtures/transmuter-position-page. */
  fixture?: FixtureParam;
}) {
  const { lineKey, nftId } = params;
  // The index head beside the read: the block the card states (ui-jobs 512).
  // The holder's name and kind, read once the page's read names the holder.
  const sample = transmuterPageFixturePath(one(fixture), process.env, process.cwd()) != null;
  const loading = readTransmuter(deployment, params, fixture);
  const facts = sample
    ? null
    : startHolderFacts(() => loading.then(({ position: p }) => p?.owner ?? p?.claim?.claimer), deployment.chainId, {
        explorer: deployment.session,
        sample: null,
      });
  const [read, indexRead] = await Promise.all([loading, sample ? null : indexReadAt(deployment.chainId)]);
  if (read.missing) notFound();
  if (!read.position) {
    // A read that did not land is not an absence, and the page says so.
    return (
      <RouteNotFound
        unread
        session={deployment.session}
        heading="This Transmuter position could not be read just now"
        backHref={`${deployment.basePath}/transmuter`}
        backLabel="Browse Transmuter positions"
      >
        The backend did not answer in time. Reloading the page reads the position again.
      </RouteNotFound>
    );
  }
  const claimValue = read.fixture
    ? read.fixture.claimValue
    : await loadTransmuterClaimValue(deployment.chainId, read.position);
  const page = (
    <PositionReadProvider
      focus={{ source: transmuterFocusSource(deployment, read.position) }}
      key={`${lineKey}:${nftId}`}
      read={indexRead}
    >
      <TransmuterPositionView
        key={`${lineKey}:${nftId}`}
        deployment={deployment}
        position={read.position}
        claimValue={claimValue}
        readAt={read.fixture?.readAt}
      />
    </PositionReadProvider>
  );
  return (
    <PageFixtureProvider value={read.fixture ? { name: read.fixture.name } : null}>
      {facts ? (
        <HolderFactsGate read={facts} found>
          {page}
        </HolderFactsGate>
      ) : (
        page
      )}
    </PageFixtureProvider>
  );
}

export interface TransmuterEventParams extends TransmuterPositionParams {
  eventId: string;
}

/** The event page's metadata (rails-ops TO-DO-ui-jobs 236): the event named
 *  through the adapter, found in the page's cached read. */
export async function transmuterEventMetadata(
  deployment: AlchemixDeployment,
  { lineKey, nftId, eventId }: TransmuterEventParams,
  fixture?: FixtureParam,
): Promise<Metadata> {
  const decoded = decodeEventId(eventId);
  const { position } = await readTransmuter(deployment, { lineKey, nftId }, fixture);
  const event = position?.events.find((e) => e.id === decoded) ?? null;
  const sym = position?.syntheticSymbol ?? lineKey;
  return eventMetadata({
    session: deployment.session,
    subject: nftId,
    market: alchemixMarketWord(sym, "transmuter"),
    canonicalPath: `${transmuterPositionPath(deployment, lineKey, nftId)}/event/${encodeURIComponent(decoded)}`,
    event:
      event && position
        ? {
            actionLabel: alchemixEventSentence(event, position.events, {
              mytSymbol: position.claim?.claimed?.symbol ?? position.mytSymbol,
              early: transmuterEarlyClaim(position),
            }),
            timestamp: event.timestamp,
          }
        : null,
    description: event
      ? alchemixEventPageDescription(deployment, sym, nftId, event.timestamp, "transmuter")
      : undefined,
  });
}

/** The event's share card, from the page's cached read. */
export function transmuterEventImage(deployment: AlchemixDeployment, params: TransmuterEventParams) {
  return eventImage({
    session: deployment.session,
    load: async () => {
      const { lineKey, nftId, eventId } = params;
      if (!isLineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_TOKEN_ID.test(nftId)) return null;
      const decoded = decodeEventId(eventId);
      const { position } = await loadTransmuterPosition(deployment.chainId, lineKey, nftId);
      const event = position?.events.find((e) => e.id === decoded);
      if (!position || !event) return null;
      return eventCardModel(event, {
        session: deployment.session,
        subject: nftId,
        market: alchemixMarketWord(position.syntheticSymbol, "transmuter"),
      });
    },
  });
}

/** The share card, from the same cached read the page awaits. */
export function transmuterPositionImage(deployment: AlchemixDeployment, params: TransmuterPositionParams) {
  return positionImage({
    session: deployment.session,
    load: async (): Promise<PositionCardModel | null> => {
      const { lineKey, nftId } = params;
      if (!isLineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_TOKEN_ID.test(nftId)) return null;
      const { position: p } = await loadTransmuterPosition(deployment.chainId, lineKey, nftId);
      if (!p) return null;
      const stats: PositionCardModel["stats"] = [
        { label: "Staked", value: `${formatNumber(Number(p.staked.raw) / 1e18)} ${p.staked.symbol}` },
        { label: "Matures at block", value: p.maturity.maturationBlock.toLocaleString("en-US") },
      ];
      if (p.claim?.claimed) {
        stats.push({
          label: "Claimed",
          value:
            `${formatNumber(Number(p.claim.claimed.raw) / 1e18)} ${p.claim.claimed.symbol ?? p.mytSymbol ?? ""}`.trim(),
        });
      }
      const state = transmuterState(p);
      return {
        session: deployment.session,
        subject: nftId,
        market: alchemixMarketWord(p.syntheticSymbol, "transmuter"),
        status: state === "maturing" ? "Maturing" : state === "matured" ? "Matured" : "Claimed",
        stats,
        asOf: new Date(),
      };
    },
  });
}
