// The Alchemix V2 position route. V2 ran on Ethereum only, so one explorer
// takes it; the deployment record is passed all the same, and the line key is
// checked against the chain before anything is read.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, eventMetadata, positionMetadata, shortSubject } from "@/lib/shared/page-metadata";
import { eventCardModel } from "@/lib/share/event-model";
import { eventImage } from "@/lib/share/event-image";
import { alchemixEventPageDescription } from "@/lib/alchemix/explorer";
import { alchemixEventSentence } from "@/lib/alchemix/event-sentence";
import { positionImage } from "@/lib/share/position-image";
import type { PositionCardModel } from "@/lib/share/position-card";
import { formatNumber } from "@/lib/utils/format";
import { AlchemixV2PositionView } from "@/components/protocol/alchemix/v2-position-view";
import { PositionReadProvider } from "@/components/shared/position-read";
import { alchemixV2FocusSource } from "@/lib/alchemix/focus-source";
import { chainRead } from "@/lib/shared/position-read";
import { timedRead } from "@/lib/shared/position-read-server";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { isV2LineOnChain, v2ListingPath, v2PositionPath, type AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { loadAlchemixV2Position, type AlchemixV2PositionRead } from "@/lib/alchemix/v2-page-data";
import { alchemixV2PageFixturePath, readAlchemixV2PageFixture } from "@/lib/alchemix/v2-position-page-fixture";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { ALCHEMIX_V2_ACCOUNT } from "@/lib/sources/api/alchemix-v2-backend";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export interface AlchemixV2PositionParams {
  lineKey: string;
  account: string;
}

type FixtureParam = string | string[] | undefined;
const one = (v: FixtureParam) => (Array.isArray(v) ? v[0] : v);

/** The page's read: the fixture's where `?fixture=` names one, which never
 *  falls through to a live read (a file for another account is `missing`). */
async function readV2(
  deployment: AlchemixDeployment,
  { lineKey, account }: AlchemixV2PositionParams,
  fixture: FixtureParam,
): Promise<AlchemixV2PositionRead & { fixture: string | null }> {
  const name = one(fixture);
  const file = alchemixV2PageFixturePath(name, process.env, process.cwd());
  if (!file || !name) return { ...(await loadAlchemixV2Position(deployment.chainId, lineKey, account)), fixture: null };
  const position = await readAlchemixV2PageFixture(file, lineKey, account);
  return { position, missing: position == null, fixture: name };
}

export async function alchemixV2PositionMetadata(
  deployment: AlchemixDeployment,
  params: AlchemixV2PositionParams,
  fixture?: FixtureParam,
): Promise<Metadata> {
  const { lineKey, account } = params;
  const { position } = await readV2(deployment, params, fixture);
  return positionMetadata({
    session: deployment.session,
    subject: account.toLowerCase(),
    // "Alchemix alUSD V2 Position 0x8eb2…7d4c": the naming ruling in the house
    // title's capitalisation. The line key stands in only when the read failed.
    market: alchemixMarketWord(position?.syntheticSymbol ?? lineKey, "v2"),
    canonicalPath: v2PositionPath(deployment, lineKey, account),
    image: "dynamic",
  });
}

export async function AlchemixV2PositionPage({
  deployment,
  params,
  fixture,
}: {
  deployment: AlchemixDeployment;
  params: AlchemixV2PositionParams;
  /** `?fixture=<name>`: on a preview or in local dev, the page's read from
   *  scripts/fixtures/alchemix-v2-position-page. */
  fixture?: FixtureParam;
}) {
  const { lineKey, account } = params;
  const sample = alchemixV2PageFixturePath(one(fixture), process.env, process.cwd()) != null;
  // The holder's name and kind, read beside the page's reads.
  const holder = sample
    ? null
    : startHolderFacts(account, deployment.chainId, { explorer: deployment.session, sample: null });
  const read = await readV2(deployment, params, fixture);
  if (read.missing) notFound();
  if (!read.position) {
    return (
      <RouteNotFound
        unread
        session={deployment.session}
        heading="This V2 position could not be read just now"
        backHref={v2ListingPath(deployment)}
        backLabel="Browse V2 positions"
      >
        The backend did not answer in time. Reloading the page reads the position again.
      </RouteNotFound>
    );
  }
  // The page states the Alchemist read its debt stands on (ui-jobs 512).
  const at = chainRead(read.position.frozenDebt?.asOfBlock, null);
  const stamp = sample ? at : await timedRead(at, deployment.chainId);
  const page = (
    <PositionReadProvider
      focus={{ source: alchemixV2FocusSource(read.position) }}
      key={`${lineKey}:${account.toLowerCase()}`}
      read={stamp}
    >
      <AlchemixV2PositionView
        key={`${lineKey}:${account.toLowerCase()}`}
        deployment={deployment}
        position={read.position}
      />
    </PositionReadProvider>
  );
  return (
    <PageFixtureProvider value={read.fixture ? { name: read.fixture } : null}>
      {holder ? (
        <HolderFactsGate read={holder} found>
          {page}
        </HolderFactsGate>
      ) : (
        page
      )}
    </PageFixtureProvider>
  );
}

export interface AlchemixV2EventParams extends AlchemixV2PositionParams {
  eventId: string;
}

/** The event page's metadata (rails-ops TO-DO-ui-jobs 236): the event named
 *  through the adapter, found in the page's cached read. */
export async function alchemixV2EventMetadata(
  deployment: AlchemixDeployment,
  { lineKey, account, eventId }: AlchemixV2EventParams,
  fixture?: FixtureParam,
): Promise<Metadata> {
  const decoded = decodeEventId(eventId);
  const { position } = await readV2(deployment, { lineKey, account }, fixture);
  const event = position?.events.find((e) => e.id === decoded) ?? null;
  const sym = position?.syntheticSymbol ?? lineKey;
  return eventMetadata({
    session: deployment.session,
    subject: account.toLowerCase(),
    market: alchemixMarketWord(sym, "v2"),
    canonicalPath: `${v2PositionPath(deployment, lineKey, account)}/event/${encodeURIComponent(decoded)}`,
    event:
      event && position
        ? { actionLabel: alchemixEventSentence(event, position.events), timestamp: event.timestamp }
        : null,
    description: event
      ? alchemixEventPageDescription(deployment, sym, account.toLowerCase(), event.timestamp, "v2")
      : undefined,
  });
}

/** The event's share card, from the page's cached read. */
export function alchemixV2EventImage(deployment: AlchemixDeployment, params: AlchemixV2EventParams) {
  return eventImage({
    session: deployment.session,
    load: async () => {
      const { lineKey, account, eventId } = params;
      if (!isV2LineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_V2_ACCOUNT.test(account)) return null;
      const decoded = decodeEventId(eventId);
      const { position } = await loadAlchemixV2Position(deployment.chainId, lineKey, account);
      const event = position?.events.find((e) => e.id === decoded);
      if (!position || !event) return null;
      return eventCardModel(event, {
        session: deployment.session,
        subject: shortSubject(account.toLowerCase()),
        market: alchemixMarketWord(position.syntheticSymbol, "v2"),
      });
    },
  });
}

/** The share card, from the same cached read the page awaits. */
export function alchemixV2PositionImage(deployment: AlchemixDeployment, params: AlchemixV2PositionParams) {
  return positionImage({
    session: deployment.session,
    load: async (): Promise<PositionCardModel | null> => {
      const { lineKey, account } = params;
      if (!isV2LineOnChain(deployment.chainId, lineKey) || !ALCHEMIX_V2_ACCOUNT.test(account)) return null;
      const { position: p } = await loadAlchemixV2Position(deployment.chainId, lineKey, account);
      if (!p) return null;
      const stats: PositionCardModel["stats"] = [];
      if (p.frozenDebt) {
        stats.push({
          label: p.frozenDebt.sign === "credit" ? "Credit at close" : "Debt at close",
          value: `${formatNumber(Math.abs(p.frozenDebt.formatted))} ${p.syntheticSymbol}`,
        });
      }
      stats.push({ label: "Closed", value: "2 Apr 2026" });
      return {
        session: deployment.session,
        subject: shortSubject(p.account),
        market: alchemixMarketWord(p.syntheticSymbol, "v2"),
        status: "Closed",
        stats,
        asOf: new Date(),
      };
    },
  });
}
