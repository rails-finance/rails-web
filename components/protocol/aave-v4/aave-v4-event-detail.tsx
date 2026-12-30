"use client";

import { V4_EVENT_NOTES } from "@/lib/aave-v4/receipt-notes";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import Link from "next/link";
import { shownUsd } from "@/lib/shared/shown-usd";
import { v4Apy } from "@/lib/aave-v4/rates";
import type { EventCellSpec } from "@/components/shared/event-cells";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import type { EventPriceChip } from "@/components/shared/event-price-row";
import type { AaveV4Context, AaveV4PriceSource } from "@/lib/shared/types/protocols/aave-v4";
import type { AaveV4SnapshotItem } from "@/lib/shared/types/event-shape";
import { NO_PRICE_HINT, UNPRICED_DUST_TOKENS, noPriceRatioProv } from "@/lib/aave-v4/unpriced";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { usePreferences } from "@/lib/shared/preferences-context";
import { formatRatio, ratioLabel, ratioColorClass } from "@/lib/shared/ratio-format";
import { StatSubline } from "@/components/shared/state-transition";
import { hfLabelV4, fmtV4Amount } from "@/lib/aave-v4/format";
import { PositionRow } from "@/components/shared/position-row";
import { useTimelineDisplay } from "@/components/shared/timeline-display-context";
import { movedRow, rowName } from "@/lib/aave-v4/hub-rows";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { borrowRatesByDebt } from "@/lib/aave-v4/borrow-rate";
import { Prov, type Provenance, type ProvInput } from "@/components/shared/provenance";
import {
  healthFactorAtBlockProv,
  heldDebtRateProv,
  snapshotProv,
  chainBalanceProv,
  type AaveV4PremiumAt,
  interestSincePreviousProv,
  deltaProv,
  isOnChainPriceSource,
  pricePillProv,
  usdProv,
  type EventProvDetail,
} from "@/lib/aave-v4/position-provenance";
import { ExactTip } from "@/components/shared/amount-text";
import {
  useHealthFactorAround,
  hfOf,
  premiumAt,
  type HealthFactorAround,
} from "@/lib/aave-v4/use-health-factor-around";
import type { EventSheet } from "@/components/shared/event-sheet";
import { NO_FIGURE } from "@/lib/shared/flows-sum";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { BALANCE_WHY, aaveV4PositionOwner, OTHER_POSITION_WHY } from "@/lib/aave-v4/other-owner";
import { slugifySpoke } from "@/lib/aave-v4/spoke-meta";
import { aaveV4Label } from "@/lib/aave-v4/event-label";
import { aaveV4Sheet, ltvInputs } from "./aave-v4-event-sheet";

const SNAPSHOT_USD_PROV = usdProv("The after-balance", {
  words: V4_EVENT_NOTES.heldUsd,
  amountLabel: "balance after event",
  amountKind: "chain",
  amountNote: "event snapshot",
  priceNote: "historic price at this block",
});
const ratioProv = (inputs: ProvInput[]): Provenance => ({
  kind: "derived",
  words: V4_EVENT_NOTES.ratio,
  summary: "Collateral-to-debt ratio at this event. The snapshot collateral USD divided by the snapshot debt USD.",
  via: "collateral USD ÷ debt USD",
  formula: "Σ(collateral × price) ÷ Σ(debt × price)",
  inputs,
});

/** A price chip's tip: the feed and the block its row was read at. The ≈
 *  prefix on stablecoin sources distinguishes pinned-$1 from market. */
function pricePillTitle(symbol: string, source: AaveV4PriceSource, block?: number, eventBlock?: number): string {
  const sourceLabel =
    source === "chainlink"
      ? "Chainlink feed"
      : source === "chainlink-eth-derived"
        ? "Chainlink asset/ETH × Chainlink ETH/USD"
        : source === "iaave-oracle"
          ? "IAaveOracle"
          : source === "pendle-twap"
            ? "Pendle TWAP × USD feed"
            : source === "stablecoin"
              ? "stablecoin, pinned to $1"
              : "approximation";
  return block != null && eventBlock != null && block !== eventBlock
    ? `${aaveV4DisplaySymbol(symbol)} price from the feed's row at block ${block.toLocaleString("en-US")}, ${(eventBlock - block).toLocaleString("en-US")} blocks before this event (${sourceLabel})`
    : `${aaveV4DisplaySymbol(symbol)} price at this event's block${block != null ? ` ${block.toLocaleString("en-US")}` : ""} (${sourceLabel})`;
}

/** A single held-debt asset's borrow APY — `4.35% [icon] USDC`. Mirrors the
 *  Debt card's `PositionRow` grammar so a multi-debt position reads its rates
 *  the same way it reads its balances: one labelled row per asset. */
function BorrowRateRow({
  symbol,
  name,
  apr,
  coord,
}: {
  symbol: string;
  name: string;
  apr: string;
  coord: EventProvDetail;
}) {
  const { showTickerLabels } = useTimelineDisplay();
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className="font-semibold">
        <Prov
          info={heldDebtRateProv(
            { ...coord, asset: name === aaveV4DisplaySymbol(symbol) ? symbol : name },
            parseFloat(apr),
          )}
          icon={<TokenChipIcon symbol={symbol} size={16} />}
        >
          {(v4Apy(parseFloat(apr)) * 100).toFixed(2)}%
        </Prov>
      </span>
      {showTickerLabels && <span className="text-xs">{name}</span>}
    </span>
  );
}

export interface AaveV4EventDetailProps {
  ctx: AaveV4Context;
  txHash: string;
  blockNumber?: number;
  wallet: string;
  /** The borrow rate (decimal) the previous event on this spoke recorded for
   *  this event's asset: the Borrow Rate cell is changed where it moved. */
  previousRate?: number;
  /** The previous event on this spoke: the sheet's carry layer reads its
   *  snapshot. */
  previous?: AaveV4Context;
  /** That event's block, which its snapshot's prices stand at. */
  previousBlock?: number;
  /** The assets the position once owed on this spoke and owes none of after
   *  this event. */
  repaid?: string[];
  /** The moved reserve's contract, from the event's flows. */
  address?: string;
  /** Whether the card has opened (or its group's sheet is shown): the health
   *  factor is read from then on, so a closed row asks for nothing. */
  active: boolean;
}

/** Render a single position row — with before→after if this asset changed,
 *  static otherwise. When a per-unit USD price is supplied (the event's
 *  primary asset), the dollar value of the AFTER balance shows as a small
 *  bordered chip between the number and the icon — mirrors Liquity V2's
 *  CollateralMetric pattern (`3.0321 [ $7,062 ] ◊`). The line itself is the
 *  shared PositionRow; this adapter supplies V4's receipts. */
function V4PositionRow({
  symbol,
  name,
  amount,
  before,
  isChanged,
  priceUsd,
  coord,
  side,
  rawBefore,
  rawAfter,
  chain,
  interest,
}: {
  symbol: string;
  /** The token, with its hub where the side holds it on more than one. */
  name: string;
  amount: string;
  before?: string;
  isChanged: boolean;
  priceUsd?: number;
  coord: EventProvDetail;
  /** Which leg's log roster replays this balance — narrows the receipt prose. */
  side: "supply" | "debt";
  /** Raw integer sums behind the changed row's before/after (ctx.raw.*) —
   *  shown on the receipt's via line. Only the changed row has them. */
  rawBefore?: string | null;
  rawAfter?: string | null;
  /** The changed row's balances are chain figures (ctx.balanceBasis): the
   *  shares and hub state behind them ride the receipt. */
  chain?: {
    sharesBefore?: string;
    sharesAfter?: string;
    a?: string;
    b?: string;
    /** The position's premium either side of the block (debt rows). */
    premiumBefore?: AaveV4PremiumAt;
    premiumAfter?: AaveV4PremiumAt;
  };
  /** Interest since the position's previous event on this reserve. */
  interest?: string;
}) {
  // "Balance after" is a running balance, not a single log field — so it gets
  // snapshotProv (replayed-balance framing), scoped to this row's reserve + leg.
  // The delta is chain-derived arithmetic over the two replayed balances, so it
  // is Prov-wrapped (deltaProv) like them.
  const afterN = parseFloat(amount) || 0;
  const afterUsd = priceUsd != null && afterN > 0 ? afterN * priceUsd : undefined;
  const detail = { ...coord, asset: name === aaveV4DisplaySymbol(symbol) ? symbol : name };
  const row = (
    <PositionRow
      symbol={symbol}
      ticker={name}
      amount={amount}
      before={before}
      isChanged={isChanged}
      afterProv={
        chain
          ? chainBalanceProv(
              "Balance after this event",
              detail,
              side,
              "after",
              { value: rawAfter, shares: chain.sharesAfter, a: chain.a, b: chain.b },
              chain.premiumAfter,
            )
          : snapshotProv("Balance after this event", { ...detail, raw: rawAfter }, side, "after")
      }
      beforeProv={
        chain
          ? chainBalanceProv(
              "Balance before this event",
              detail,
              side,
              "before",
              { value: rawBefore, shares: chain.sharesBefore, a: chain.a, b: chain.b },
              chain.premiumBefore,
            )
          : snapshotProv("Balance before this event", { ...detail, raw: rawBefore }, side, "before")
      }
      deltaProv={deltaProv(detail, side, { before: before ?? "0", after: amount })}
      usd={afterUsd != null ? { value: afterUsd, prov: SNAPSHOT_USD_PROV } : undefined}
      formatAmount={fmtV4Amount}
    />
  );
  if (!interest) return row;
  return (
    <div className="flex flex-col">
      {row}
      <StatSubline>
        Interest since previous event:{" "}
        <Prov
          info={interestSincePreviousProv(detail, side, { interest, before })}
          value={interest}
          symbol={aaveV4DisplaySymbol(symbol)}
        >
          <ExactTip text={fmtV4Amount(interest)} exact={interest} symbol={aaveV4DisplaySymbol(symbol)} />
        </Prov>{" "}
        {aaveV4DisplaySymbol(symbol)}
      </StatSubline>
    </div>
  );
}

/** The card's cells and the price row's chips (ui-jobs 309): Collateral and
 *  Debt with a line per reserve, the ratio, the health factor either side and
 *  the borrow rate; one price per asset in the snapshot. */
export function useAaveV4Cells({
  ctx,
  txHash,
  blockNumber,
  wallet,
  previousRate,
  previous,
  previousBlock,
  repaid,
  address,
  active,
}: AaveV4EventDetailProps): {
  cells: EventCellSpec[];
  prices: EventPriceChip[];
  sheet: EventSheet | null | undefined;
} {
  const { prefs } = usePreferences();
  const ratioMode = prefs.ratioMode;
  // Concrete coordinates threaded into each row's balance / rate provenance.
  const coord: EventProvDetail = {
    spokeName: ctx.spokeName,
    spokeAddress: ctx.spokeAddress,
    txHash,
    blockNumber,
  };
  // `token` stays the raw on-chain symbol — it threads through `allSupplies`
  // / `allDebts` rows whose `symbol` field is the chip's icon-lookup key.
  const token = ctx.reserveSymbol ?? "???";
  const isLiq = ctx.eventType === "liquidation";
  const isToggle = ctx.eventType === "collateral_toggle";
  // Every event that moves a balance shows the health factor either side of it,
  // read from the spoke once the card opens; a collateral toggle moves none.
  // Until then the read stands as loading, so the opened grid holds its place.
  const positionOwner = aaveV4PositionOwner(ctx, wallet);
  const deployment = useAaveV4Deployment();
  const unseen = useUnseenDebt();
  const hfRead = useHealthFactorAround(
    !isToggle && active,
    ctx.spokeAddress,
    positionOwner,
    blockNumber,
    ctx.reserveSymbol,
    ctx.reserveId,
  );
  const hfAround: HealthFactorAround = !positionOwner
    ? { status: "miss" }
    : !isToggle && !active
      ? { status: "loading" }
      : hfRead;

  const isSupplySide = ctx.eventType === "supply" || ctx.eventType === "withdraw";
  const isDebtSide = ctx.eventType === "borrow" || ctx.eventType === "repay";
  // A position swap's received leg (lib/aave-v4/swaps.ts): its row is a
  // changed row too, read from its own balances.
  const received = ctx.swap?.received.context?.data as AaveV4Context | undefined;
  const recSupply =
    received && (received.eventType === "supply" || received.eventType === "withdraw") ? received : undefined;
  const recDebt =
    received && (received.eventType === "borrow" || received.eventType === "repay") ? received : undefined;
  const supplyBeforeVal = parseFloat(ctx.supplyBefore ?? "0");
  const supplyAfterVal = parseFloat(ctx.supplyAfter ?? "0");
  const debtBeforeVal = parseFloat(ctx.debtBefore ?? "0");
  const debtAfterVal = parseFloat(ctx.debtAfter ?? "0");
  const hasOldSupply = supplyBeforeVal > 0.0001 || supplyAfterVal > 0.0001;
  const hasOldDebt = debtBeforeVal > 0.0001 || debtAfterVal > 0.0001;
  const baseSupplies = ctx.allSupplies?.length
    ? ctx.allSupplies
    : (isSupplySide || isLiq) && hasOldSupply
      ? [
          {
            symbol: isLiq ? (ctx.collateralSymbol ?? token) : token,
            hub: isLiq ? undefined : ctx.hub,
            amount: ctx.supplyAfter ?? "0",
          },
        ]
      : [];
  const baseDebts = ctx.allDebts?.length
    ? ctx.allDebts
    : (isDebtSide || isLiq) && hasOldDebt
      ? [{ symbol: token, hub: ctx.hub, amount: ctx.debtAfter ?? "0" }]
      : [];

  // Each side's rows by token and hub (lib/aave-v4/hub-rows.ts): the reserves
  // the event moved, and one it emptied kept at zero.
  const sideRows = (base: AaveV4SnapshotItem[], side: "supply" | "debt") => {
    const rows = [...base];
    const legAt = new Map<number, AaveV4Context>();
    const own = isLiq || (side === "supply" ? isSupplySide : isDebtSide) ? ctx : undefined;
    for (const c of [own, side === "supply" ? recSupply : recDebt]) {
      if (!c) continue;
      const seized = c === ctx && isLiq && side === "supply";
      const symbol = seized ? ctx.collateralSymbol : c.reserveSymbol;
      const [before, after] = side === "supply" ? [c.supplyBefore, c.supplyAfter] : [c.debtBefore, c.debtAfter];
      if (!symbol) continue;
      const hub = seized ? undefined : c.hub;
      const i = movedRow(rows, { symbol, hub, after }, new Set(legAt.keys()));
      if (i >= 0) legAt.set(i, c);
      else if (parseFloat(after ?? "0") <= 0.0001 && parseFloat(before ?? "0") > 0.0001)
        legAt.set(rows.push({ symbol, hub, amount: after ?? "0" }) - 1, c);
    }
    return { rows, legAt };
  };
  const { rows: supplies, legAt: supplyLegs } = sideRows(baseSupplies, "supply");
  const { rows: debts, legAt: debtLegs } = sideRows(baseDebts, "debt");
  const hasSupplies = supplies.length > 0;
  const hasDebts = debts.length > 0;

  // The event's primary price (`ctx.price`, or liquidation's `collateralPrice`
  // / `debtPrice`) for the changed asset — the fallback the rows and the
  // footer pills use when a row's own historic price is absent.
  // Only an on-chain stored price counts (ui-jobs 743): a DefiLlama or $1-face
  // price stored with the row is no price.
  const onChain = <T extends { source: AaveV4PriceSource } | null | undefined>(p: T): T | undefined =>
    p && p.source !== "defillama" && p.source !== "stablecoin" ? p : undefined;
  const rowPrice = (sym: string): { usd: number; source: AaveV4PriceSource; block?: number } | undefined => {
    if (isLiq) {
      if (sym === ctx.collateralSymbol) return onChain(ctx.collateralPrice);
      if (sym === token) return onChain(ctx.debtPrice);
      return undefined;
    }
    return sym === ctx.reserveSymbol ? onChain(ctx.price) : undefined;
  };

  // RULE: Rails never invents a price (lib/aave-v4/unpriced.ts). The ratio
  // values each leg at the price the row above it shows — the row's own
  // on-chain stored price, else the event's — and a leg neither covers is
  // named, and the ratio is absent (ui-jobs 743).
  const sumLegs = (rows: AaveV4SnapshotItem[]) => {
    let usd = 0;
    const excluded: string[] = [];
    for (const r of rows) {
      const amt = parseFloat(r.amount);
      if (!(amt > 0)) continue;
      // The row's stored on-chain price, else the event's; nothing off chain (ui-jobs 743).
      const price = onChain(r.price)?.usd ?? rowPrice(r.symbol)?.usd ?? null;
      if (price != null) usd += shownUsd(amt, price);
      else if (amt > UNPRICED_DUST_TOKENS) excluded.push(r.symbol);
    }
    return { usd, excluded };
  };
  const supplySum = sumLegs(supplies);
  const debtSum = sumLegs(debts);
  const collRatio = debtSum.usd > 0 ? supplySum.usd / debtSum.usd : 0;
  // A side with any holding that has no price has no dollar figure (no
  // partial totals, ui-jobs 743), so the ratio is absent and the card says so.
  const collateralAbsent = supplySum.excluded.length > 0;
  const debtAbsent = debtSum.excluded.length > 0;
  const ratioAbsent = collateralAbsent || debtAbsent;
  const showRatio = !ctx.otherPosition && hasSupplies && hasDebts && (ratioAbsent || debtSum.usd > 0.01);

  // Footer price pills — one per distinct asset in the snapshot (collateral +
  // debt). Prefer each row's historic price; fall back to the event's primary
  // price so the changed asset still shows when its per-row price is absent.
  const pricePills: { symbol: string; usd: number; source: AaveV4PriceSource; block?: number }[] = [];
  const seenPill = new Set<string>();
  for (const row of [...supplies, ...debts]) {
    if (seenPill.has(row.symbol)) continue;
    const p = onChain(row.price) ?? rowPrice(row.symbol);
    if (p && p.usd > 0) {
      pricePills.push({ symbol: row.symbol, usd: p.usd, source: p.source, block: p.block });
      seenPill.add(row.symbol);
    }
  }

  const cells: EventCellSpec[] = [];
  // A collateral toggle moves no balance: its one figure is whether the
  // reserve counts as collateral.
  if (isToggle)
    cells.push({
      kind: "stat",
      key: "toggle",
      label: "Used as collateral",
      changed: true,
      value: {
        before: { text: ctx.enabled ? "No" : "Yes" },
        after: { text: ctx.enabled ? "Yes" : "No" },
        afterClass: ctx.enabled ? "text-green-400" : undefined,
      },
    });
  // On another account's position a side has the moved reserve alone, and its
  // label names it. A switch moves none, and balances not read there are left
  // out (lib/aave-v4/other-owner.ts): either way the side reads "—".
  const sideLabel = (word: string, rows: AaveV4SnapshotItem[]) =>
    ctx.otherPosition ? `${word} in ${[...new Set(rows.map((r) => rowName(rows, r)))].join(" and ")}` : word;
  const unstated = (key: string, word: string, moved: string | undefined) => {
    const label = moved ? `${word} in ${aaveV4DisplaySymbol(moved)}` : word;
    cells.push({
      kind: "stat",
      key,
      label,
      changed: moved != null,
      value: {
        after: {
          text: NO_FIGURE,
          info: { kind: "derived", summary: `${label}. ${moved ? BALANCE_WHY : OTHER_POSITION_WHY}` },
        },
      },
    });
  };
  // The asset a side moved whose balances are left out.
  const supplyLeg = isSupplySide || isLiq ? ctx : recSupply;
  const debtLeg = isDebtSide || isLiq ? ctx : recDebt;
  const supplyLeftOut =
    supplyLeg?.supplyAfter == null ? (isLiq ? ctx.collateralSymbol : supplyLeg?.reserveSymbol) : undefined;
  const debtLeftOut = debtLeg?.debtAfter == null ? debtLeg?.reserveSymbol : undefined;
  if (ctx.otherPosition && !hasSupplies && (isToggle || supplyLeftOut))
    unstated("collateral", "Collateral", supplyLeftOut);
  if (hasSupplies) {
    cells.push({
      kind: "stat",
      key: "collateral",
      label: sideLabel("Collateral", supplies),
      changed: supplyLeg != null,
      value: {
        lines: supplies.map((s, i) => {
          // The changed asset is the supply side's primary asset for
          // supply/withdraw, or the collateral asset for liquidations, or a
          // swap's received supply.
          const leg = supplyLegs.get(i) ?? ctx;
          const isThisChanged = supplyLegs.has(i);
          // Prefer the per-row price (server enriches every snapshot item with
          // its historic USD price). Fall back to the event's primary price on
          // the changed row so older clients / payloads without per-row prices
          // still render.
          const priceUsd =
            onChain(s.price)?.usd ??
            (!isThisChanged ? undefined : isLiq ? onChain(ctx.collateralPrice)?.usd : onChain(leg.price)?.usd);
          return (
            <V4PositionRow
              key={`${s.symbol}-${i}`}
              symbol={s.symbol}
              name={rowName(supplies, s)}
              amount={s.amount}
              before={isThisChanged ? leg.supplyBefore : undefined}
              isChanged={isThisChanged}
              priceUsd={priceUsd}
              coord={coord}
              side="supply"
              rawBefore={isThisChanged ? leg.raw?.supplyBefore : undefined}
              rawAfter={isThisChanged ? leg.raw?.supplyAfter : undefined}
              chain={
                isThisChanged && leg.balanceBasis === "chain"
                  ? {
                      sharesBefore: leg.raw?.supplySharesBefore,
                      sharesAfter: leg.raw?.supplySharesAfter,
                      a: leg.raw?.hubAddedAssets,
                      b: leg.raw?.hubAddedShares,
                    }
                  : undefined
              }
              interest={isThisChanged ? leg.supplyInterestSincePrevious : undefined}
            />
          );
        }),
      },
    });
  }
  if (ctx.otherPosition && !hasDebts && (isToggle || debtLeftOut)) unstated("debt", "Debt", debtLeftOut);
  if (hasDebts) {
    cells.push({
      kind: "stat",
      key: "debt",
      label: sideLabel("Debt", debts),
      changed: debtLeg != null,
      value: {
        lines: debts.map((d, i) => {
          const leg = debtLegs.get(i) ?? ctx;
          const isThisChanged = debtLegs.has(i);
          const priceUsd =
            onChain(d.price)?.usd ??
            (!isThisChanged ? undefined : isLiq ? onChain(ctx.debtPrice)?.usd : onChain(leg.price)?.usd);
          return (
            <V4PositionRow
              key={`${d.symbol}-${i}`}
              symbol={d.symbol}
              name={rowName(debts, d)}
              amount={d.amount}
              before={isThisChanged ? leg.debtBefore : undefined}
              isChanged={isThisChanged}
              priceUsd={priceUsd}
              coord={coord}
              side="debt"
              rawBefore={isThisChanged ? leg.raw?.debtBefore : undefined}
              rawAfter={isThisChanged ? leg.raw?.debtAfter : undefined}
              chain={
                isThisChanged && leg.balanceBasis === "chain"
                  ? {
                      sharesBefore: leg.raw?.drawnSharesBefore,
                      sharesAfter: leg.raw?.drawnSharesAfter,
                      a: leg.raw?.hubDrawnIndex,
                      premiumBefore: premiumAt(hfAround, "before", leg.reserveId),
                      premiumAfter: premiumAt(hfAround, "after", leg.reserveId),
                    }
                  : undefined
              }
              interest={isThisChanged ? leg.debtInterestSincePrevious : undefined}
            />
          );
        }),
      },
    });
  }
  if (showRatio && ratioAbsent) {
    const label = ratioLabel(ratioMode);
    const side = collateralAbsent ? "collateral" : "debt";
    const names = collateralAbsent ? supplySum.excluded : debtSum.excluded;
    cells.push({
      kind: "stat",
      key: "ratio",
      label,
      changed: false,
      inputs: ["collateral", "debt"],
      value: {
        after: {
          text: <span data-ratio="no-price">{NO_PRICE_HINT}</span>,
          info: noPriceRatioProv(label, side, names),
        },
      },
    });
  } else if (showRatio) {
    const label = ratioLabel(ratioMode);
    const tone = ratioColorClass(collRatio * 100, {
      danger: 120,
      warn: 150,
      warnClass: "text-foreground",
      safeClass: "",
    });
    cells.push({
      kind: "stat",
      key: "ratio",
      label,
      // Derived from the collateral and the debt: its heading follows them.
      changed: isSupplySide || isDebtSide || isLiq,
      inputs: ["collateral", "debt"],
      value: {
        after: {
          text: <span data-ratio="whole">{formatRatio(collRatio * 100, ratioMode, 0)}</span>,
          info: ratioProv(ltvInputs(ctx)),
        },
        afterClass: tone || undefined,
      },
    });
  }
  // Health factor before → after: read from the spoke at the end of the block
  // before the event and of its own block, at the precision every health-factor
  // display uses (hfLabel). The cell holds its place while the read is in
  // flight, so the grid does not reflow when it lands; a position with no debt
  // either side has no finite factor to show, and a failed read draws nothing.
  const hfBothInfinite = hfAround.status === "ok" && hfAround.before.wad == null && hfAround.after.wad == null;
  if (hfAround.status === "loading" && hasDebts) {
    cells.push({
      kind: "stat",
      key: "health-factor",
      label: "Health factor",
      changed: false,
      inputs: ["collateral", "debt"],
      value: {
        after: {
          text: <SkeletonBar width={96} />,
        },
      },
    });
  } else if (hfAround.status === "ok" && !hfBothInfinite) {
    const before = hfLabelV4(hfOf(hfAround.before.wad));
    const after = hfLabelV4(hfOf(hfAround.after.wad));
    cells.push({
      kind: "stat",
      key: "health-factor",
      label: "Health factor",
      changed: before !== after,
      inputs: ["collateral", "debt"],
      value: {
        before: { text: before, info: healthFactorAtBlockProv("before", coord, hfAround.before) },
        after: { text: after, info: healthFactorAtBlockProv("after", coord, hfAround.after) },
      },
    });
  }
  // Supply rate is intentionally not shown. Aave V4's hub emits no supply-side
  // rate or index (UpdateAsset carries only the drawn/borrow side); a per-event
  // supply APY would have to be inferred from index slope (noisy, same flicker
  // the borrow rate had) or reconstructed from flows (drifts). We only surface
  // rates we can stand behind on-chain — see the borrow rate below.
  //
  // Borrow rate of the debt the position holds — the true per-block on-chain
  // rate. Asset-aware: one row per held-debt asset, since a position carrying
  // both USDC and USDT debt has two distinct rates and a single number would
  // silently switch between them event to event (see borrowRatesByDebt).
  const debtRates = borrowRatesByDebt(ctx);
  if (debtRates.length > 0) {
    const thisRate = debtRates.find((r) => r.own);
    const pctOf = (apr: number) => (apr * 100).toFixed(2);
    cells.push({
      kind: "stat",
      key: "borrow-rate",
      label: "Borrow APY",
      // Moved where this asset's rate differs, at the two places shown, from
      // the one the previous event on the spoke recorded.
      changed: thisRate != null && previousRate != null && pctOf(parseFloat(thisRate.apr)) !== pctOf(previousRate),
      value: {
        lines: debtRates.map((r) => (
          <BorrowRateRow
            key={`${r.symbol}-${r.hub ?? ""}`}
            symbol={r.symbol}
            name={rowName(debts, r)}
            apr={r.apr}
            coord={coord}
          />
        )),
      },
    });
  }

  // The price row's chips: one per distinct asset in the snapshot (collateral
  // + debt), each its historic price at this block, on-chain reads only: a $1
  // pin or an off-chain aggregate is no price (ui-jobs 743).
  const chips: EventPriceChip[] = pricePills
    .filter((p) => isOnChainPriceSource(p.source))
    .map((p) => ({
      symbol: p.symbol,
      usd: p.usd,
      info: pricePillProv(p.symbol, p.source, p.block, blockNumber),
      title: pricePillTitle(p.symbol, p.source, p.block, blockNumber),
    }));

  // On another account's position the sheet says why it has no total.
  const slug = ctx.spokeName ? slugifySpoke(ctx.spokeName) : null;
  const otherNote = ctx.otherPosition ? (
    <>
      This event moved another account&rsquo;s position. This page has only the events its wallet sent there
      {positionOwner && slug ? (
        <>
          ; the totals are on{" "}
          <Link
            href={`${deployment.basePath}/spoke/${slug}/${positionOwner}`}
            className="link-muted underline"
            data-other-position=""
          >
            that position&rsquo;s page
          </Link>
          .
        </>
      ) : (
        "."
      )}
    </>
  ) : undefined;

  // The balance sheet (ui-jobs 330); a collateral toggle keeps its cell.
  const sheet = aaveV4Sheet({
    ctx,
    prev: previous,
    prevBlock: previousBlock,
    coord,
    label: aaveV4Label(ctx),
    address,
    hf: hfAround,
    repaid,
    note: otherNote,
    unseen,
  });
  return { cells, prices: chips, sheet };
}
