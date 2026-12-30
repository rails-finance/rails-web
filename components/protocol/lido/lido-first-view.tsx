"use client";

// A Lido stake's overview on the shared first view
// (components/shared/first-view/): the stake and what it has earned, its two
// tokens, the share rate and what sits in the withdrawal queue, in ETH. The
// figures are the stake card's (lido-stake-card.tsx), with their receipts.

import type { ReactNode } from "react";
import { AssetAmount } from "@/components/shared/asset-amount";
import { FirstViewWithReceipts, NoAmount } from "@/components/shared/first-view/card-extras";
import { firstViewFromCard } from "@/components/shared/first-view/slots";
import { lidoStakeSlots, type LidoEarned } from "@/components/protocol/lido/lido-stake-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { cardProv } from "@/lib/lido/provenance";
import { NATIVE } from "@/lib/shared/asset-roster";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatDate } from "@/lib/date";
import { lidoStake } from "@/lib/lido/stake";
import type { LidoStakeRead } from "@/lib/lido/types";
import { CARD_WORDS, FIRST_VIEW, num } from "@/lib/lido/words";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT = "drawn through FirstViewWithReceipts, which holds the receipts scope its figures draw in";

/** An amount the headlines or figures state with its receipt, said in the summary. */
const plain = (x: number): ReactNode => <span data-prov-exempt="">{num(x)}</span>;

export function LidoFirstView({
  r,
  earned,
  transfers,
  menu,
}: {
  r: LidoStakeRead;
  earned: LidoEarned | null;
  /** The transfers held and the newest one's time; null where the history was not read. */
  transfers: { count: number; capped: boolean; last: number } | null;
  menu: ReactNode;
}) {
  const card = lidoStakeSlots(r, earned, transfers);
  if (card.surface !== "detail") return null;
  const s = lidoStake(r);
  const slots = firstViewFromCard(card, {
    hook: "lido-first-view",
    noun: POSITION_NOUN.lido,
    heading: {
      protocol: { icon: "lido", text: "Lido", label: "Lido", tip: FIRST_VIEW.protocolTip },
      market: { text: FIRST_VIEW.market, label: FIRST_VIEW.market, tip: FIRST_VIEW.marketTip },
      // A stake is its wallet's, which the heading above names.
      id: null,
      menu,
    },
    glance: null,
    headlines: ["stake", "earned"],
    figures: ["steth", "wsteth", "wsteth-eth", "rate", "waiting", "claimable"],
    foot: {
      readBlock: r.head.block,
      readAt: r.head.time,
      prices: { assets: [], reason: ORACLE_USD_REASON.lido, subject: POSITION_NOUN.lido },
    },
    map: null,
  });
  // Past the requests the page reads, the queue's two sums can be short.
  const short = s.truncated ? CARD_WORDS.waitingShort(r.requests.rows.length) : null;
  const queued: string[] = [CARD_WORDS.waiting, CARD_WORDS.claimable];
  const headline = (eth: number, info: Provenance): ReactNode => (
    <Prov info={info}>
      <AssetAmount value={eth} symbol="ETH" address={NATIVE} display={num(eth)} signed={eth < 0} />
    </Prov>
  );
  const inEth: Record<string, ReactNode> = {
    stake: headline(s.now.eth, cardProv("stake", { s, r })),
    ...(earned ? { earned: headline(earned.eth, earned.info) } : {}),
  };
  const headlines = slots.headlines.map((h) => (inEth[h.hook] ? { ...h, value: inEth[h.hook] } : h));
  // A token the wallet holds none of.
  const without = new Map<string, "steth" | "wsteth">([
    ...(s.now.stethShares > 0 ? [] : [[CARD_WORDS.steth, "steth"] as const]),
    ...(s.now.wsteth > 0 ? [] : [[CARD_WORDS.wsteth, "wsteth"] as const]),
  ]);
  const figures = slots.figures.map((f) => {
    const leavesOut =
      f.label === CARD_WORDS.claimable && s.claimableEth != null && s.claimableUnread > 0
        ? CARD_WORDS.claimableLeavesOut(s.claimableUnread)
        : null;
    const under = queued.includes(f.label) ? [short, leavesOut].filter(Boolean).join(", ") : "";
    if (under) return { ...f, under };
    const token = without.get(f.label);
    return token
      ? {
          ...f,
          value: (
            <Prov info={cardProv(token, { s, r })}>
              <NoAmount />
            </Prov>
          ),
        }
      : f;
  });
  const values = {
    stake: plain(s.now.eth),
    steth: plain(s.now.stethEth),
    wsteth: plain(s.now.wsteth),
    earned: earned ? plain(Math.abs(earned.eth)) : null,
    since: earned?.since != null ? formatDate(earned.since) : null,
    date: earned?.asOf ? formatDate(earned.asOf) : null,
    waiting: plain(s.waitingSteth),
    claimable: s.claimableEth == null ? null : plain(s.claimableEth),
  };
  const legs =
    s.now.stethShares > 0 && s.now.wsteth > 0
      ? FIRST_VIEW.both
      : s.now.wsteth > 0
        ? FIRST_VIEW.wsteth
        : FIRST_VIEW.steth;
  const earnedWords = !earned
    ? ""
    : earned.since == null
      ? earned.eth > 0
        ? FIRST_VIEW.earnedMonth
        : ""
      : earned.eth < 0
        ? FIRST_VIEW.lostLife
        : FIRST_VIEW.earnedLife;
  const behind = earned?.behind ? FIRST_VIEW.indexBehind : "";
  const waiting = short ? FIRST_VIEW.waitingShort : FIRST_VIEW.waiting;
  const claimable =
    s.claimableEth == null
      ? FIRST_VIEW.claimableUnread
      : s.claimableEth === 0
        ? ""
        : short || s.claimableUnread > 0
          ? FIRST_VIEW.claimableShort
          : FIRST_VIEW.claimable;
  const queue = `${s.waitingSteth > 0 ? waiting : ""}${claimable}`;
  const words = (s.now.shares > 0 ? FIRST_VIEW.summary : FIRST_VIEW.summaryNone)
    .replace("{legs}", legs)
    .replace("{earned}", earnedWords + behind)
    .replace("{queue}", queue)
    .trim();
  const used = Object.fromEntries(Object.entries(values).filter(([k]) => words.includes(`{${k}}`)));
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        headlines,
        figures,
        summary: fillNodes(words, used as Record<string, ReactNode>, "the Lido overview's summary"),
      }}
    />
  );
}
