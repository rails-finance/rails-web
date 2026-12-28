"use client";

// An Alchemix V2 account's overview on the shared first view
// (components/shared/first-view/), built from the card's parts
// (v2-position-card.tsx). V2 stopped on 2 April 2026, so the snapshot of that
// day leads. A V3 position is a link: no V3 figure stands here.

import type { ReactNode } from "react";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { NOT_READ, firstViewFromCard } from "@/components/shared/first-view/slots";
import { closedOn, v2PositionSlots } from "@/components/protocol/alchemix/v2-position-card";
import { formatDate } from "@/lib/date";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import { v2Held, v2VaultsUnread } from "@/lib/alchemix/v2-economics";
import { V2_WORDS } from "@/lib/alchemix/transmuter-words";
import { ALCHEMIX_V2_FIRST_VIEW as W } from "@/lib/alchemix/v2-first-view-words";
import type { AlchemixV2Event } from "@/lib/alchemix/v2-lines";
import type { ChainTruthTowerData } from "@/lib/shared/chain-truth-economics";
import type { ChainId } from "@/lib/shared/chains";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatCompact } from "@/lib/shared/format-compact";
import { listWords } from "@/lib/shared/flows-sum";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { AlchemixV2PositionSummary } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

/** An amount the headlines state with its receipt, said in the summary. */
const plain = (words: string): ReactNode => <span data-prov-exempt="">{words}</span>;

export function AlchemixV2FirstView({
  p,
  events,
  economics,
  hrefFor,
  note,
  menu,
}: {
  p: AlchemixV2PositionSummary;
  events: AlchemixV2Event[];
  /** Null where the page holds part of the events. */
  economics: ChainTruthTowerData | null;
  /** A V3 position's page. */
  hrefFor: (lineKey: string, tokenId: string) => string;
  note: ReactNode;
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const sym = p.syntheticSymbol;
  const market = alchemixMarketWord(sym, "v2");
  const slots = firstViewFromCard(v2PositionSlots({ p, events, economics, hrefFor }), {
    hook: "alchemix-v2-first-view",
    noun: POSITION_NOUN.alchemix,
    heading: {
      protocol: { icon: "alchemix", text: "Alchemix", label: "Alchemix", tip: W.protocolTip },
      market: { text: market, label: `${market} market`, tip: W.marketTip(sym) },
      // A V2 position is its wallet's account, which the heading above names.
      id: null,
      menu,
    },
    glance: null,
    outcome: {
      label: W.outcome,
      word: V2_WORDS.status,
      tip: W.outcomeTip,
      date: closedOn(p.closedAt),
      tone: "muted",
    },
    headlines: ["collateral", "debt"],
    figures: ["minted", "burned", "repaid", "self", "v3"],
    note,
    foot: {
      readBlock: p.frozenAtBlock,
      prices: { assets: [], reason: W.noPrices, subject: POSITION_NOUN.alchemix },
    },
    map: null,
  });
  const held = v2Held(p, { chainId: p.chainId as ChainId, lineKey: p.lineKey, account: p.account });
  const d = p.frozenDebt;
  const owes = d != null && d.sign === "debt" && d.raw !== "0";
  const short = v2VaultsUnread(p);
  const unread = held.length === 0 && (short.length > 0 || p.readStale || p.collateral.some((c) => c.readStale));
  const minted = economics?.debt.lifetimeInflow ?? 0;
  const said = !d
    ? unread
      ? W.bothUnread
      : W.debtUnread
    : unread
      ? owes
        ? W.heldUnread
        : W.freeUnread
      : held.length > 0
        ? owes
          ? W.held
          : W.heldFree
        : owes
          ? W.owedOnly
          : W.empty;
  const words = said + (minted > 0 && events.length > 0 ? W.borrowed : "");
  const values: Record<string, ReactNode> = {
    closed: closedOn(p.closedAt),
    collateral:
      held.length > 0
        ? plain(
            (short.length > 0 ? W.atLeast : "{collateral}").replace(
              "{collateral}",
              listWords(held.map((l) => `${formatCompact(l.amount)} ${l.symbol}`)),
            ),
          )
        : "no collateral",
    debt: d ? plain(`${formatCompact(Math.abs(Number(d.raw)) / 1e18)} ${sym}`) : NOT_READ,
    minted: plain(`${formatCompact(minted)} ${sym}`),
    since: events.length > 0 ? formatDate(Math.min(...events.map((e) => e.timestamp))) : null,
  };
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        summary: fillNodes(
          words,
          Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`))),
          "the Alchemix V2 overview's summary",
        ),
      }}
    />
  );
}
