"use client";

// A wallet's Lido stake (rails-ops ui-jobs 570), as the shared position card's
// slots, which the page's overview draws from: the stake in ETH, its stETH and wstETH legs, and the share rate over
// 30 days. Every figure in ETH at Lido's share rate, each with its receipt.
// The (i) tells this wallet's stake in words; the ? (C4) is "How Lido staking
// works", the same on every wallet.

import { formatDate } from "@/lib/date";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { PoolReadStamp } from "@/components/protocol/uniswap/uniswap-readout";
import { lidoStake } from "@/lib/lido/stake";
import { cardProv, queueProv, readContracts, type LidoReceiptContext } from "@/lib/lido/provenance";
import type { LidoStakeRead } from "@/lib/lido/types";
import { CARD_WORDS, HISTORY, LIDO_LEARN_MORE, WINDOW_NOTE, cardExplainer, num, rateText } from "@/lib/lido/words";

/** Every figure's read stamp on a Lido stake page. */
export function LidoReadStamp({ c, what }: { c: LidoReceiptContext; what: string }) {
  return <PoolReadStamp chainId={1} head={c.r.head} then={c.r.then} contracts={readContracts(c.r)} what={what} />;
}

/** The card's headline figures: the stake, and its stETH and wstETH legs. */
export function lidoStakeHeads(c: LidoReceiptContext): PositionCardHead[] {
  const { s } = c;
  return [
    {
      id: "stake",
      label: CARD_WORDS.stake,
      labelTip: CARD_WORDS.stakeTip,
      value: <Prov info={cardProv("stake", c)}>{`${num(s.now.eth)} ETH`}</Prov>,
      sub: (
        <span data-figure="shares">
          <Prov info={cardProv("stakeShares", c)}>{CARD_WORDS.sharesSub(s.now.shares)}</Prov>
        </span>
      ),
    },
    {
      id: "steth",
      label: CARD_WORDS.steth,
      labelTip: CARD_WORDS.stethTip,
      value: <Prov info={cardProv("steth", c)}>{`${num(s.now.stethEth)} stETH`}</Prov>,
      sub: (
        <span data-figure="steth-shares">
          <Prov info={cardProv("stethShares", c)}>{CARD_WORDS.sharesSub(s.now.stethShares)}</Prov>
        </span>
      ),
    },
    {
      id: "wsteth",
      label: CARD_WORDS.wsteth,
      labelTip: CARD_WORDS.wstethTip,
      value: <Prov info={cardProv("wsteth", c)}>{`${num(s.now.wsteth)} wstETH`}</Prov>,
      sub: (
        <span data-figure="wsteth-eth">
          <Prov info={cardProv("wstethEth", c)}>{CARD_WORDS.wstethSub(s.now.wstethEth)}</Prov>
        </span>
      ),
    },
  ];
}

/** What the stake has earned: over its whole history, since its first
 *  transfer (unix seconds), or over the 30 days between the page's two reads. */
export interface LidoEarned {
  eth: number;
  since: number | null;
  /** The newest transfer's time, where it runs to that. */
  asOf: number | null;
  /** The index has not read the wallet's newest transfer. */
  behind?: boolean;
  info: Provenance;
}

/** The stake's slots, from which the page's overview is built (lido-first-view.tsx). */
export function lidoStakeSlots(
  r: LidoStakeRead,
  earned: LidoEarned | null,
  transfers: { count: number; capped: boolean; last: number } | null,
): PositionCardSlots {
  const s = lidoStake(r);
  const c = { s, r };
  const waits = s.requests.filter((q) => q.state === "waiting");
  const ready = s.requests.filter((q) => q.state === "claimable");
  const heads: PositionCardHead[] = [
    ...lidoStakeHeads(c),
    {
      id: "earned",
      label: earned?.since == null ? CARD_WORDS.earnedMonth : CARD_WORDS.earnedLifeTitle,
      labelTip:
        earned?.since == null
          ? CARD_WORDS.earnedMonthTip
          : CARD_WORDS.earnedLife(formatDate(earned.since), earned.asOf ? formatDate(earned.asOf) : null),
      tier: "amount",
      value: earned ? <Prov info={earned.info}>{`${num(earned.eth)} ETH`}</Prov> : "—",
      ...(earned?.asOf ? { below: CARD_WORDS.asOf(formatDate(earned.asOf)) } : {}),
      ...(earned ? {} : { below: s.windowState === "opened" ? WINDOW_NOTE.opened : WINDOW_NOTE.changed }),
    },
  ];
  return {
    readStatus: { off: "The page makes one read, with no live read after it.", standard: "S53" },
    surface: "detail",
    heading: CARD_WORDS.heading,
    status: s.now.shares === 0 ? { word: CARD_WORDS.closed, tone: "muted", tip: CARD_WORDS.none } : null,
    heads,
    counters: transfers
      ? {
          lastActivityAt: transfers.last,
          eventCount: transfers.count,
          eventCountNoun: "transfer",
          order: "age-last",
          ...(transfers.capped ? { countTip: HISTORY.truncated(transfers.count) } : {}),
        }
      : null,
    // The stake's name: the wallet (lib/shared/position-name.ts).
    name: positionName({ noun: POSITION_NOUN.lido, id: r.wallet }),
    menu: {
      leading: () => null,
      exports: { off: "No exports on this card yet.", standard: "S57" },
    },
    stamp: <LidoReadStamp c={c} what="Every figure on this card" />,
    explainer: {
      body: (
        <div data-position-explanation="">
          {cardExplainer(s).map((g) => (
            <ExplainGroup key={g.title} title={g.title}>
              {g.bullets.map((b, i) => (
                <ExplainBullet key={i}>{b}</ExplainBullet>
              ))}
            </ExplainGroup>
          ))}
        </div>
      ),
    },
    learnMore: LIDO_LEARN_MORE,
    panel: [
      [
        // Alone, the wstETH is the stake above.
        ...(s.now.wsteth > 0 && s.now.stethShares > 0
          ? [
              {
                id: "wsteth-eth",
                label: CARD_WORDS.wstethEth,
                tip: CARD_WORDS.wstethEthTip,
                value: (
                  <span data-figure="wsteth-eth">
                    <Prov info={cardProv("wstethEth", c)}>{`${num(s.now.wstethEth)} ETH`}</Prov>
                  </span>
                ),
              },
            ]
          : []),
        {
          id: "rate",
          label: CARD_WORDS.rate,
          tip: CARD_WORDS.rateTip,
          value: <Prov info={cardProv("rate", c)}>{rateText(s.now.rate)}</Prov>,
        },
        ...(waits.length > 0
          ? [
              {
                id: "waiting",
                label: CARD_WORDS.waiting,
                tip: CARD_WORDS.waitingTip,
                value: <Prov info={queueProv("waiting", waits, r)}>{`${num(s.waitingSteth)} stETH`}</Prov>,
              },
            ]
          : []),
        ...(ready.length > 0
          ? [
              {
                id: "claimable",
                label: CARD_WORDS.claimable,
                tip: CARD_WORDS.claimableTip,
                value: (
                  <Prov info={queueProv("claimable", ready, r)}>
                    {s.claimableEth == null ? CARD_WORDS.claimableNone : `${num(s.claimableEth)} ETH`}
                  </Prov>
                ),
              },
            ]
          : []),
      ],
      [],
    ],
  };
}
