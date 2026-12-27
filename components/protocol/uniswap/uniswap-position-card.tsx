"use client";

// A Uniswap position's card (U1; rails-ops ui-jobs 556, door 1; 594): the two
// tokens it holds now, its value in the pool's quote token, its uncollected
// fees (PancakeSwap: unclaimed, and pending CAKE where staked), then its range
// drawn against the price. Closed or out of range is the status word.
// On the shared detail card (its ⋮, read stamp and (i)); the figures are
// plain and the chain stays in each figure's receipt (decision 0059 point 1).

import { ListingTag } from "@/components/shared/listing-tag";
import { marketPair, positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { PositionCard, type PositionCardHead, type PositionCardSlots } from "@/components/shared/position-card";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { Segs, UniswapReadStamp } from "@/components/protocol/uniswap/uniswap-readout";
import { poolPosition } from "@/lib/uniswap/position";
import { cardProv } from "@/lib/uniswap/provenance";
import { uniExplorerId, type UniProtocol } from "@/lib/uniswap/deployments";
import type { UniPositionRead } from "@/lib/uniswap/types";
import { CARD_WORDS, cardExplainer, cardStatus, isClosed, num, rangeWord, shown } from "@/lib/uniswap/words";

/** The range against the price, on a log scale padded around both. Uniswap's and Aerodrome's cards
 *  share it: `s` is the prices as shown (lib/uniswap/words.ts `shown`). */
export function RangeBar({
  s,
  full,
  inRange,
  rangeInfo,
  priceInfo,
}: {
  s: ReturnType<typeof shown>;
  full: boolean;
  inRange: boolean;
  rangeInfo: Provenance;
  priceInfo: Provenance;
}) {
  if (full)
    return (
      <p className="text-xs text-rb-500" data-range-bar="full">
        <Prov info={rangeInfo}>{CARD_WORDS.fullRange}</Prov>
      </p>
    );
  // A side with no bound runs to the end of the track.
  const low = s.open === "low" ? s.high : s.low;
  const high = s.open === "high" ? s.low : s.high;
  const lo = Math.log(Math.min(low, s.price));
  const hi = Math.log(Math.max(high, s.price));
  const pad = (hi - lo) * 0.15 || 0.1;
  const x = (v: number) => ((Math.log(v) - (lo - pad)) / (hi - lo + 2 * pad)) * 100;
  const from = s.open === "low" ? 0 : x(s.low);
  const to = s.open === "high" ? 100 : x(s.high);
  return (
    <div data-range-bar={inRange ? "in" : s.side}>
      <div className="relative h-6" aria-hidden>
        <div className="absolute top-2.5 h-1 w-full rounded bg-rb-200 dark:bg-rb-700" />
        <div
          className="absolute top-1.5 h-3 rounded bg-blue-500/40"
          style={{ left: `${from}%`, width: `${Math.max(0.5, to - from)}%` }}
        />
        <div className="absolute top-0 h-6 w-0.5 bg-foreground" style={{ left: `${x(s.price)}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-rb-500">
        <span>
          <Prov info={rangeInfo}>{CARD_WORDS.rangeText(s)}</Prov>
        </span>
        <span>
          <Prov info={priceInfo}>{CARD_WORDS.priceText(s.price, s.unit)}</Prov>
        </span>
      </div>
    </div>
  );
}

/** The listing card's range headline (the wallet page, W9): the state at the head block in the
 *  risk slot, the range's prices under it. Uniswap's and Aerodrome's cards share it. */
export function rangeHead(
  p: Parameters<typeof shown>[0] & Parameters<typeof rangeWord>[0],
  info: Provenance,
): PositionCardHead {
  const s = shown(p);
  return {
    id: "range",
    label: CARD_WORDS.rangeLabel,
    labelTip: CARD_WORDS.rangeHeadTip,
    tier: "measure",
    value: <Prov info={info}>{rangeWord(p)}</Prov>,
    sub: p.range.full ? undefined : (
      <span data-figure="range-prices">
        <Prov info={info}>{CARD_WORDS.rangeSpan(s)}</Prov>
      </span>
    ),
  };
}

function slots(r: UniPositionRead, protocol: UniProtocol, surface: "detail" | "listing"): PositionCardSlots {
  const p = poolPosition(r, protocol);
  const c = { p, r };
  const B = p.base.symbol;
  const Q = p.quote.symbol;
  const words = cardExplainer(p);
  const closed = isClosed(p);
  const listing = surface === "listing";
  const heads: PositionCardHead[] = [
    {
      id: "holds",
      label: CARD_WORDS.holds,
      labelTip: CARD_WORDS.holdsTip,
      value: closed ? (
        "—"
      ) : (
        <Prov info={cardProv("holds", c)}>
          {num(p.holds.base)} <span className="text-base font-medium">{B}</span>
        </Prov>
      ),
      sub: closed ? undefined : (
        <span data-figure="holds-quote">
          <Prov info={cardProv("holds", c)}>
            {num(p.holds.quote)} {Q}
          </Prov>
        </span>
      ),
    },
    {
      id: "worth",
      label: CARD_WORDS.worth,
      labelTip: CARD_WORDS.worthTip(Q),
      value: closed ? (
        "—"
      ) : (
        <Prov info={cardProv("worth", c)}>
          {num(p.valueNow)} <span className="text-base font-medium">{Q}</span>
        </Prov>
      ),
    },
    {
      id: "uncollected",
      label: CARD_WORDS.uncollected(p.protocol),
      labelTip: p.staked
        ? CARD_WORDS.uncollectedTipStaked(p.staked.user, p.protocol)
        : CARD_WORDS.uncollectedTip(p.protocol),
      value:
        closed && p.uncollected === 0 ? (
          "—"
        ) : (
          <Prov info={cardProv("uncollected", c)}>
            {num(p.uncollected)} <span className="text-base font-medium">{Q}</span>
          </Prov>
        ),
      // On a listing card the range takes the fourth headline, so a staked position's CAKE stands here.
      sub:
        listing && p.staked ? (
          <span data-figure="cake">
            <Prov info={cardProv("cake", c)}>
              {CARD_WORDS.cakeSub(num(p.staked.pendingCake), p.staked.cake.symbol)}
            </Prov>
          </span>
        ) : undefined,
    },
  ];
  const status = cardStatus(p);
  // The position's name: the pair and the NFT id (lib/shared/position-name.ts).
  const name = positionName({
    market: marketPair(p.base.symbol, p.quote.symbol),
    noun: POSITION_NOUN[uniExplorerId(p.protocol, p.chainId, p.version) as SessionProtocol],
    id: p.id,
  });
  // PancakeSwap: whether the farm holds it.
  const identity =
    p.staked !== undefined ? (
      <span className="text-xs text-rb-500">
        <Prov info={cardProv("cake", c)}>{p.staked ? CARD_WORDS.staked : CARD_WORDS.unstaked}</Prov>
      </span>
    ) : undefined;
  // The NFT id as the tag, the listing's form (ui-jobs 807).
  const tag = <ListingTag id={p.id} />;
  // A listing card has no range bar: the range headline states the state and the prices.
  if (listing)
    return {
      surface: "listing",
      status: closed ? { word: CARD_WORDS.closed, tone: "muted", tip: CARD_WORDS.closedTip } : null,
      name,
      tag,
      identity,
      heads: closed ? heads : [...heads, rangeHead(p, cardProv("range", c))],
      counters: null,
      menu: null,
    };
  // PancakeSwap: CAKE rewards not yet harvested, where the position is staked in the farm.
  if (p.staked)
    heads.push({
      id: "cake",
      label: CARD_WORDS.cake,
      labelTip: CARD_WORDS.cakeTip,
      value: (
        <Prov info={cardProv("cake", c)}>
          {num(p.staked.pendingCake)} <span className="text-base font-medium">{p.staked.cake.symbol}</span>
        </Prov>
      ),
    });
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    surface: "detail",
    heading: CARD_WORDS.heading,
    status: status ? { word: status.word, tone: "muted", tip: status.tip } : null,
    name,
    tag,
    identity,
    heads,
    counters: null,
    menu: { exports: { off: "No exports on this card yet.", standard: "S57" } },
    stamp: <UniswapReadStamp c={c} what="Every figure on this card" />,
    explainer: {
      body: (
        <div data-position-explanation="">
          {words.map((g) => (
            <ExplainGroup key={g.title} title={g.title}>
              {g.bullets.map((b, i) => (
                <ExplainBullet key={i}>
                  <Segs segs={b} />
                </ExplainBullet>
              ))}
            </ExplainGroup>
          ))}
        </div>
      ),
    },
    learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
    band: closed ? undefined : (
      <div className="mt-4" data-anatomy="U1.1">
        <div className="mb-1 text-xs text-rb-500">{CARD_WORDS.rangeLabel}</div>
        <RangeBar
          s={shown(p)}
          full={p.range.full}
          inRange={p.inRange}
          rangeInfo={cardProv("range", c)}
          priceInfo={cardProv("price", c)}
        />
      </div>
    ),
    panel: [[], []],
  };
}

/** `surface: "listing"`: the card as a listing row, inside one link (the wallet page's Liquidity section). */
export function UniswapPositionCard({
  r,
  protocol = "uniswap",
  surface = "detail",
}: {
  r: UniPositionRead;
  protocol?: UniProtocol;
  surface?: "detail" | "listing";
}) {
  return (
    <div
      data-anatomy="U1"
      data-position-card={`${r.version}:${r.id}`}
      data-pool={r.pool}
      data-liquidity-raw={r.liquidity}
      data-live-block={r.head.block}
    >
      <PositionCard slots={slots(r, protocol, surface)} />
    </div>
  );
}
