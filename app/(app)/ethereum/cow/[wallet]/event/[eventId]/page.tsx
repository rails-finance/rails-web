import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { decodeEventId, eventMetadata } from "@/lib/shared/page-metadata";
import { isCowTradeId } from "@/lib/cow/landing";
import { loadCowTrade } from "@/lib/cow/event-page";
import { cowTradeDescription, cowTradeHeading } from "@/lib/cow/explorer";
import CowTradeEventView from "./event-view";

// One CoW trade's page (ui-jobs 988): the trade card in its page mode with the
// shared side column, the settlement read when the card opens, a link back to
// the wallet's timeline at the trade, and Copy for an LLM (the `.md` route
// beside it). The trade is read from the trades route just past it, and its
// place, "Trade n of m" with the arrows, from the rail route's ?trade=
// (lib/cow/event-page.ts).

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
}

// focus: one trade the URL names, drawn whatever its tokens; FocusChainGate gates the explorer when the focus hides it.
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

async function read(params: Props["params"]) {
  const { wallet: raw, eventId } = await params;
  const id = decodeEventId(eventId);
  if (!ADDRESS.test(raw) || !isCowTradeId(id)) return null;
  const wallet = raw.toLowerCase();
  const ip = readerIpFromRequest({ headers: await headers() });
  return { wallet, id, read: await loadCowTrade(wallet, id, ip, true) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await read(params);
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

export default async function CowTradeEventPage({ params }: Props) {
  const r = await read(params);
  if (!r || r.read.kind === "missing") notFound();
  return <CowTradeEventView key={`${r.wallet}:${r.id}`} wallet={r.wallet} tradeId={r.id} read={r.read} />;
}
