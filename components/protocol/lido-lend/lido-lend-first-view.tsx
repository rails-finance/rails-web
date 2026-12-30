"use client";

// A Lido Lend position's overview (the shared first view), from the card's
// slots, so each figure keeps the card's receipt. An account can borrow, supply
// and hold vault shares in one market: the overview tells its borrowing while
// that is open, else its supply, else its vault shares, and an ended position's
// side that ended last; the other sides that hold something are the note's
// and what puts the position at risk now is the page's notice.
// A closed side's figures, status and summary are its latest life's
// (lib/lido-lend/life.ts).

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { MORPHO_TERMS } from "@/lib/morpho/terms";
import { useMemo, type ComponentProps, type ReactNode } from "react";
import { Check, Hash, Landmark } from "lucide-react";
import { lidoLendCardSlots } from "@/components/protocol/lido-lend/lido-lend-position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import {
  type CardFigure,
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  lifeUnread,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import {
  GLANCE_NOT_READ,
  NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { formatDate } from "@/lib/date";
import {
  lidoLendMarket,
  lidoLendMarketHref,
  WETH_WSTETH_MARKET,
  type LidoLendMarket,
} from "@/lib/lido-lend/deployment";
import { LIDO_LEND_FIRST_VIEW as W } from "@/lib/lido-lend/first-view-words";
import type { LidoLendFlowRow } from "@/lib/lido-lend/flows";
import type { LidoLendHeadResponse } from "@/lib/lido-lend/head";
import { lidoLendBorrowLiquidations, lidoLendSideLife, type LidoLendSideLife } from "@/lib/lido-lend/life";
import { LIDO_LIFE_PROV } from "@/lib/lido-lend/life-provenance";
import { LIDO_DUST_SHARES, lidoLendLiveSummary } from "@/lib/lido-lend/live-view";
import { headFigureProv, headRateProv, headRows, marketLltvProv } from "@/lib/lido-lend/provenance";
import { LIDO_LEND_POSITION_NOTES } from "@/lib/lido-lend/receipt-notes";
import type { LidoLendPositionSummary, LidoLendStatus } from "@/lib/lido-lend/rows";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount, factorText } from "@/lib/shared/format-compact";
import { earlierTimes, type LatestLife } from "@/lib/shared/latest-life";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { LidoLendPositionSide } from "@/lib/shared/types/event-shape";
import { formatExact } from "@/lib/utils/format";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Lido Lend overview's summary";
const ACTIVE: CardFigure = { id: "collateral-split", label: "Active collateral" };
const DEBT_FIGURES: CardFigure[] = [
  { id: "ltv", label: "LTV" },
  { id: "liquidates-at", label: "Liquidates at" },
  { id: "borrow-rate", label: "Borrow APY" },
  ACTIVE,
];
/** An open borrow position that owes nothing. */
const IDLE_FIGURES: CardFigure[] = [{ id: "borrow-capacity", label: "Borrow capacity" }, ACTIVE];
/** What a press on the debt adds: what its active collateral backs. */
const BESIDES = { debt: ["borrow-capacity", "room-to-borrow"] };
const HEAD = { borrow: "collateral", lend: "supplied", vault: "vault" } as const;

const said = (n: number, sym: string) => (n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`);

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {said(n, sym)}
  </Prov>
);

/** The side the overview tells. */
const sideTold = (p: LidoLendPositionSummary): LidoLendPositionSide =>
  (["borrow", "lend", "vault"] as const).find((s) => p[s]?.status === "open") ?? p.lastSide;

/** The position as the page tells it: the head read on it, the side told and
 *  that side's latest life and status. */
function useTold(
  served: LidoLendPositionSummary,
  read: LidoLendHeadResponse | null | undefined,
  rows: readonly LidoLendFlowRow[] | null,
) {
  // A read for another account, or without its position, gives nothing here.
  const live = read && (read.user !== served.account || !read.position) ? undefined : read;
  const p = useMemo(() => lidoLendLiveSummary(served, live), [served, live]);
  const m = lidoLendMarket(p.marketId) ?? WETH_WSTETH_MARKET;
  const side = sideTold(p);
  const open = p[side]?.status === "open";
  const life = useMemo(
    () => (rows && p[side] ? lidoLendSideLife(rows, side, open, m) : null),
    [rows, p, side, open, m],
  );
  const status: LidoLendStatus = open ? "open" : (life?.status ?? p[side]?.status ?? p.status);
  return { p, live, m, side, open, life, status };
}

const MENU_STATUS = {
  open: { key: "open", word: "Open", tone: "live" },
  liquidated: { key: "liquidated", word: "Liquidated", tone: "danger" },
  settled: { key: "settled", word: "Settled", tone: "muted" },
  closed: { key: "closed", word: "Closed", tone: "muted" },
} as const;

/** The heading's ⋯ rows: the position's id and its market's page among the
 *  shared rows. */
export function LidoLendHeadingMenuRows({
  p: served,
  live: read,
  rows,
  ...rest
}: Pick<LidoLendFirstViewProps, "p" | "live" | "rows"> &
  Pick<ComponentProps<typeof FirstViewMenuRows>, "noun" | "wallet" | "pagePath" | "identityText" | "name">) {
  const [copied, copy] = useCopied();
  const { p, m, status } = useTold(served, read, rows);
  return (
    <FirstViewMenuRows {...rest} id={null} status={MENU_STATUS[status]}>
      <ToolsMenuItem
        icon={copied === "id" ? <Check size={16} /> : <Hash size={16} />}
        title={copied === "id" ? "Copied" : "Copy the position ID"}
        subtitle="The market's ID and the account"
        onClick={() => copy("id", p.positionId)}
      />
      <ToolsMenuItem
        icon={<Landmark size={16} />}
        title={`${m.label} market`}
        subtitle="Its totals, rates and settings"
        href={lidoLendMarketHref(m.id)}
        internal
      />
    </FirstViewMenuRows>
  );
}

/** The card as the overview reads it: a closed side's heads are its latest
 *  life's peaks; what the head read gives an open borrow side is a bar while it is out. */
function overviewCard(
  card: PositionCardSlots,
  side: LidoLendPositionSide,
  life: LidoLendSideLife | null,
  m: LidoLendMarket,
  live: LidoLendHeadResponse | null | undefined,
  figures: readonly CardFigure[],
): PositionCardSlots {
  if (card.surface !== "detail") return card;
  const P = LIDO_LIFE_PROV;
  const L = m.loan;
  const C = m.collateral;
  if (card.outcome) {
    const peak = (
      label: string,
      n: number | null | undefined,
      t: typeof L | typeof C,
      info: Provenance,
      id: string,
    ) => ({
      id,
      label,
      value:
        n == null ? null : (
          <Prov info={info}>
            <AssetAmount value={n} symbol={t.symbol} address={t.address} />
          </Prov>
        ),
    });
    return {
      ...card,
      heads:
        side === "borrow"
          ? [
              peak(CARD_VOCAB.peakCollateral, life?.peakCollateral, C, P.peakCollateral(life), "peak-first"),
              // A position that never borrowed has no debt side.
              ...(life?.peakDebt === 0
                ? []
                : [peak(CARD_VOCAB.peakDebt, life?.peakDebt, L, P.peakDebt(life), "peak-debt")]),
            ]
          : side === "lend"
            ? [peak(CARD_VOCAB.peakSupplied, life?.peakSupplied, L, P.peakSupplied(life), "peak-first")]
            : [peak(W.peakVault, life?.peakSupplied, L, P.peakVault(life), "peak-first")],
    };
  }
  if (side !== "borrow" || live !== null) return card;
  const rows = (card.panel ?? []).flat();
  const held = new Set([...card.heads.map((h) => h.id), ...rows.map((r) => r.id)]);
  const bars = figures
    .filter((f) => !held.has(String(f.id)))
    .map((f) => ({
      id: String(f.id),
      label: f.label,
      value: null,
      pending: true,
    }));
  return { ...card, panel: [[...rows, ...bars], []] };
}

/** An open supply's figures: the market's rate now and the interest so far. */
function supplyFigures(
  life: LidoLendSideLife | null,
  m: LidoLendMarket,
  live: LidoLendHeadResponse | null | undefined,
  supplyNow: number | null,
  missing: string,
): FirstViewFigure[] {
  const mkt = live?.market;
  const earned = life?.netOut != null && supplyNow != null ? life.netOut + supplyNow : null;
  return [
    {
      label: W.supplyApy,
      tip: W.supplyApyTip,
      value: mkt ? (
        <Prov info={headRateProv("Supply APY", m, mkt.blockNumber, mkt.ratePerSecond, mkt.utilization, mkt.fee)}>
          {(mkt.supplyApy * 100).toFixed(2)}%
        </Prov>
      ) : (
        NOT_READ
      ),
      ...(live === null ? { pending: true } : mkt ? {} : { unavailable: true as const }),
    },
    earned == null
      ? { label: W.earned, tip: missing, value: "—" }
      : {
          label: W.earned,
          tip: W.earnedTip,
          value: amount(
            Math.max(0, earned),
            m.loan.symbol,
            LIDO_LIFE_PROV.interestEarned(life, supplyNow ?? undefined),
          ),
        },
  ];
}

/** How far the oracle's price is from the liquidation line, in words. */
function fallSentence(live: LidoLendHeadResponse | null | undefined, m: LidoLendMarket, account: string): ReactNode {
  const pos = live?.position;
  // Past the line, the page's notice says so.
  if (!live || !pos || pos.healthy === false || pos.liquidationPrice == null || !(live.market.oraclePrice > 0))
    return null;
  const read = headRows(m, pos, live.market.priceRaw);
  return fillNodes(
    W.fall,
    {
      fall: (
        <Prov
          info={headFigureProv("The fall to the liquidation price", m, live.market.blockNumber, {
            account,
            source: "core",
            words: LIDO_LEND_POSITION_NOTES.drop,
            formula: "1 − debt ÷ (collateral × LLTV) ÷ oracle price",
            body: "How far the oracle's price would have to fall for the debt to reach the LLTV on all of the collateral.",
            inputs: [read.debt, read.collateral, read.lltv, read.oraclePrice],
          })}
        >
          {((1 - pos.liquidationPrice / live.market.oraclePrice) * 100).toFixed(1)}%
        </Prov>
      ),
    },
    NAME,
  );
}

/** A closed side's figures: its latest life's. */
function closedFigures(
  side: LidoLendPositionSide,
  life: LidoLendSideLife | null,
  status: LidoLendStatus,
  m: LidoLendMarket,
  missing: string,
): FirstViewFigure[] {
  const P = LIDO_LIFE_PROV;
  const L = m.loan.symbol;
  const C = m.collateral.symbol;
  const figure = (
    label: string,
    tip: string,
    n: number | null | undefined,
    sym: string,
    info: Provenance,
    digits?: DecimalSum,
  ) => (n == null ? { label, value: "—", tip: missing } : { label, value: amount(n, sym, info, digits), tip });
  const taken = life ? life.liquidations.length + life.settlements.length > 0 : status !== "closed";
  return [
    ...(side === "borrow"
      ? [
          ...(life?.peakDebt === 0
            ? []
            : [figure(W.paid, W.paidTip, life?.interestPaid, L, P.interestPaid(life), life?.digits.interestPaid)]),
          ...(taken
            ? [
                figure(W.taken, W.takenTip, life?.taken.collateral, C, P.taken(life), life?.digits.taken),
                figure(W.cleared, W.clearedTip, life?.taken.debt, L, P.cleared(life), life?.digits.cleared),
              ]
            : []),
        ]
      : [
          figure(
            W.earned,
            W.earnedEndedTip,
            life?.netOut == null ? null : Math.max(0, life.netOut),
            L,
            P.interestEarned(life),
          ),
          ...(taken
            ? [
                figure(
                  W.paidInCollateral,
                  W.paidInCollateralTip,
                  life?.paidInCollateral,
                  C,
                  P.paidInCollateral(life),
                  life?.digits.paidInCollateral,
                ),
              ]
            : []),
        ]),
  ];
}

/** A closed side's summary. */
function endedSummary(
  side: LidoLendPositionSide,
  life: LidoLendSideLife | null,
  status: Exclude<LidoLendStatus, "open">,
  m: LidoLendMarket,
  lastEvent: number | null,
): ReactNode {
  const on = (at: number | null | undefined) => (at ? formatDate(at) : "—");
  if (!life)
    return fillNodes(
      W.how.unread[status],
      { market: m.label, ended: endedOn(on(lastEvent), null, W.openForTip) },
      NAME,
    );
  const lastLiquidation = life.liquidations.at(-1)?.at;
  const how =
    life.endedBy === "liquidation"
      ? W.how.liquidation
      : lastLiquidation != null
        ? W.how.liquidatedThenClosed
        : life.endedBy === "settlement"
          ? W.how.settlement
          : W.how.closed;
  const most = side === "borrow" ? (life.peakDebt === 0 ? W.most.noDebt : W.most.borrow) : W.most[side];
  const L = m.loan.symbol;
  return fillNodes(
    `${how} ${life.reopened ? W.sinceReopened(most) : most}`,
    {
      market: m.label,
      ended: endedOn(on(life.to), life, life.reopened ? W.openForLastTip : W.openForTip, life.reopened && LAST_OPENING),
      liquidated: on(lastLiquidation),
      coll: life.peakCollateral != null ? said(life.peakCollateral, m.collateral.symbol) : W.unstated,
      debt: life.peakDebt != null ? said(life.peakDebt, L) : W.unstated,
      supplied: life.peakSupplied != null ? said(life.peakSupplied, L) : W.unstated,
    },
    NAME,
  );
}

const times = (e: NonNullable<LatestLife["earlier"]>) => {
  const { count, when } = earlierTimes(e);
  return `${count ?? ""}${when}`;
};

export interface LidoLendFirstViewProps {
  /** The served position, the account's sides merged. */
  p: LidoLendPositionSummary;
  /** The head read: null while it is out, undefined where it failed. */
  live: LidoLendHeadResponse | null | undefined;
  /** The position's whole history, oldest first; null where the page holds
   *  part of it. */
  rows: readonly LidoLendFlowRow[] | null;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

export function LidoLendFirstView({
  p: served,
  live: read,
  rows,
  priceAssets,
  pricesAt,
  menu,
}: LidoLendFirstViewProps) {
  const { p, live, m, side, open, life, status } = useTold(served, read, rows);
  const L = m.loan.symbol;
  const C = m.collateral.symbol;
  const { borrow: b, lend: l, vault } = p;
  const noDebt = side !== "borrow" || (b != null && BigInt(b.borrowShares) <= LIDO_DUST_SHARES);
  const figures = side !== "borrow" ? [] : noDebt ? IDLE_FIGURES : DEBT_FIGURES;
  const supplyNow = side === "lend" ? (l?.supplied?.n ?? null) : side === "vault" ? (vault?.value?.n ?? null) : null;
  const missing = rows ? W.unlisted : W.unread;
  const card = lidoLendCardSlots({
    p: {
      ...p,
      status,
      borrow: side === "borrow" ? b : null,
      lend: side === "lend" ? l : null,
      vault: side === "vault" ? vault : null,
    },
    surface: "detail",
    live,
  });
  const pos = live?.position;
  const slots = cardFirstViewSlots({
    card: overviewCard(card, side, life, m, live, figures),
    // The debt is null where the market's totals were not read.
    empty: [...(b?.collateral.n === 0 ? ["collateral"] : []), ...(noDebt ? ["debt"] : [])],
    hook: "lido-lend-first-view",
    noun: POSITION_NOUN["lido-lend"],
    heading: {
      protocol: { icon: "lido-lend", text: "Lido Lend", label: "Lido Lend", tip: W.protocolTip },
      market: { text: m.label, label: m.label, tip: W.marketTip(m.label) },
      // The wallet above names the position.
      id: null,
      menu,
    },
    glance: {
      label: W.glance,
      tip: pos?.ltv != null ? W.glanceTipLltv(factorText(m.lltv)) : W.glanceTip,
      // The LTV is null without a debt or a price.
      ...(!pos
        ? GLANCE_NOT_READ
        : glanceShare(
            BigInt(pos.collateral.raw) === BigInt(0) ? 0 : pos.ltv != null ? 1 : null,
            BigInt(pos.borrowShares) === BigInt(0) ? 0 : pos.ltv,
          )),
      mark: pos?.ltv != null ? m.lltv : null,
      ...(pos?.ltv != null
        ? { tipFigures: [{ label: MORPHO_TERMS.lltv, value: `${Math.round(m.lltv * 100)}%`, info: marketLltvProv(m) }] }
        : {}),
    },
    headlines: { open: [HEAD[side], "debt"], closed: ["peak-first", "peak-debt"] },
    noDebt,
    figures,
    besides: BESIDES,
    closedFigures: closedFigures(side, life, status, m, missing),
    outcomeLabel: W.outcome,
    liquidated: status === "liquidated",
    endedAt: (status === "liquidated" ? life?.liquidations.at(-1)?.at : life?.to) ?? undefined,
    endedSummary: () => (status === "open" ? null : endedSummary(side, life, status, m, p.lastTimestamp)),
    foot: {
      readBlock: open ? (live?.market.blockNumber ?? null) : null,
      readAt: blockTimeOf(live?.market),
      prices: {
        assets: priceAssets,
        pending: open && read === null,
        subject: POSITION_NOUN["lido-lend"],
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  if (!slots) return null;

  const notes: string[] = [];
  if (side === "borrow") {
    if (open && life) {
      const last = life.liquidations.at(-1)?.at;
      const n = life.liquidations.length;
      if (last != null)
        notes.push(
          noDebt && life.borrowingEndedInLiquidation
            ? W.endedBorrowing(formatDate(last))
            : n === 1
              ? W.liquidatedOnce(formatDate(last))
              : W.liquidatedOften(n, formatDate(last)),
        );
      const settle = life.settlements.at(-1)?.at;
      const { collateral, debt } = life.taken.settled;
      if (settle != null)
        notes.push(W.settledPart(life.settlements.length, said(collateral, C), said(debt, L), formatDate(settle)));
    }
    if (life?.badDebt) notes.push(W.badDebt(said(life.badDebt, L)));
    if (life?.earlier) notes.push(W.before(times(life.earlier)));
    if (!life && open) {
      // The rows end before it last opened, so every liquidation listed came
      // before; without them which time one belongs to is not known.
      const past = rows && lidoLendBorrowLiquidations(rows);
      if (past) notes.push(W.before(times(past)));
      else if (b?.liquidated) notes.push(W.liquidatedSome);
    }
    if (!life && !open && status !== "liquidated" && b?.liquidated) notes.push(W.borrowingLiquidatedUndated);
  } else {
    const past = rows && lidoLendBorrowLiquidations(rows);
    if (past) notes.push(W.borrowingLiquidated(times(past)));
    else if (!rows && b?.liquidated) notes.push(W.borrowingLiquidatedUndated);
  }
  if (side !== "lend" && l?.status === "open" && l.supplied) notes.push(W.alsoSupplied(said(l.supplied.n, L)));
  if (side !== "vault" && vault?.status === "open")
    notes.push(W.alsoVault(vault.value ? said(vault.value.n, L) : said(vault.shares.n, W.vaultShares)));

  const outcome =
    status === "open"
      ? null
      : {
          word: status === "liquidated" ? "Liquidated" : status === "settled" ? "Settled" : "Closed",
          tone: status === "liquidated" ? ("danger" as const) : ("muted" as const),
          tip: W.outcomeTip[status],
        };
  const amounts: Record<string, string | null> = {
    collateral: b ? said(b.collateral.n, C) : null,
    debt: b?.debt ? said(pos && pos.borrowShares === b.borrowShares ? pos.debt.n : b.debt.n, L) : null,
    supplied: l?.supplied ? said(l.supplied.n, L) : null,
    vault: vault?.value ? said(vault.value.n, L) : vault ? said(vault.shares.n, W.vaultShares) : null,
  };
  const drawn: FirstViewSlots = open
    ? {
        ...slots,
        headlines: slots.headlines.map((h) => ({
          ...h,
          said: amounts[h.hook] ?? h.said,
        })),
        figures: side === "borrow" ? slots.figures : supplyFigures(life, m, live, supplyNow, missing),
      }
    : {
        ...slots,
        outcome: slots.outcome && { ...slots.outcome, ...outcome },
        ...(life ? {} : lifeUnread(slots, slots.summary, missing)),
      };
  const fall = open && !noDebt ? fallSentence(live, m, p.account) : null;
  return (
    <FirstViewWithReceipts
      slots={{
        ...drawn,
        ...(open
          ? {
              summary: (
                <>
                  {side === "borrow" ? (
                    <FirstViewSummary slots={{ ...drawn, figures: noDebt ? [] : drawn.figures.slice(0, 1) }} />
                  ) : (
                    fillNodes(
                      side === "lend" ? W.supplied : W.inVault,
                      { market: m.label, amount: amounts[HEAD[side]] ?? W.unstated },
                      NAME,
                    )
                  )}
                  {fall && <> {fall}</>}
                </>
              ),
            }
          : {}),
        ...(notes.length > 0 ? { note: <p className="text-sm text-ink-body">{notes.join(" ")}</p> } : {}),
      }}
    />
  );
}
