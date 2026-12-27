// One transfer of a Lido wallet's history: the wallet's page with that transfer chosen
// (components/protocol/lido/lido-stake-page.tsx; lib/shared/event-landing.ts);
// `?fixture=sample` reads the fixture (lib/lido/history-fixture.ts).

import type { Metadata } from "next";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { LidoStakePage, loadLidoEvent } from "@/components/protocol/lido/lido-stake-page";
import { lidoEventPageDescription, lidoEventPageTitle, lidoEventHref } from "@/lib/lido/explorer";
import { eventRowId, transferKind, transferKinds } from "@/lib/lido/history";

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
  searchParams?: Promise<{ fixture?: string | string[] }>;
}

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { wallet, eventId } = await params;
  const fixture = one(((await searchParams) ?? {}).fixture);
  const load = await loadLidoEvent(wallet, eventId, fixture);
  const ok = load.kind === "ok" ? load : null;
  const row = ok?.row ?? null;
  // A row the list does not hold has no neighbours, so its kind is read alone.
  const kind = ok && row ? (ok.listed ? transferKinds(ok.rows)[ok.at] : transferKind(row)) : null;
  const w = wallet.toLowerCase();
  return eventMetadata({
    session: "lido",
    subject: /^0x[0-9a-f]{40}$/.test(w) ? short(w) : w,
    canonicalPath: lidoEventHref(w, row ? eventRowId(row) : decodeEventId(eventId)),
    event: row && kind ? { actionLabel: lidoEventPageTitle(row, kind), timestamp: row.time } : null,
    description: row ? lidoEventPageDescription(w, row.time) : undefined,
    image: "explorer",
  });
}

export default async function Page({ params, searchParams }: Props) {
  const { wallet, eventId } = await params;
  const fixture = one(((await searchParams) ?? {}).fixture);
  return <LidoStakePage wallet={wallet} eventId={eventId} fixture={fixture} />;
}
