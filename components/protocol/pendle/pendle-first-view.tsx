"use client";

// A Pendle position's overview: the shared first view
// (components/shared/first-view/) over what the wallet holds in one market at
// the page's block. It leads with what the holding is worth in the market's
// asset and the rate, with the maturity in the glance's place. Nothing is in
// dollars, and no profit or loss is stated: PT, YT and LP move outside the
// routers whose events Rails reads.

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { AssetAmount } from "@/components/shared/asset-amount";
import { AssetPopover } from "@/components/shared/asset-popover";
import { FirstViewWithReceipts } from "@/components/shared/first-view/card-extras";
import {
  NOT_READ,
  type FirstViewFigure,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { SyZeroApy } from "@/components/protocol/pendle/pendle-labels";
import { PendleTokenIcon } from "@/components/protocol/pendle/pendle-token-icon";
import { formatDate } from "@/lib/date";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { legTokenOf } from "@/lib/pendle/flow-timeline";
import {
  LEG_NAME,
  amountText,
  apyText,
  assetDecimals,
  assetSymbol,
  exact,
  marketName,
  maturityDate,
  maturityWords,
  symbolOf,
  units,
} from "@/lib/pendle/format";
import {
  balanceProv,
  entryApyProv,
  flowProv,
  impliedApyProv,
  lpSplitProv,
  maturityProv,
  rewardProv,
  syZeroProv,
  valueProv,
} from "@/lib/pendle/provenance";
import { pendleMarketHref } from "@/lib/pendle/routes";
import { assetValues, fixedApyWithheld, positionClosed, ptHolding, syRateZero } from "@/lib/pendle/rules";
import type { PendleLeg, PendlePosition, PendleTimelineRow } from "@/lib/pendle/types";
import { LP_SYMBOL_NOTE, PENDLE_WORDS as W, fixedApyReason } from "@/lib/pendle/words";

// check:prov reads this.
const PROV_EXEMPT = "FirstViewWithReceipts (components/shared/first-view/card-extras.tsx) mounts the receipts scope";

const LEGS: PendleLeg[] = ["pt", "yt", "lp"];
const KIND = { pt: "PT", yt: "YT", lp: "LP" } as const;

/** A figure with none says why in its place. */
const none = (why: string): Pick<FirstViewFigure, "value" | "unavailable"> => ({
  value: unavailableWords(why),
  unavailable: true,
});

/** One "a, b and c" from the parts. */
const listed = (parts: ReactNode[]): ReactNode =>
  parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && (i === parts.length - 1 ? " and " : ", ")}
      {p}
    </Fragment>
  ));

export function PendleFirstView({
  p,
  wallet,
  block,
  timestamp,
  rows,
  menu,
}: {
  p: PendlePosition;
  wallet: string;
  block: number;
  timestamp: number;
  /** The wallet's router events in this market, oldest first. */
  rows: readonly PendleTimelineRow[];
  /** The position's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}) {
  const t = p.tokens;
  const dec = assetDecimals(t);
  const asset = assetSymbol(t);
  const market = marketName(t);
  const expired = p.maturity.expired === true;
  const closed = positionClosed(p);
  // Where the SY reads 0 every value in the asset is 0, with that read as its receipt.
  const zero = syRateZero(p.marks);
  const values = assetValues(p);
  const vProv = (leg: "PT" | "YT" | "LP" | "interest" | "total") =>
    zero ? syZeroProv(leg, t, block) : valueProv(leg, t, block, p.maturity.expired);

  /** An amount in the asset; "not read" where it or the asset's decimals were not. */
  const inAsset = (
    raw: string | null | undefined,
    info: Provenance,
    as: { display?: string; iconSize?: number } = raw === "0" ? { display: "0" } : {},
  ): Pick<FirstViewFigure, "value" | "unavailable"> => {
    const v = units(raw, dec);
    return v == null
      ? none(NOT_READ)
      : {
          value: (
            <Prov info={info}>
              <AssetAmount value={v} symbol={asset} address={t.asset.address} exact={exact(raw, dec)!} {...as} />
            </Prov>
          ),
        };
  };
  /** An amount said in the summary, with no receipt of its own there. The
   *  symbol alone where its decimals were not read. */
  const plain = (raw: string, decimals: number | null, symbol: string): ReactNode => {
    const v = units(raw, decimals);
    return v == null ? (
      symbol
    ) : (
      <span data-prov-exempt="">
        {formatCompact(v)} {symbol}
      </span>
    );
  };

  const worth: FirstViewHeadline = {
    hook: "worth-now",
    label: "Worth now",
    tip: values.total
      ? `The PT, YT and LP held and the unclaimed yield, in ${asset} at the market's rates now.`
      : "Pendle's contracts did not answer for one of the balances or its rate.",
    ...inAsset(values.total, vProv("total")),
  };

  // ── the rates ──────────────────────────────────────────────────────────────
  const entry = p.apy.entry;
  const holdsPt = ptHolding(p) === "held";
  const buys = `${entry.buys === 1 ? "1 PT buy" : `weighted over ${entry.buys} PT buys`}${entry.unpriced ? `, ${entry.unpriced} with no price` : ""}`;
  const fixed =
    holdsPt && entry.ptWeighted != null && !fixedApyWithheld(entry.ptWeighted)
      ? {
          label: W.effectiveFixedApy,
          tip: `${W.effectiveFixedApyTip} The rate is what PT held to maturity earns.`,
          value: (
            <Prov info={entryApyProv(entry.buys, entry.unpriced)} value={entry.ptWeighted.toFixed(6)}>
              {apyText(entry.ptWeighted)}
            </Prov>
          ),
          under: <span className="tabular-nums">{buys}</span>,
        }
      : null;
  const fixedWhyNot: FirstViewFigure | null =
    holdsPt && !fixed
      ? {
          label: W.effectiveFixedApy,
          tip: W.effectiveFixedApyTip,
          ...none(
            entry.ptWeighted != null
              ? fixedApyReason(entry.ptWeighted)
              : entry.buys === 0
                ? "no PT bought through a router"
                : NOT_READ,
          ),
        }
      : null;
  const implied = expired
    ? null
    : {
        label: "Implied APY now",
        tip: "Pendle's docs: the market consensus of the future APY of an asset. It ends at maturity.",
        ...(zero
          ? { value: <SyZeroApy /> }
          : p.apy.current == null
            ? none(NOT_READ)
            : {
                value: (
                  <Prov info={impliedApyProv(t.market.address, block, null)} value={p.apy.current.toFixed(6)}>
                    {apyText(p.apy.current)}
                  </Prov>
                ),
              }),
      };
  const asHeadline = (hook: string, f: FirstViewFigure): FirstViewHeadline => {
    const { under, ...rest } = f;
    return { hook, ...rest, ...(under ? { below: under } : {}) };
  };
  const rate = fixed ? asHeadline("fixed-apy", fixed) : implied ? asHeadline("implied-apy", implied) : null;

  // ── what is held ───────────────────────────────────────────────────────────
  const TIP: Record<PendleLeg, string> = {
    pt: expired
      ? `Each PT now redeems for up to one ${asset}.`
      : `Each PT redeems for up to one ${asset} at maturity; before then it trades below that, which is the fixed yield.`,
    yt: expired
      ? "YT is worth nothing after maturity; its unclaimed yield stays claimable."
      : "YT earns the yield-bearing token's yield until maturity, then is worth nothing.",
    lp: expired
      ? `The pool's swaps closed at maturity; LP can still be removed. ${LP_SYMBOL_NOTE}`
      : `A share of the market's pool of PT and SY. ${LP_SYMBOL_NOTE}`,
  };
  const figureOf = (leg: PendleLeg): FirstViewFigure[] => {
    const raw = p.balances[leg];
    if (raw === "0") return [];
    const tok = legTokenOf(t, leg);
    const label = `${LEG_NAME[leg]} held`;
    if (raw == null || tok.decimals == null) return [{ label, tip: TIP[leg], ...none(NOT_READ) }];
    const value = values[leg];
    const split =
      leg === "lp" && exact(p.lpSplit.pt, t.pt.decimals) != null && exact(p.lpSplit.sy, t.sy.decimals) != null
        ? p.lpSplit
        : null;
    return [
      {
        label,
        tip: TIP[leg],
        value: (
          <span className="inline-flex items-center gap-2">
            <Prov
              info={balanceProv(KIND[leg], tok, raw, block)}
              value={exact(raw, tok.decimals) ?? raw}
              symbol={symbolOf(tok)}
            >
              {amountText(raw, tok.decimals)}
            </Prov>
            <AssetPopover symbol={symbolOf(tok)} address={tok.address}>
              <PendleTokenIcon kind={leg} tokens={t} size={20} />
            </AssetPopover>
          </span>
        ),
        under: (
          <>
            {value != null && dec != null && (
              <span className="block">
                worth{" "}
                <Prov info={vProv(KIND[leg])} value={exact(value, dec) ?? value} symbol={asset}>
                  {amountText(value, dec)}
                </Prov>{" "}
                {asset}
              </span>
            )}
            {split && (
              <span className="block" data-pendle-lp-split="">
                holds{" "}
                <Prov
                  info={lpSplitProv(block)}
                  value={`${exact(split.pt, t.pt.decimals)}|${exact(split.sy, t.sy.decimals)}`}
                >
                  {amountText(split.pt, t.pt.decimals)} PT and {amountText(split.sy, t.sy.decimals)} SY
                </Prov>
              </span>
            )}
          </>
        ),
      },
    ];
  };
  const interestRaw = zero ? values.interest : p.ytInterest.asset;
  const interest: FirstViewFigure[] =
    closed || (interestRaw === "0" && (p.balances.yt ?? "0") === "0")
      ? []
      : [
          {
            label: W.unclaimedYield,
            tip: "The yield this wallet's YT has earned and not yet claimed, after Pendle's 5% fee on YT yield.",
            ...inAsset(interestRaw, vProv("interest"), { display: amountText(interestRaw, dec), iconSize: 20 }),
          },
        ];
  const rewards = [
    ...p.rewards.yt.map((r) => ({ ...r, side: "YT" as const })),
    ...p.rewards.lp.map((r) => ({ ...r, side: "LP" as const })),
  ];
  const reward: FirstViewFigure[] = closed
    ? []
    : [
        {
          label: "Unclaimed rewards",
          tip: "Rewards the market pays to LP and YT holders, accrued and not yet claimed.",
          value:
            rewards.length === 0 ? (
              "None"
            ) : (
              <span className="flex flex-col">
                {rewards.map((r) => (
                  <span key={`${r.side}:${r.token}`}>
                    <Prov
                      info={rewardProv(r.symbol ?? "reward token", r.side, r.amount, r.decimals, block)}
                      value={exact(r.amount, r.decimals) ?? r.amount}
                      symbol={r.symbol ?? undefined}
                    >
                      {amountText(r.amount, r.decimals)}
                    </Prov>{" "}
                    {r.symbol ?? "tokens"}
                    <span className="text-xs font-normal text-rb-500"> on {r.side}</span>
                  </span>
                ))}
              </span>
            ),
        },
      ];

  // ── the maturity ───────────────────────────────────────────────────────────
  const maturity = (
    <Prov info={maturityProv(t.market.address, t.expiry, block)} value={String(t.expiry)}>
      {maturityDate(t.expiry)}
    </Prov>
  );
  const maturityTip = expired
    ? `The market matured on this day. Each PT redeems for up to one ${asset}, YT is worth nothing, and LP can still be removed.`
    : `The day the market ends. From then each PT redeems for up to one ${asset} and YT earns nothing more.`;

  // ── the summary ────────────────────────────────────────────────────────────
  const inMarket = (
    <Link
      href={pendleMarketHref(t.market.address)}
      className={INLINE_LINK}
      prefetch={false}
      data-pendle-market-link={t.market.address}
    >
      {market}
    </Link>
  );
  const held = LEGS.filter((leg) => p.balances[leg] != null && p.balances[leg] !== "0");
  const unread = LEGS.filter((leg) => p.balances[leg] == null);
  const heldWords = listed(held.map((leg) => plain(p.balances[leg]!, legTokenOf(t, leg).decimals, LEG_NAME[leg])));
  const names = (legs: PendleLeg[], last: "and" | "or"): string => {
    const xs = legs.map((leg) => LEG_NAME[leg]);
    return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${last} ${xs[xs.length - 1]}`;
  };
  const nothing = LEGS.filter((leg) => p.balances[leg] === "0");
  const toClaim = rewards.length > 0 || BigInt(p.ytInterest.sy ?? "0") > BigInt(0);
  const summary = closed ? (
    <>
      This wallet holds no PT, YT or LP in {inMarket}
      {p.ytInterest.sy == null
        ? ", and has no rewards to claim there. Its unclaimed yield was not read."
        : ", and has no yield or rewards to claim there."}{" "}
      {expired ? "The market matured on" : "The market matures on"} {maturityDate(t.expiry)}.
    </>
  ) : (
    <>
      This wallet {held.length + nothing.length > 0 ? "holds" : "has a position"}{" "}
      {held.length > 0 ? heldWords : nothing.length > 0 && `no ${names(nothing, "or")}`} in {inMarket}, Pendle&rsquo;s
      market on {symbolOf(t.yieldToken)}
      {held.length === 0 && toClaim && ", with yield or rewards left to claim"}.
      {expired && (p.balances.pt ?? "0") !== "0" && <> Each PT now redeems for up to one {asset}.</>}
      {unread.length > 0 && (
        <>
          {" "}
          Its {names(unread, "and")} {unread.length === 1 ? "balance was" : "balances were"} not read.
        </>
      )}
    </>
  );

  // ── a position left ────────────────────────────────────────────────────────
  const flow = (hook: string, label: string, raw: string | null | undefined, tip: string): FirstViewHeadline => ({
    hook,
    label,
    tip,
    ...inAsset(raw, flowProv(`${label}, in ${asset}`, p.flows.events)),
  });
  const last = rows[rows.length - 1];
  const first = rows[0];
  const eachAt = `each router event at the SY's exchange rate in its block. A move outside the routers is not in it.`;

  const slots: FirstViewSlots = {
    hook: "pendle-first-view",
    noun: POSITION_NOUN.pendle,
    heading: {
      protocol: { icon: "pendle", text: "Pendle", label: "Pendle" },
      market: {
        text: market,
        label: market,
        tip: `Pendle's market on ${symbolOf(t.yieldToken)}. It splits the token into PT, its principal, and YT, its yield, until ${maturityDate(t.expiry)}.`,
      },
      // A position is its wallet's address, which the heading above names.
      id: null,
      name: positionName({ market, noun: POSITION_NOUN.pendle, id: wallet }),
      status: closed ? { word: "Closed", tone: "muted" } : expired ? { word: "Matured", tone: "muted" } : null,
      menu,
    },
    glance: null,
    outcome: closed
      ? {
          label: "Status",
          tip: `This wallet holds no PT, YT or LP in the market and has no ${p.ytInterest.sy == null ? "rewards" : "yield or rewards"} to claim at this block.`,
          word: "Closed",
          date: last ? <>Last router event {formatDate(last.timestamp)}</> : null,
          tone: "muted",
        }
      : null,
    term: closed
      ? null
      : expired
        ? { label: "Maturity", tip: maturityTip, word: "Matured", date: maturity }
        : {
            label: "Maturity",
            tip: maturityTip,
            word: maturityDate(t.expiry),
            date: maturityWords(t.expiry, timestamp),
          },
    headlines: closed
      ? rows.length > 0
        ? [
            flow("taken-out", "Taken out", p.flows.asset?.in, `What this wallet took out, in ${asset}: ${eachAt}`),
            flow("paid-in", "Paid in", p.flows.asset?.out, `What this wallet paid in, in ${asset}: ${eachAt}`),
          ]
        : [worth]
      : [worth, ...(rate ? [rate] : [])],
    summary,
    figures: closed
      ? [
          { label: "Maturity", tip: maturityTip, value: maturity },
          ...(first ? [{ label: "First router event", value: formatDate(first.timestamp) }] : []),
          ...(implied ? [implied] : []),
        ]
      : [
          ...LEGS.flatMap(figureOf),
          ...interest,
          ...reward,
          ...(fixedWhyNot ? [fixedWhyNot] : fixed && implied ? [implied] : []),
        ],
    foot: {
      readBlock: block,
      readAt: timestamp,
      prices: {
        assets: [],
        reason: `Pendle states its rates in the market's asset, ${asset}, and in no dollars.`,
        subject: POSITION_NOUN.pendle,
      },
      counters: null,
    },
    map: null,
  };
  return <FirstViewWithReceipts slots={slots} />;
}
