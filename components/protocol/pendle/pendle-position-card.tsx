"use client";

// One Pendle market of a wallet on the shared position card (C1): the value of
// its PT, YT and LP legs and unclaimed interest in the market's asset, the
// fixed APY its PT buys locked in against the market's implied APY now, and
// the maturity. The panel states each leg, the LP's share of the pool, the
// unclaimed interest and rewards. Every figure is read at the page's block;
// the marks name their source (Pendle's oracle or RouterStatic) in their
// receipts. A market the wallet has left is a closed card.

import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import Link from "next/link";
import { Store } from "lucide-react";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardMenu,
  type PositionCardSlots,
} from "@/components/shared/position-card";
import { ListingTag } from "@/components/shared/listing-tag";
import type { PositionPanelRow } from "@/components/shared/position-card-panel";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { Prov } from "@/components/shared/provenance";
import { AssetPopover } from "@/components/shared/asset-popover";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { RevealTip } from "@/components/shared/reveal-tip";
import {
  amountText,
  apyText,
  assetDecimals,
  assetSymbol,
  exact,
  marketName,
  maturityDate,
  maturityWords,
  symbolOf,
} from "@/lib/pendle/format";
import {
  balanceProv,
  entryApyProv,
  impliedApyProv,
  lpSplitProv,
  maturityProv,
  rewardProv,
  syZeroProv,
  underlyingProv,
  valueProv,
} from "@/lib/pendle/provenance";
import { UNDERLYING_LABEL_TIP, underlyingProtocol } from "@/lib/pendle/underlying";
import type { PendlePosition, PendleTimelineRow, PendleToken } from "@/lib/pendle/types";
import { pendleMarketHref } from "@/lib/pendle/routes";
import { assetValues, fixedApyWithheld, ptHolding, syRateZero } from "@/lib/pendle/rules";
import { LP_SYMBOL_NOTE, PENDLE_WORDS as W, fixedApyReason, lpName } from "@/lib/pendle/words";

/** Whether the wallet holds nothing in the market at the block. */
export function positionClosed(p: PendlePosition): boolean {
  const zero = (v: string | null) => v == null || v === "0";
  return (
    zero(p.balances.pt) &&
    zero(p.balances.yt) &&
    zero(p.balances.lp) &&
    zero(p.ytInterest.sy) &&
    p.rewards.yt.length === 0 &&
    p.rewards.lp.length === 0
  );
}

function TokenIcon({ tok, figure }: { tok: PendleToken; figure?: string }) {
  const symbol = symbolOf(tok);
  return (
    <AssetPopover symbol={symbol} address={tok.address} figure={figure}>
      <TokenChipIcon symbol={tok.symbol ?? ""} address={tok.address} size={16} filterable={false} untitled />
    </AssetPopover>
  );
}

/** An implied APY withheld because the SY's exchangeRate() reads 0 (lib/pendle/rules.ts). */
export function SyZeroApy({ className = "" }: { className?: string }) {
  return (
    <RevealTip tip={W.syZeroTip} label={`${W.syZero}: ${W.syZeroTip}`} focusable wrap className="focus-ring rounded-sm">
      <span className={`font-normal text-rb-500 ${className}`} data-pendle-sy-zero="">
        — <span className="tip-underline text-[11px]">{W.syZero}</span>
      </span>
    </RevealTip>
  );
}

/** The underlying protocol's Rails label, marked as one. */
export function UnderlyingLabel({ p }: { p: Pick<PendlePosition, "tokens"> }) {
  const label = underlyingProtocol(p.tokens.yieldToken.address);
  if (!label) return null;
  return (
    <RevealTip tip={UNDERLYING_LABEL_TIP} label={UNDERLYING_LABEL_TIP}>
      <span
        className="inline-flex items-center gap-1 rounded-full border border-rb-300 px-2 py-0.5 text-[11px] text-rb-500 dark:border-rb-700"
        data-pendle-underlying={label}
      >
        <Prov info={underlyingProv(label, p.tokens.yieldToken)} value={label}>
          {label}
        </Prov>
        <span className="text-rb-400">· Rails label</span>
      </span>
    </RevealTip>
  );
}

export function PendlePositionCard({
  p,
  wallet,
  block,
  timestamp,
  rows,
}: {
  p: PendlePosition;
  wallet: string;
  block: number;
  timestamp: number;
  /** The wallet's router events in this market, oldest first. */
  rows: PendleTimelineRow[];
}) {
  const t = p.tokens;
  const dec = assetDecimals(t);
  const asset = assetSymbol(t);
  const expired = p.maturity.expired === true;
  const closed = positionClosed(p);
  const lpToken: PendleToken = { ...t.market, symbol: lpName(t) };

  const assetFig = (raw: string | null, prov: Parameters<typeof Prov>[0]["info"]) =>
    raw == null ? null : (
      <Prov info={prov} value={exact(raw, dec) ?? raw} symbol={asset}>
        {amountText(raw, dec)}
      </Prov>
    );

  // Where the SY reads 0 every value in the asset is 0, with that read as its receipt.
  const zero = syRateZero(p.marks);
  const values = assetValues(p);
  const vProv = (leg: "PT" | "YT" | "LP" | "interest" | "total") =>
    zero ? syZeroProv(leg, t, block) : valueProv(leg, t, block, p.maturity.expired);
  const total = values.total;
  const entry = p.apy.entry;
  // A fixed rate is the yield of holding PT (rails-ops ui-jobs 654): none is
  // shown where the wallet holds no PT at the block.
  const holding = ptHolding(p);
  const holdsPt = holding === "held";
  const heads: PositionCardHead[] = [
    {
      id: "value",
      label: "Value",
      labelTip: `The PT, YT and LP legs and the unclaimed yield at their marks, in ${asset}.`,
      value: assetFig(total, vProv("total")),
      assets: <TokenIcon tok={t.asset} figure={total ? `${amountText(total, dec)} ${asset}` : undefined} />,
      sub: `in ${asset}`,
    },
    {
      id: "entry-apy",
      label: W.effectiveFixedApy,
      labelTip: W.effectiveFixedApyTip,
      value:
        entry.ptWeighted == null || !holdsPt ? null : fixedApyWithheld(entry.ptWeighted) ? (
          `— ${fixedApyReason(entry.ptWeighted)}`
        ) : (
          <Prov info={entryApyProv(entry.buys, entry.unpriced)} value={entry.ptWeighted.toFixed(6)}>
            {apyText(entry.ptWeighted)}
          </Prov>
        ),
      sub:
        holding === "none"
          ? W.noPtHeld
          : holding === "unread"
            ? undefined
            : entry.buys === 0
              ? "no PT bought through a router"
              : `${entry.buys === 1 ? "1 PT buy" : `weighted over ${entry.buys} PT buys`}${entry.unpriced ? `, ${entry.unpriced} unpriced` : ""}`,
    },
    {
      id: "implied-apy",
      label: "Implied APY now",
      labelTip: "Pendle's docs: the market consensus of the future APY of an asset. It ends at maturity.",
      value: zero ? (
        <SyZeroApy />
      ) : p.apy.current == null ? (
        expired ? (
          "Matured"
        ) : null
      ) : (
        <Prov info={impliedApyProv(t.market.address, block, null)} value={p.apy.current.toFixed(6)}>
          {apyText(p.apy.current)}
        </Prov>
      ),
      sub: expired ? "swaps closed at maturity" : "the market's rate",
    },
    {
      id: "maturity",
      label: "Maturity",
      value: (
        <Prov info={maturityProv(t.market.address, t.expiry, block)} value={String(t.expiry)}>
          {maturityDate(t.expiry)}
        </Prov>
      ),
      sub: maturityWords(t.expiry, timestamp),
    },
  ];

  const legRow = (
    id: "pt" | "yt" | "lp",
    label: string,
    tok: PendleToken,
    raw: string | null,
    valueRaw: string | null,
    leg: "PT" | "YT" | "LP",
    tip: string,
  ): PositionPanelRow => ({
    id,
    label,
    value:
      raw == null ? (
        "–"
      ) : (
        <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
          <PanelFigure>
            <Prov
              info={balanceProv(leg, tok, raw, block)}
              value={exact(raw, tok.decimals) ?? raw}
              symbol={symbolOf(tok)}
            >
              {amountText(raw, tok.decimals)}
            </Prov>
          </PanelFigure>
          {valueRaw != null && raw !== "0" && (
            <span>
              worth <PanelFigure>{assetFig(valueRaw, vProv(leg))}</PanelFigure> {asset}
            </span>
          )}
        </span>
      ),
    tip,
  });

  const rewards = [
    ...p.rewards.yt.map((r) => ({ ...r, side: "YT" as const })),
    ...p.rewards.lp.map((r) => ({ ...r, side: "LP" as const })),
  ];

  // "Up to one" and "swaps closed": the chain reads behind them are cited in
  // lib/pendle/product.tsx above TIP.
  const left: PositionPanelRow[] = [
    legRow(
      "pt",
      "PT",
      t.pt,
      p.balances.pt,
      values.pt,
      "PT",
      expired
        ? `Each PT now redeems for up to one ${asset}.`
        : `Each PT redeems for up to one ${asset} at maturity; before then it trades below that, which is the fixed yield.`,
    ),
    legRow(
      "yt",
      "YT",
      t.yt,
      p.balances.yt,
      values.yt,
      "YT",
      expired
        ? "YT is worth nothing after maturity; its unclaimed yield stays claimable."
        : "YT earns the yield-bearing token's yield until maturity, then is worth nothing.",
    ),
    legRow(
      "lp",
      "LP",
      lpToken,
      p.balances.lp,
      values.lp,
      "LP",
      expired
        ? `The pool's swaps closed at maturity; LP can still be removed. ${LP_SYMBOL_NOTE}`
        : `A share of the market's pool of PT and SY. ${LP_SYMBOL_NOTE}`,
    ),
  ];
  const right: PositionPanelRow[] = [];
  if (p.balances.lp && p.balances.lp !== "0" && p.lpSplit.pt != null && p.lpSplit.sy != null)
    right.push({
      id: "lp-split",
      label: "LP holds",
      value: (
        <Prov
          info={lpSplitProv(block)}
          value={`${exact(p.lpSplit.pt, t.pt.decimals)}|${exact(p.lpSplit.sy, t.sy.decimals)}`}
        >
          <PanelFigure>{amountText(p.lpSplit.pt, t.pt.decimals)}</PanelFigure> PT and{" "}
          <PanelFigure>{amountText(p.lpSplit.sy, t.sy.decimals)}</PanelFigure> SY
        </Prov>
      ),
      tip: "The pool's PT and SY in proportion to this wallet's LP.",
    });
  right.push({
    id: "interest",
    label: W.unclaimedYield,
    value:
      (zero ? values.interest : p.ytInterest.asset) == null ? (
        "–"
      ) : (
        <span>
          <PanelFigure>{assetFig(zero ? values.interest : p.ytInterest.asset, vProv("interest"))}</PanelFigure> {asset}
        </span>
      ),
    tip: "The yield this wallet's YT has earned and not yet claimed, after Pendle's 5% fee on YT yield.",
  });
  right.push({
    id: "rewards",
    label: "Unclaimed rewards",
    value:
      rewards.length === 0 ? (
        "none"
      ) : (
        <span className="inline-flex flex-col gap-0.5">
          {rewards.map((r) => (
            <span key={`${r.side}:${r.token}`}>
              <PanelFigure>
                <Prov
                  info={rewardProv(r.symbol ?? "reward token", r.side, r.amount, r.decimals, block)}
                  value={exact(r.amount, r.decimals) ?? r.amount}
                  symbol={r.symbol ?? undefined}
                >
                  {amountText(r.amount, r.decimals)}
                </Prov>
              </PanelFigure>{" "}
              {r.symbol ?? "tokens"} on {r.side}
            </span>
          ))}
        </span>
      ),
    tip: "Rewards the market pays to LP and YT holders, accrued and not yet claimed.",
  });

  const first = rows[0];
  const last = rows[rows.length - 1];

  const explanation = (
    <div className="space-y-2 text-sm leading-relaxed" data-pendle-explanation="">
      <p>
        This market splits {symbolOf(t.yieldToken)} into a principal token (PT) and a yield token (YT), and pools PT
        with SY, Pendle&rsquo;s wrapper of {symbolOf(t.yieldToken)}, for trading. It matures on {maturityDate(t.expiry)}
        .
      </p>
      {expired ? (
        <p>
          The market has matured: each PT redeems for up to one {asset}, YT is worth nothing and keeps any unclaimed
          yield, swaps are closed, and LP can still be removed.
        </p>
      ) : (
        <p>
          Before maturity PT trades below one {asset}; the gap is the fixed yield a buyer locks in. YT collects the
          yield until maturity. {W.lpEarns}
        </p>
      )}
      {zero ? (
        <p data-pendle-sy-zero-note="">
          Every figure is read at block {block.toLocaleString("en-US")}. The SY&rsquo;s exchangeRate() reads 0 there, so
          each leg and the unclaimed yield are worth 0 {asset}.
        </p>
      ) : (
        <p>
          Every figure is read at block {block.toLocaleString("en-US")}. The legs are valued at{" "}
          {p.marks.source === "oracle-twap"
            ? `Pendle's oracle, a ${p.marks.twapSeconds / 60}-minute average`
            : p.marks.source === "routerstatic-spot"
              ? "RouterStatic's spot rate, since Pendle's oracle does not yet hold enough observations on this market"
              : "no mark, because neither the oracle nor RouterStatic answered"}
          , in SY, then in {asset} at the SY&rsquo;s exchange rate.
        </p>
      )}
      {entry.buys > 0 && entry.ptWeighted != null && holdsPt && (
        <p>
          This wallet bought {amountText(entry.ptBought, t.pt.decimals)} PT through Pendle&rsquo;s routers for{" "}
          {amountText(entry.assetPaid, dec)} {asset}
          {!fixedApyWithheld(entry.ptWeighted)
            ? `, an Effective Fixed APY of ${apyText(entry.ptWeighted)}`
            : entry.ptWeighted > 0
              ? `, an Effective Fixed APY ${fixedApyReason(entry.ptWeighted)}`
              : ", amounts that give no Effective Fixed APY"}
          {p.apy.current != null && !zero ? `; the market prices PT at ${apyText(p.apy.current)} now` : ""}.
        </p>
      )}
    </div>
  );

  const menu: PositionCardMenu = {
    leading: () => (
      <ToolsMenuItem
        icon={<Store size={16} />}
        title="Open the market"
        subtitle={marketName(t)}
        href={pendleMarketHref(t.market.address)}
        item="pendle-market"
      />
    ),
    exports: { off: "No exports on this card yet.", standard: "S57" },
  };

  // The market as the tag, linked to its page; the underlying's label after it.
  const tag = (
    <ListingTag
      market={
        <Link
          href={pendleMarketHref(t.market.address)}
          className="hover:underline"
          data-pendle-market-link={t.market.address}
        >
          {marketName(t)}
        </Link>
      }
    />
  );
  const identity = <UnderlyingLabel p={p} />;

  const counters = { lastActivityAt: last?.timestamp ?? null, eventCount: rows.length, eventCountNoun: "router event" };
  // The position's name: the market and the wallet (lib/shared/position-name.ts).
  const name = positionName({ market: marketName(t), noun: POSITION_NOUN.pendle, id: wallet });

  const slots: PositionCardSlots = closed
    ? {
        surface: "detail",
        status: { word: expired ? "Matured" : "Closed", tone: "muted" },
        identity,
        tag,
        heads: [heads[1], heads[3]],
        outcome: {
          word: "Closed",
          dates: [
            ...(first ? [{ label: "First router event", at: first.timestamp }] : []),
            ...(last ? [{ label: "Last router event", at: last.timestamp }] : []),
          ],
          tip: "This wallet holds no PT, YT or LP in the market and has no yield or rewards to claim at this block.",
        },
        counters,
        name,
        heading: "position explanation",
        explainer: { body: explanation },
        learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
        menu,
        readStatus: { off: "The page makes one read, with no live read after it.", standard: "S53" },
      }
    : {
        surface: "detail",
        status: expired
          ? {
              word: "Matured",
              tone: "muted",
              tip: `PT redeems for up to one ${asset}; YT is worth nothing; LP can be removed.`,
            }
          : null,
        identity,
        tag,
        heads,
        counters,
        name,
        heading: "position explanation",
        explainer: { body: explanation },
        learnMore: { off: "No learn-more modal is written for this card yet.", standard: "S52" },
        menu,
        readStatus: { off: "The page makes one read, with no live read after it.", standard: "S53" },
        panel: [left, right],
      };
  return (
    <div data-pendle-position={t.market.address}>
      <PositionCard slots={slots} />
    </div>
  );
}
