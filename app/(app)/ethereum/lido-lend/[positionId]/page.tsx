// ONE LIDO LEND POSITION — /ethereum/lido-lend/<market id>-<account>.
// Two reads of rails-server's /api/lido-lend, in parallel: the position's row
// and its timeline (lib/lido-lend/page-data.ts). The head read of the chain
// runs in the browser after the page draws (position-view.tsx).
//
// `?fixture=<name>`: on a preview or in local dev, every read from
// scripts/fixtures/lido-lend-position-page. A fixture made for another
// position is a 404: a fixture page never falls through to live reads.

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { shortAddress } from "@/lib/shared/vault-amount-text";
import {
  LIDO_LEND_POSITION_ID,
  lidoLendMarket,
  lidoLendPositionHref,
  splitLidoLendPositionId,
} from "@/lib/lido-lend/deployment";
import { loadLidoLendPosition, type LidoLendPositionPage as LidoLendPositionPageData } from "@/lib/lido-lend/page-data";
import {
  lidoLendPageFixturePath,
  readLidoLendPageFixture,
  type LidoLendPageFixture,
} from "@/lib/lido-lend/position-page-fixture";
import { lidoLendPageParts } from "@/lib/lido-lend/rows";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionReadProvider } from "@/components/shared/position-read";
import { LidoLendHistoryLoadingNote } from "@/components/protocol/lido-lend/lido-lend-fixture-note";
import LidoLendPositionView from "./position-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ positionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

/** A page fixture's answers as the page's data. */
function fixtureData(id: string, fixture: LidoLendPageFixture): LidoLendPositionPageData | null {
  const { market: marketId, account } = splitLidoLendPositionId(id);
  const market = lidoLendMarket(marketId);
  if (!market) return null;
  return { market, account, ...lidoLendPageParts(account, fixture.positions, fixture.timeline), fixtures: false };
}

export default async function LidoLendPositionPage({ params, searchParams }: Props) {
  const typed = decodeURIComponent((await params).positionId).trim();
  if (!LIDO_LEND_POSITION_ID.test(typed)) notFound();
  const id = typed.toLowerCase();
  if (typed !== id) {
    const { market, account } = splitLidoLendPositionId(id);
    redirect(lidoLendPositionHref(market, account));
  }
  const { fixture: asked } = await searchParams;
  const fixtureName = Array.isArray(asked) ? asked[0] : asked;
  const fixtureFile = lidoLendPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readLidoLendPageFixture(fixtureFile, id) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(splitLidoLendPositionId(id).account, 1, { explorer: "lido-lend", sample: fixture });
  const data = fixture ? fixtureData(id, fixture) : await loadLidoLendPosition(id);
  if (data?.loading)
    return (
      <div className="py-8">
        <LidoLendHistoryLoadingNote />
      </div>
    );
  if (!data || (!data.position && !data.timeline)) notFound();
  // A fixture page states its newest event's block; a live one makes no chain
  // read on the server, and the head read in the browser reports its block.
  const fixtureRead = fixture && data.timeline ? fixtureReadOf(data.timeline) : null;
  // Under a fixture the client reads nothing keyed on the page's address
  // (components/shared/page-fixture.tsx). `data.fixtures` is the layout's
  // switch (LIDO_LEND_FIXTURES), which a null here would end.
  const shown = fixture && fixtureName ? { name: fixtureName } : data.fixtures ? { name: "lido-lend" } : null;
  return (
    <PageFixtureProvider value={shown}>
      {/* Focus gates the position by its market's tokens. */}
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: { loan: data.market.loan, collateral: data.market.collateral } }}
          read={fixtureRead ? { kind: "index", ...fixtureRead } : null}
        >
          <LidoLendPositionView
            key={id}
            data={data}
            fixtureLive={fixture ? fixture.head : undefined}
            fixturePrices={fixture?.prices}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
