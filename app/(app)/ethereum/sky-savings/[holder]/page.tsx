import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { timedRead } from "@/lib/shared/position-read-server";
// ONE SKY SAVINGS POSITION — /ethereum/sky-savings/<holder>.
// ----------------------------------------------------------------------------
// A position is a holder address of sUSDS. Four reads of rails-server's
// /api/sky-savings, in parallel, all at the sealed block the api names: the
// position row, the newest events (up to TIMELINE_ROWS), the day rows the
// Lifetime flows scrubber draws, and the rate history with the daily share
// price and the PSM price.
//
// THE GATE. Every answer carries the latest verifier run. Unless `gate.ok` is
// true the page states that and draws no figure (rails-ops
// reference/sky-savings-pipeline.md, "The gate").
//
// An ENS name in the segment resolves here and redirects to the address, so a
// position has one URL.
//
// `?fixture=<name>`: on a preview or in local dev, the page's answers from
// scripts/fixtures/sky-savings-position-page (lib/sky-savings/position-page-fixture.ts).

import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { chainRead } from "@/lib/shared/position-read";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { lookUpEnsAddress } from "@/lib/ens/resolve-ens";
import { loadSkyPosition } from "@/lib/sky-savings/position-page-data";
import { readSkyFixture, skyFixturePath } from "@/lib/sky-savings/position-page-fixture";
import { SKY_BASE_PATH, skyPositionHref } from "@/lib/sky-savings/constants";
import { RouteNotFound } from "@/components/shared/route-not-found";
import { skyDaysFromEvents } from "@/lib/sky-savings/flows";
import { gateRefusal } from "@/lib/sky-savings/types";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import SkySavingsPositionView from "./position-view";
import { SkyGateRefusal } from "@/components/protocol/sky-savings/sky-savings-gate-refusal";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export const dynamic = "force-dynamic";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

interface Props {
  params: Promise<{ holder: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { holder } = await params;
  const h = decodeURIComponent(holder).toLowerCase();
  return positionMetadata({
    session: "sky-savings",
    subject: ADDRESS.test(h) ? shortAddress(h) : h,
    canonicalPath: skyPositionHref(h),
  });
}

export default async function SkySavingsPositionPage({ params, searchParams }: Props) {
  const { holder: raw } = await params;
  const query = await searchParams;
  const typed = decodeURIComponent(raw).trim();
  if (!ADDRESS.test(typed)) {
    if (typed.toLowerCase().endsWith(".eth")) {
      const { address, failed } = await lookUpEnsAddress(typed);
      if (address) redirect(skyPositionHref(address));
      // A lookup that did not answer cannot say the name holds no sUSDS.
      if (failed)
        return (
          <RouteNotFound
            unread
            session="sky-savings"
            heading="This name could not be looked up just now"
            backHref={SKY_BASE_PATH}
            backLabel="Browse Sky Savings positions"
          >
            ENS did not answer for {typed}. Reloading the page asks again.
          </RouteNotFound>
        );
    }
    notFound();
  }
  const holder = typed.toLowerCase();
  // One URL per position: the lowercase address.
  if (typed !== holder) redirect(skyPositionHref(holder));
  const fixtureName = first(query?.fixture);
  const fixtureFile = skyFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readSkyFixture(fixtureFile, holder) : null;
  // A fixture made for another holder is a 404: a fixture page never falls
  // through to live reads.
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(holder, MAINNET_CHAIN_ID, { explorer: "sky-savings", sample: fixture });
  const data = fixture ?? (await loadSkyPosition(holder));
  if (!data) notFound();

  const refusal = gateRefusal(data.position);
  if (refusal) return <SkyGateRefusal reason={refusal} gate={data.position.gate} holder={holder} />;

  // The sealed block the figures were read at (ui-jobs 512).
  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: data.position.data }}
          key={holder}
          read={
            fixture
              ? chainRead(data.asOf.block, data.asOf.timestamp)
              : await timedRead(chainRead(data.asOf.block, data.asOf.timestamp), MAINNET_CHAIN_ID)
          }
        >
          <SkySavingsPositionView
            key={holder}
            position={data.position.data}
            asOf={data.asOf}
            gate={data.position.gate!}
            events={data.timeline.events}
            totalEvents={data.timeline.total}
            rateNotes={data.timeline.marketNotes}
            days={data.days ?? skyDaysFromEvents(data.timeline.events, data.timeline.total)}
            rates={data.rates}
            todayDay={Math.floor(Date.now() / 86_400_000)}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
