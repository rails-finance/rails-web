"use client";

// A Uniswap position's overview: the shared first view
// (components/shared/first-view/) over the position at the page's block. It
// leads with what it is worth in the pool's quote token and the fees not
// collected yet, with the price against its range in the glance's place. The
// pool's figures and the rest of the position's are the then / now table.

import type { ReactNode } from "react";
import { AssetAmount } from "@/components/shared/asset-amount";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import { Tipped } from "@/components/shared/first-view/first-view";
import {
  NOT_READ,
  type FirstViewFigure,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { ThenNowTable, TONE_CLASS } from "@/components/shared/then-now-table";
import { pairWords } from "@/components/protocol/uniswap/uniswap-flows-explanation";
import { uniswapTable } from "@/components/protocol/uniswap/uniswap-readout";
import { formatDate } from "@/lib/date";
import { NEAR_DAYS } from "@/lib/shared/near-price";
import { marketPair, positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { UniHistory } from "@/lib/uniswap/position-events";
import { TAIL_TOTALS, uniTotals } from "@/lib/uniswap/position-events";
import { cardProv, lineProv, uniTotalProv, type UniReceiptContext } from "@/lib/uniswap/provenance";
import {
  CARD_WORDS,
  TERMS,
  V4_HISTORY,
  feeLabel,
  closedTip,
  isClosed,
  num,
  positionNumber,
  rangeEnds,
  rangeTrack,
  rangeWord,
  readoutTable,
  shown,
  versionLabel,
  type RowKey,
} from "@/lib/uniswap/words";

// check:prov reads this.
const PROV_EXEMPT = "FirstViewWithReceipts (components/shared/first-view/card-extras.tsx) mounts the receipts scope";

/** The table's rows the overview states. */
const ABOVE: readonly RowKey[] = ["earned", "against", "withEarned", "deposits", "share"];

export function UniswapFirstView({
  c,
  history: { events, tail, through },
  menu,
}: {
  c: UniReceiptContext;
  history: UniHistory;
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const { p, r } = c;
  const [B, Q] = [p.base.symbol, p.quote.symbol];
  const closed = isClosed(p);
  const market = marketPair(B, Q);
  const noun = POSITION_NOUN[p.version === "v3" ? "uniswap-v3" : "uniswap-v4"];
  const inQuote = (v: number, info: Provenance, iconSize?: number) => (
    <Prov info={info}>
      <AssetAmount value={v} symbol={Q} address={p.quote.address} {...(iconSize ? { iconSize } : {})} />
    </Prov>
  );
  const rows = readoutTable(p).groups.flatMap((g) => g.rows);
  const withFees = rows.find((x) => x.key === "withEarned");
  /** A table row as a figure of the overview, its reason under a "—". */
  const figure = (key: RowKey, label: string, tip: string, under?: ReactNode): FirstViewFigure[] => {
    const row = rows.find((x) => x.key === key);
    if (!row) return [];
    if (row.now === "—") return [{ label, tip, value: "—", unavailable: true, under: row.note ?? NOT_READ }];
    const info = lineProv(key, c);
    return [
      {
        label,
        tip,
        value: info ? <Prov info={info}>{row.now}</Prov> : row.now,
        ...((under ?? row.note) ? { under: under ?? row.note } : {}),
      },
    ];
  };
  const uncollected: FirstViewHeadline = {
    hook: "uncollected-fees",
    label: TERMS[p.protocol].uncollected,
    tip: `${CARD_WORDS.uncollectedTip(p.protocol)} In ${Q} at the pool's price now.`,
    value: inQuote(p.uncollected, cardProv("uncollected", c)),
    ...(p.uncollected > 0 ? { below: pairWords(p.uncollectedAmounts, B, Q) } : {}),
  };
  const against = figure(
    "deposits",
    "Against deposits",
    "What the position is worth with its uncollected fees and all it has paid out, against the tokens put in, both at the pool's price now.",
  );

  const totals = uniTotals(events);
  // With an event that has no price, the tokens lead and nothing is valued.
  const total = (hook: string, label: string, t: (typeof totals)["added"], tip: string): FirstViewHeadline => {
    const info = uniTotalProv(label, t, events.length, c);
    const short = t.feesUnknown > 0 && V4_HISTORY.rowShort(t.feesUnknown);
    if (t.value != null)
      return {
        hook,
        label,
        tip: `${tip}, each event at the pool's price then.`,
        value: inQuote(t.value, info),
        below: `${pairWords(t.amounts, B, Q)}${short ? `, ${short}` : ""}`,
      };
    const lead = t.amounts.quote > 0 ? "quote" : "base";
    return {
      hook,
      label,
      tip: `${tip}, in tokens.`,
      value: (
        <Prov info={info}>
          <AssetAmount value={t.amounts[lead]} symbol={p[lead].symbol} address={p[lead].address} />
        </Prov>
      ),
      below: `${lead === "quote" ? `and ${num(t.amounts.base)} ${B}. ` : ""}Not valued in ${Q}: an event has no price within ${NEAR_DAYS} days.${short ? ` The total is ${short}.` : ""}`,
    };
  };

  /** The first of the two totals says where both end. */
  const ending = (h: FirstViewHeadline): FirstViewHeadline =>
    through
      ? {
          ...h,
          below: (
            <>
              <span className="block">{h.below}</span>
              <span className="block" data-uniswap-tail-unread="">
                <Tipped tip={TAIL_TOTALS} label={through}>
                  {through}
                </Tipped>
              </span>
            </>
          ),
        }
      : h;

  const s = shown(p);
  const first = events[0];
  const last = events[events.length - 1];
  const where = `${versionLabel(p.version, p.protocol)}'s ${market} pool`;
  const fee = p.dynamicFee ? "whose fee is set by its hook" : `with the ${feeLabel(p)} fee`;
  // A closed position says it at its totals.
  const tailSaid = tail && <span data-uniswap-tail-unread=""> {tail}</span>;
  const hookSaid = events.some((e) => e.v4?.v4.hookDelta) && (
    <span data-v4-history-note="hook"> {V4_HISTORY.hookTotals}</span>
  );
  const summary = closed ? (
    <>
      This position has no liquidity left in {where}, {fee}. It was opened on {formatDate(first.time)}
      {!tail && <>, and its last event was on {formatDate(last.time)}</>}.
      {p.burned && <> Its NFT was burned on {formatDate(p.burned.time)}.</>}
      {p.uncollected > 0 && <> Some fees are still to collect.</>}
      {hookSaid}
    </>
  ) : (
    <>
      This position provides {pairWords(p.holds, B, Q)} of liquidity to {where}, {fee}.{" "}
      {p.range.full
        ? "It covers every price, so it always earns a share of the swap fees."
        : p.inRange
          ? "The pool's price is inside its range, so it earns a share of the swap fees."
          : `The pool's price is ${s.side} its range, so it holds only ${p.holds.base === 0 ? Q : B} and earns no fees until the price comes back.`}
      {hookSaid}
      {tailSaid}
    </>
  );
  const held = (t: "base" | "quote"): FirstViewFigure => ({
    label: `${p[t].symbol} held`,
    tip: CARD_WORDS.holdsTip,
    value: (
      <Prov info={cardProv("holds", c)}>
        <AssetAmount
          value={p.holds[t]}
          symbol={p[t].symbol}
          address={p[t].address}
          iconSize={20}
          {...(p.holds[t] === 0 ? { display: "0" } : {})}
        />
      </Prov>
    ),
  });

  const slots: FirstViewSlots = {
    hook: "uniswap-first-view",
    noun,
    heading: {
      protocol: {
        icon: p.version === "v3" ? "uniswap-v3" : "uniswap-v4",
        text: versionLabel(p.version, p.protocol),
        label: versionLabel(p.version, p.protocol),
      },
      market: {
        text: market,
        label: `${market} pool`,
        tip: `The pool this position is in: ${market}, ${p.dynamicFee ? "with a fee its hook sets" : `with a ${feeLabel(p)} fee on each swap`}${p.hooks ? `, and the hook ${p.hooks}` : ""}.`,
      },
      id: {
        text: positionNumber(p.id),
        label: `position ${positionNumber(p.id)}`,
        tip: "The number of the NFT that holds this position.",
      },
      name: positionName({ market, noun, id: p.id }),
      status: closed ? { word: CARD_WORDS.closed, tone: "muted" } : null,
      menu,
    },
    glance: null,
    outcome: closed
      ? {
          label: "Status",
          tip: closedTip(p),
          word: CARD_WORDS.closed,
          date: p.burned ? (
            <Prov info={cardProv("burned", c)}>{CARD_WORDS.burnedOn(p.burned.time)}</Prov>
          ) : tail ? null : (
            <>Last event {formatDate(last.time)}</>
          ),
          tone: "muted",
        }
      : null,
    range: closed
      ? null
      : {
          label: CARD_WORDS.rangeLabel,
          tip: p.range.full
            ? "The position covers every price, so it is always in range."
            : "Whether the pool's price is inside the position's range. Out of range, it holds one token and earns no fees.",
          word: rangeWord(p),
          inside: p.inRange || p.range.full,
          track: p.range.full ? null : rangeTrack(s),
          under: (
            <>
              {!p.range.full && (
                <span className="block" data-figure="range-prices">
                  <Prov info={cardProv("range", c)}>{rangeEnds(s, ` ${s.unit}`)}</Prov>
                </span>
              )}
              <span className="block" data-figure="price">
                Price now <Prov info={cardProv("price", c)}>{num(s.price)}</Prov>
                {p.range.full && ` ${s.unit}`}
              </span>
            </>
          ),
        },
    headlines: closed
      ? [
          ending(total("taken-out", "Taken out", totals.out, "The tokens withdrawn and the fees collected")),
          total("put-in", "Put in", totals.added, "The tokens put into the position's liquidity"),
        ]
      : [
          {
            hook: "worth-now",
            label: "Worth now",
            tip: `${CARD_WORDS.worthTip(Q)} Uncollected fees are not in it.`,
            value: inQuote(p.valueNow, cardProv("worth", c)),
          },
          uncollected,
        ],
    summary,
    figures: closed
      ? [
          ...against,
          ...(p.uncollected > 0
            ? [{ label: uncollected.label, tip: uncollected.tip, value: uncollected.value, under: uncollected.below }]
            : []),
        ]
      : [
          held("base"),
          held("quote"),
          ...figure(
            "earned",
            "Swap fees, 30 days",
            `The fees the position's liquidity earned in the last 30 days, in ${Q} at the pool's price now.`,
          ),
          ...figure(
            "against",
            "Impermanent loss, 30 days",
            "How much less the position is worth now than the tokens it held 30 days ago, both at the pool's price now.",
            withFees && (
              <>
                <span className={withFees.tone && TONE_CLASS[withFees.tone]}>
                  <Prov info={lineProv("withEarned", c)!}>{withFees.now}</Prov>
                </span>
                , with fees
              </>
            ),
          ),
          ...against,
          ...figure(
            "share",
            "Active liquidity share",
            "The position's part of the liquidity in range now, the part that earns fees.",
          ),
        ],
    more: (
      <ThenNowTable {...uniswapTable(c, p.holdsThen ? ABOVE : [...ABOVE, "token:0", "token:1"])} rowAnatomy="U2.1" />
    ),
    foot: {
      readBlock: r.head.block,
      readAt: r.head.time,
      prices: {
        assets: [],
        reason: `This page prices everything in ${Q}, the pool's quote token, at the pool's own price.`,
        subject: noun,
      },
      counters: null,
    },
    map: null,
  };
  return <FirstViewWithReceipts slots={slots} />;
}
