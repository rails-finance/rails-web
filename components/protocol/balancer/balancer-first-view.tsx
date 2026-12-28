"use client";

// A Balancer V3 pool share's overview: the shared first view
// (components/shared/first-view/) over the wallet's BPT at the page's block. It
// leads with the pool's tokens the BPT stands for and how much the BPT rate
// grew, with the wallet's share of the pool in the glance's place. The value is
// stated as a change alone, since the pool counts it in units of its own.

import type { ReactNode } from "react";
import { AssetAmount } from "@/components/shared/asset-amount";
import { FirstViewWithReceipts, NoAmount } from "@/components/shared/first-view/card-extras";
import {
  GLANCE_NOT_READ,
  NOT_READ,
  glanceSharePct,
  type FirstViewFigure,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { Prov } from "@/components/shared/provenance";
import { ThenNowTable } from "@/components/shared/then-now-table";
import { Unplaced } from "@/components/protocol/balancer/balancer-flows-explanation";
import { balancerTable } from "@/components/protocol/balancer/balancer-readout";
import { formatDate } from "@/lib/date";
import { balChain } from "@/lib/balancer/chains";
import { BPT } from "@/lib/balancer/explorer";
import { units } from "@/lib/balancer/position";
import { balSent, balTotals, tailUnreadWords, type BalEvent, type BalGrowth } from "@/lib/balancer/position-events";
import {
  balEventProv,
  cardProv,
  growthProv,
  holdingUnread,
  lineProv,
  sentProv,
  stakedProv,
  totalProv,
  type BalReceiptContext,
} from "@/lib/balancer/provenance";
import { CARD_WORDS, LABEL, OVERVIEW as W, listed, rateSub } from "@/lib/balancer/words";
import { chainMeta, explorerUrl, type ChainId } from "@/lib/shared/chains";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { num, pct, short } from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT = "FirstViewWithReceipts (components/shared/first-view/card-extras.tsx) mounts the receipts scope";

/** The tokens a headline draws large; the rest are said under it. */
const LARGE = 2;

export function BalancerFirstView({
  c,
  events,
  growth,
  valuesRead,
  menu,
}: {
  c: BalReceiptContext;
  /** Oldest first. */
  events: readonly BalEvent[];
  /** Null while the values are read, and where there is none. */
  growth: BalGrowth | null;
  valuesRead: "reading" | "done" | "failed";
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const { p, r } = c;
  const session = balChain(p.chainId).session;
  const noun = POSITION_NOUN[session];
  // The page's block finds none, and where the wallet's BPT went is not read.
  const unread = holdingUnread(c);
  const open = p.now.shares > 0 || unread;
  const never = !open && events.length === 0;
  // The oldest moves of a long history are not read, so its first event is not known.
  const whole = r.transfers?.complete === true;
  const first = events[0];
  const last = events[events.length - 1];

  /** Amounts of the pool's tokens, in its order, two of them large. */
  const amounts = (
    values: readonly number[],
    info: Parameters<typeof Prov>[0]["info"],
  ): Pick<FirstViewHeadline, "value" | "below"> => {
    const all = p.tokens.map((t, i) => ({ t, value: values[i] }));
    const rest = all.slice(LARGE);
    return {
      value: (
        <span className="flex flex-col items-start gap-y-1">
          {all.slice(0, LARGE).map(({ t, value }) => (
            <Prov key={t.address} info={info} symbol={t.symbol}>
              <AssetAmount
                value={value}
                symbol={t.symbol}
                address={t.address}
                {...(value === 0 ? { display: "0" } : {})}
              />
            </Prov>
          ))}
        </span>
      ),
      ...(rest.length ? { below: `and ${listed(rest.map((x) => `${num(x.value)} ${x.t.symbol}`))}` } : {}),
    };
  };

  const growthOf = (g: BalGrowth) => <Prov info={growthProv(g.change, g.from, g.to, c)}>{pct(g.change)}</Prov>;
  const since = (g: BalGrowth) => (g.since === "event" ? `since ${formatDate(g.from.time)}` : CARD_WORDS.rateSub);
  const value: FirstViewHeadline = {
    hook: "value-per-bpt",
    label: CARD_WORDS.rate,
    tip: W.valueTip(growth?.since ?? "event"),
    ...(valuesRead === "reading"
      ? { value: null, pending: true }
      : growth
        ? { value: growthOf(growth), below: since(growth) }
        : { value: "—", unavailable: true, below: rateSub(p) }),
  };

  const totals = balTotals(events, p.tokens.length);
  const total = (kind: "add" | "remove"): FirstViewHeadline => {
    const t = kind === "add" ? totals.added : totals.removed;
    const words = kind === "add" ? W.putIn : W.takenOut;
    return {
      hook: kind === "add" ? "put-in" : "taken-out",
      label: words.label,
      tip: words.tip,
      ...(t.events > 0 ? amounts(t.amounts, totalProv(kind, t, c)) : { value: "None", below: words.none }),
    };
  };

  // ── the figures ────────────────────────────────────────────────────────────
  const address = (address: string) => (
    <a
      key={address}
      href={`${chainMeta(p.chainId as ChainId).explorerBase}/address/${address}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`${INLINE_LINK} font-mono`}
    >
      {short(address)}
    </a>
  );
  const split = p.split;
  const counts = [
    `${p.adds} ${p.adds === 1 ? "add" : "adds"}, ${p.removes} ${p.removes === 1 ? "remove" : "removes"}`,
    ...(events.length > 1 ? [`last event ${formatDate(last.time)}`] : []),
  ].join(" · ");
  const status = [p.paused && "Paused", p.recoveryMode && "Recovery mode"].filter(Boolean).join(" · ");
  const held: FirstViewFigure[] = split
    ? [
        {
          label: "BPT in the wallet",
          tip: W.heldTip,
          value: (
            <Prov info={lineProv("shares", "yours", c)!}>
              {split.held > 0 ? `${num(split.held)} ${BPT}` : <NoAmount />}
            </Prov>
          ),
        },
        {
          label: "BPT staked",
          tip: W.stakedTip,
          value: (
            <Prov info={stakedProv({ ...r, totalSupply: r.now.totalSupply, staked: r.staked ?? [] })}>
              {`${num(split.staked.shares)} ${BPT}`}
            </Prov>
          ),
          under: <>in gauge {split.staked.gauges.map((g, i) => [i > 0 && ", ", address(g)])}</>,
        },
      ]
    : unread
      ? [{ label: "BPT held", tip: W.heldTip, value: "—", unavailable: true, under: NOT_READ }]
      : [
          {
            label: "BPT held",
            tip: W.heldTip,
            value: <Prov info={lineProv("shares", "yours", c)!}>{`${num(p.now.shares)} ${BPT}`}</Prov>,
          },
        ];
  const began: FirstViewFigure[] = p.firstAdd
    ? [
        {
          label: CARD_WORDS.added,
          tip: CARD_WORDS.addedTip,
          value: <Prov info={cardProv("added", c)}>{formatDate(p.firstAdd.time)}</Prov>,
          under: counts,
        },
      ]
    : first
      ? [
          {
            label: "First received",
            tip: W.receivedTip,
            ...(whole
              ? {
                  value: <Prov info={balEventProv("bpt", first, c)}>{formatDate(first.time)}</Prov>,
                  // An add above the index's reach may not be in the list.
                  ...(r.tail?.unread ? {} : { under: CARD_WORDS.byTransferSub }),
                }
              : { value: "—", unavailable: true as const, under: W.older }),
          },
        ]
      : [];
  const pool: FirstViewFigure[] = [
    {
      label: "Swap fee",
      tip: W.feeTip,
      ...(p.feePct == null
        ? { value: "—", unavailable: true as const, under: NOT_READ }
        : { value: <Prov info={lineProv("status", "pool", c)!}>{`${num(p.feePct)}%`}</Prov> }),
    },
    ...(status
      ? [
          {
            label: "Pool status",
            tip: W.statusTip(p),
            value: <Prov info={lineProv("status", "pool", c)!}>{status}</Prov>,
          },
        ]
      : []),
  ];

  const where = `${LABEL}'s ${p.symbol} pool`;
  const { unplaced } = c;
  const tail = r.tail?.unread && r.transfers ? tailUnreadWords(r.transfers.throughBlock) : null;
  const left = unplaced && <Unplaced u={unplaced} c={c} />;
  const sent = open ? null : balSent(events);
  const summary = unread ? (
    <>
      {W.unread(where)} {left} {tail}
    </>
  ) : never ? (
    <>This wallet has never held BPT, the shares of {where}.</>
  ) : !open ? (
    <>
      This wallet holds no BPT of {where} now.{" "}
      {whole
        ? `Its first event was on ${formatDate(first.time)}, and its last on ${formatDate(last.time)}.`
        : `Its last event was on ${formatDate(last.time)}.`}
      {sent && (
        <span data-balancer-sent="">
          {" "}
          It sent {whole ? "" : "at least "}
          <Prov info={sentProv(sent, c)}>{`${num(units(sent.raw, 18))} ${BPT}`}</Prov> to{" "}
          {sent.to.length === 1 ? address(sent.to[0]) : `${sent.to.length.toLocaleString("en-US")} other addresses`}
          {sent.events.length === 1 ? " on " : ", last on "}
          <a
            href={explorerUrl(p.chainId as ChainId, "tx", sent.events[sent.events.length - 1].txHash)}
            target="_blank"
            rel="noopener noreferrer"
            className={INLINE_LINK}
          >
            {formatDate(sent.events[sent.events.length - 1].time)}
          </a>
          . {W.sentOn}
        </span>
      )}
      {tail && <> {tail}</>}
    </>
  ) : (
    <>
      This wallet holds {num(p.now.shares)} {BPT}, its shares of {where}.
      {split && ` It has ${num(split.staked.shares)} ${BPT} of that staked in the pool's gauge.`}{" "}
      {p.paused && !p.recoveryMode ? W.paused : p.recoveryMode ? W.recovery : W.withdraw}
      {left && <> {left}</>}
      {tail && <> {tail}</>}
    </>
  );

  const slots: FirstViewSlots = {
    hook: "balancer-first-view",
    noun,
    heading: {
      protocol: { icon: "balancer-v3", text: LABEL, label: LABEL },
      market: {
        text: p.symbol,
        label: `${p.symbol} pool`,
        tip: `The pool this wallet holds shares of: ${p.name}, which holds ${listed(p.tokens.map((t) => t.symbol))}.`,
      },
      // A position is its wallet's address, which the heading above names.
      id: null,
      name: positionName({ market: p.symbol, noun, id: p.wallet.toLowerCase() }),
      status: open ? null : { word: never ? W.neverWord : CARD_WORDS.closed, tone: "muted" },
      menu,
    },
    glance: unread
      ? { label: "Share of the pool", tip: CARD_WORDS.shareTip, ...GLANCE_NOT_READ, mark: null }
      : open
        ? {
            label: "Share of the pool",
            tip: CARD_WORDS.shareTip,
            share: Math.min(1, p.now.share),
            figure: { value: glanceSharePct(p.now.share), info: cardProv("share", c) },
            mark: null,
          }
        : null,
    outcome: open
      ? null
      : {
          label: "Status",
          tip: never ? "No BPT of this pool has moved to or from this wallet." : CARD_WORDS.none,
          word: never ? W.neverWord : CARD_WORDS.closed,
          date: last ? <>Last event {formatDate(last.time)}</> : null,
          tone: "muted",
        },
    headlines: open
      ? [
          {
            hook: "worth-now",
            label: "Worth now, in tokens",
            tip: CARD_WORDS.holdsTip,
            ...(unread
              ? { value: "—", unavailable: true as const, below: NOT_READ }
              : amounts(p.now.holds, cardProv("holds", c))),
          },
          value,
        ]
      : never
        ? [
            {
              hook: "worth-now",
              label: "BPT held",
              tip: W.heldTip,
              value: <Prov info={lineProv("shares", "yours", c)!}>{`0 ${BPT}`}</Prov>,
            },
          ]
        : [total("remove"), total("add")],
    summary,
    figures: open
      ? [...held, ...began, ...pool]
      : never
        ? pool
        : [
            ...began,
            ...(valuesRead === "reading"
              ? [{ label: W.whileHeld, tip: W.whileHeldTip, value: null, pending: true }]
              : growth
                ? [
                    {
                      label: W.whileHeld,
                      tip: W.whileHeldTip,
                      value: growthOf(growth),
                      under: `${formatDate(growth.from.time)} to ${formatDate(growth.to.time)}`,
                    },
                  ]
                : valuesRead === "failed"
                  ? [
                      {
                        label: W.whileHeld,
                        tip: W.whileHeldTip,
                        value: "—",
                        unavailable: true as const,
                        under: NOT_READ,
                      },
                    ]
                  : []),
          ],
    more: <ThenNowTable {...balancerTable(c, open ? ["Swap fee"] : [])} rowAnatomy="U5.1" />,
    foot: {
      readBlock: r.head.block,
      readAt: r.head.time,
      prices: { assets: [], reason: W.noPrices, subject: noun },
      counters: null,
    },
    map: null,
  };
  return <FirstViewWithReceipts slots={slots} />;
}
