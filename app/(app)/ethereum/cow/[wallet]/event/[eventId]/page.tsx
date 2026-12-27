import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { isCowTradeId } from "@/lib/cow/landing";
import { loadCowTrade } from "@/lib/cow/event-page";
import { cowPageFixture, cowTradeFixture } from "@/lib/cow/page-fixture";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { cowTradeDescription, cowTradeHeading } from "@/lib/cow/explorer";
import CowTradeEventView from "./event-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

// One CoW trade's page (ui-jobs 988): the trade card in its page mode with the
// shared side column, the settlement read when the card opens, a link back to
// the wallet's timeline at the trade, and Copy for an LLM (the `.md` route
// beside it). The trade is read from the trades route just past it, and its
// place, "Trade n of m" with the arrows, from the rail route's ?trade=
// (lib/cow/event-page.ts). `?fixture=sample` reads a saved settlement
// (lib/cow/page-fixture.ts).

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

// focus: one trade the URL names, drawn whatever its tokens; FocusChainGate gates the explorer when the focus hides it.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

/** What the URL asks for: the trade, and the saved sample when it names one. */
async function askedFor({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  const id = decodeEventId(eventId);
  if (!ADDRESS.test(raw) || !isCowTradeId(id)) return null;
  const wallet = raw.toLowerCase();
  const { fixture } = (await searchParams) ?? {};
  const name = Array.isArray(fixture) ? fixture[0] : fixture;
  return { wallet, id, fixture: name && cowPageFixture(name) ? name : null };
}

async function read({ wallet, id, fixture }: NonNullable<Awaited<ReturnType<typeof askedFor>>>) {
  if (fixture) return { wallet, id, fixture, ...(await cowTradeFixture(wallet, id)) };
  const ip = readerIpFromRequest({ headers: await headers() });
  return { wallet, id, fixture: null, settlement: null, read: await loadCowTrade(wallet, id, ip, true) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const asked = await askedFor(props);
  const r = asked && (await read(asked));
  const found = r?.read.kind === "found" ? r.read : null;
  return eventMetadata({
    session: "cow",
    subject: r?.wallet ?? "",
    canonicalPath: r ? `/ethereum/cow/${r.wallet}/event/${r.id}` : "/ethereum/cow",
    event: found
      ? { actionLabel: cowTradeHeading(found.trade, found.sell, found.buy), timestamp: found.trade.timestamp }
      : null,
    description: found && r ? cowTradeDescription(r.wallet, found.trade, found.sell, found.buy) : undefined,
  });
}

export default async function CowTradeEventPage(props: Props) {
  const asked = await askedFor(props);
  if (!asked) notFound();
  // The holder's name and kind, read beside the page's reads; a sample asks for neither.
  const facts = startHolderFacts(asked.wallet, 1, { explorer: "cow", sample: asked.fixture });
  const r = await read(asked);
  if (r.read.kind === "missing") notFound();
  return (
    <PageFixtureProvider value={r.fixture ? { name: r.fixture } : null}>
      <HolderFactsGate read={facts} found={r.read.kind === "found"}>
        <CowTradeEventView
          key={`${r.wallet}:${r.id}`}
          wallet={r.wallet}
          tradeId={r.id}
          read={r.read}
          settlement={r.settlement}
        />
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
