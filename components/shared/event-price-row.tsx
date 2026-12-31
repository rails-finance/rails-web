"use client";

// T2's price row (rails-ops reference/shared-event-card-spec.md §3; ui-jobs
// 309 step 3, 761): the gas the owner paid, the event's outcome (claimable,
// P/L) and a then/today chip per symbol the cells value, its icon before the
// price, led by one clock press for all of them. The shell draws it from
// the card's `price` slot; a family supplies figures and words.

import { priceUnread } from "@/components/shared/sheet-unread";
import { useUnreadTokens } from "@/components/shared/unread-tokens-context";
import { useChainId } from "@/lib/shared/chain-context";
import type { ChainId } from "@/lib/shared/chains";
import { approximateReceipt } from "@/lib/shared/figure-receipt";
import { usePathname } from "next/navigation";
import { pageNoun } from "@/lib/shared/page-noun";
import { gasNote } from "@/lib/shared/shell-notes";
import { gasWorking } from "@/lib/shared/gas-working";
import type { ReactNode } from "react";
import { Fuel } from "lucide-react";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { PriceBasisGroup, ThenTodayChip, todayChipTitle, useTodayBasisPrices } from "@/components/shared/price-basis";
import { PriceChipShell } from "@/components/shared/state-transition";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { usePreferences } from "@/lib/shared/preferences-context";
import { GAS_UNITS, type GasUnit } from "@/lib/shared/preferences";
import type { GasCost } from "@/lib/shared/types/event-shape";
import { priceText } from "@/lib/shared/shown-usd";
import { numberText } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

/** The gas the owner paid for the event's transaction (or a run of them). */
export interface EventGas {
  eth: number;
  /** 0 where no USD figure was read: the figure reads in ETH alone. */
  usd: number;
  /** The run's transaction count, where the gas covers a no-change run. */
  run?: number | null;
  /** The transaction receipt's gas used, where the index sends it. */
  gasUsed?: number;
  /** Its gas price as read, in wei. */
  gasPriceWei?: string;
  /** The figure's receipt; where a family gives none, the transaction
   *  receipt's own (gasReceipt). */
  info?: Provenance;
}

/** The gas figure's receipt from the transaction receipt's fields, as
 *  Liquity V2 states it (lib/liquity/event-provenance.ts eventGasProv): the
 *  gas used times the effective gas price, in ETH, and in USD at ETH's price
 *  at the block; a run's figure sums its transactions. */
export function gasReceipt(gas: EventGas, chainId?: ChainId, position = "position"): Provenance {
  const { approximate, ...working } = gasWorking(gas, chainId);
  const run = gas.run != null && gas.run > 1;
  const info: Provenance = {
    kind: "chain-derived",
    words: gasNote(position, run),
    pclass: "emitted",
    summary: run
      ? `Gas across the ${printCount(gas.run)} transactions this row stands for. Each one's gas used times its effective gas price, summed, in ETH and in USD at ETH's price at each block.`
      : "Gas for this transaction. The gas used times the effective gas price, in ETH, and in USD at ETH's price at the block.",
    via: "transaction receipt",
    ...working,
  };
  return approximate ? approximateReceipt(info) : info;
}

/** A symbol's price at the event, as a then/today chip the row's clock
 *  press flips. */
export interface EventPriceChip {
  symbol: string;
  usd: number;
  /** The figure's receipt and its exact value. */
  info: Provenance;
  value?: string;
  /** The chip's tip. */
  title?: string;
  /** The figure as the family prints it, where its precision is not whole
   *  dollars (a stablecoin's four places). */
  display?: string;
  /** The token's contract, for the icon where the house table does not know
   *  the symbol. */
  address?: string;
  /** A price in another unit than dollars (Polaris prices pETH in its debt
   *  token): its format, and no "today" side, since the page's Prices chip
   *  states dollars. `symbol` is that unit's token where the format prints a
   *  bare number. Unset: whole dollars, with the then/today press. */
  unit?: { format: (n: number) => string; symbol?: string };
  /** A dollar price at the family's precision, where whole dollars would
   *  lose it (a collateral near $1). Unset: whole dollars. */
  format?: (n: number) => string;
  /** The symbol's name before the figure and a source note after it
   *  ("pETH 4,861.78 · oracle at block"), the icon first. */
  named?: { note: string };
  /** A stable handle a verifier reads the chip by (`data-price-figure`). */
  figure?: string;
}

/** A chain-derived outcome of the event, in the family's words. */
export interface EventOutcome {
  /** Collateral the owner can claim, with its receipt and exact value. */
  claimable?: { amount: number; symbol: string; word: string; info: Provenance; value: string };
  /** Profit or loss in USD, in gain or loss colour, with its receipt and
   *  exact value. */
  pl?: { usd: number; word: string; info: Provenance; value: string };
  /** A line under the row (the redeemed collateral at the latest price), its
   *  figures in their receipts. */
  today?: ReactNode;
  /** The outcome in words ("Partially liquidated"), with its receipt. */
  word?: { text: string; info: Provenance };
}

/** A figure the row states as it is, with no then/today press: a fee the
 *  event charged (f(x)'s protocol fee, in the token it was taken in). */
export interface EventPriceFigure {
  key: string;
  /** Words before the figure ("Fee"). */
  label?: string;
  /** The token the figure counts: its icon follows the figure. */
  symbol?: string;
  /** The token's contract, for the icon where the house table does not know
   *  the symbol. */
  address?: string;
  text: string;
  /** Words after the figure ("per wstETH"). */
  unit?: string;
  info: Provenance;
  value?: string;
  /** The figure's tip. */
  title?: string;
}

export interface EventCardPrice {
  gas?: EventGas | null;
  prices: EventPriceChip[];
  /** Figures stated as they are, after the price chips. */
  figures?: EventPriceFigure[];
  outcome?: EventOutcome | null;
}

/** An index's or a receipt's gas, as the row states it; none where nothing
 *  was paid. */
export function eventGas(gas: GasCost | null | undefined): EventGas | undefined {
  return gas && gas.gasCostEth > 0
    ? { eth: gas.gasCostEth, usd: gas.gasCostUsd, gasUsed: gas.gasUsed, gasPriceWei: gas.gasPriceWei }
    : undefined;
}

/** The slot for a card whose row states gas alone; none without gas. */
export function gasPrice(gas: GasCost | null | undefined): EventCardPrice | undefined {
  const g = eventGas(gas);
  return g ? { gas: g, prices: [] } : undefined;
}

/** The event's gas where the owner sent its transaction; none where a third
 *  party paid or the index sends no gas. */
export function ownerPaidGas(
  event: { wallet: string; gas?: GasCost | null },
  txFrom: string | null | undefined,
): EventGas | undefined {
  return txFrom != null && txFrom.toLowerCase() === event.wallet.toLowerCase() ? eventGas(event.gas) : undefined;
}

/** Whether the row has anything to draw. */
export function hasPriceRow(p: EventCardPrice | null | undefined): p is EventCardPrice {
  return (
    !!p &&
    (!!p.gas ||
      p.prices.length > 0 ||
      !!p.figures?.length ||
      !!p.outcome?.claimable ||
      !!p.outcome?.pl ||
      !!p.outcome?.word)
  );
}

const usdWhole = (n: number): string =>
  n === 0
    ? "$0.00"
    : n < 0
      ? `−${usdWhole(-n)}`
      : n < 0.01
        ? "< $0.01"
        : n < 1
          ? `$${n.toFixed(2)}`
          : `$${numberText(n, { maximumFractionDigits: 0 })}`;

const GAS_UNIT_WORD: Record<GasUnit, string> = { usd: "USD", eth: "ETH" };

/** The gas the owner paid: a fuel-pump icon and one figure, in USD or ETH. A
 *  press switches the unit, kept in the preferences so every card follows
 *  (ui-jobs 289). A cost with no USD figure reads in ETH alone and is plain
 *  text: there is nothing to switch to. Where it is a button, the glyph and
 *  figure hover as one; with the inspector armed the figure is a receipt
 *  pick and the rest of the button keeps the press. */
export function EventGasButton({ gas }: { gas: EventGas }) {
  const chainId = useChainId();
  const position = pageNoun(usePathname());
  const receipt = gas.info ?? gasReceipt(gas, chainId, position);
  const { prefs, update } = usePreferences();
  const units = GAS_UNITS.filter((u) => u !== "usd" || gas.usd > 0);
  const unit: GasUnit = units.includes(prefs.gasUnit) ? prefs.gasUnit : units[0];
  const next = units[(units.indexOf(unit) + 1) % units.length];
  const figure = (u: GasUnit) =>
    u === "usd"
      ? gas.usd < 0.01
        ? "< $0.01"
        : `$${numberText(gas.usd, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `${gas.eth < 0.001 ? gas.eth.toFixed(6) : gas.eth.toFixed(4)} ETH`;
  const line =
    gas.run != null ? `Gas across ${printCount(gas.run)} transactions ${figure(unit)}` : `Gas ${figure(unit)}`;
  const content = (
    <>
      <Fuel size={14} aria-hidden className="shrink-0" />
      <span>
        <Prov info={receipt}>{figure(unit)}</Prov>
      </span>
    </>
  );
  const base = "inline-flex min-h-6 items-center gap-1 rounded-md text-xs tabular-nums text-rb-500";
  if (units.length < 2)
    return (
      <span className={base} title={line} data-gas="" data-gas-unit={unit}>
        <Fuel size={14} aria-hidden className="shrink-0" />
        <span>
          <span className="sr-only">
            {gas.run != null ? `Gas across ${printCount(gas.run)} transactions ` : "Gas "}
          </span>
          <Prov info={receipt}>{figure(unit)}</Prov>
        </span>
      </span>
    );
  const label = `${line}, in ${GAS_UNIT_WORD[unit]}. Press for ${GAS_UNIT_WORD[next]}`;
  return (
    <button
      type="button"
      className={`${base} cursor-pointer transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-blue-500`}
      aria-label={label}
      title={label}
      data-gas=""
      data-gas-unit={unit}
      onClick={(e) => {
        e.stopPropagation();
        update({ gasUnit: next });
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {content}
    </button>
  );
}

/** The row, and the outcome's line under it. */
export function EventPriceRow({ price: stated }: { price: EventCardPrice }) {
  const todayOf = useTodayBasisPrices();
  const price = useUnreadTokens() ? priceUnread(stated) : stated;
  if (!hasPriceRow(price)) return null;
  const { gas, prices, outcome } = price;
  const claimable = outcome?.claimable;
  const pl = outcome?.pl;
  const word = outcome?.word;
  const chips = prices.map((p) => {
    const icon = <TokenChipIcon symbol={p.symbol} address={p.address} size={14} />;
    // A dollar price prints as the receipts show it (ui-jobs 743): six
    // decimals from $1 up, six significant figures below.
    const format = p.unit?.format ?? p.format ?? priceText;
    const text = p.display ?? format(p.usd);
    const exact = p.value ?? (p.unit ? undefined : priceText(p.usd));
    // A flipped chip's tip and note say the latest block.
    const flipped = p.unit == null && todayOf(p.symbol) != null;
    const chip = (
      <ThenTodayChip
        symbol={p.symbol}
        format={format}
        noToday={p.unit != null}
        icon={p.named ? undefined : icon}
        then={
          p.named ? (
            // A price in another token names that token.
            <Prov info={p.info} value={exact ?? text} symbol={p.unit ? p.unit.symbol : p.symbol}>
              {text}
            </Prov>
          ) : (
            <Prov info={p.info} value={exact} icon={icon} iconFirst>
              {text}
            </Prov>
          )
        }
      />
    );
    return (
      <PriceChipShell key={p.symbol} bare title={flipped ? todayChipTitle(p.symbol) : p.title} figure={p.figure}>
        {p.named ? (
          // The dot hangs past the price into the gap before the note. With
          // the note on its own line the price ends at the box's right edge,
          // and the clip, open by a receipt pill's 4px, hides the dot.
          <span className="inline-flex flex-wrap items-center justify-end gap-x-3 font-normal tabular-nums text-rb-500 [clip-path:inset(-8px_-4px_-8px_-8px)]">
            <span className="relative inline-flex items-center gap-1">
              {icon}
              {p.symbol} {chip}
              <span className="absolute left-full pl-1.25" data-price-dot="">
                ·
              </span>
            </span>
            <span className="whitespace-normal">{flipped ? "latest block" : p.named.note}</span>
          </span>
        ) : (
          chip
        )}
      </PriceChipShell>
    );
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2" data-price-row="">
        {gas && <EventGasButton gas={gas} />}
        {word && (
          <span className="text-xs font-semibold text-foreground" data-price-outcome="">
            <Prov info={word.info}>{word.text}</Prov>
          </span>
        )}
        {(claimable || pl) && (
          <div className="inline-flex items-center gap-4 flex-wrap text-xs">
            {claimable && (
              <span className="inline-flex items-center gap-1.5">
                <span className="font-bold text-foreground">
                  <Prov info={claimable.info} value={claimable.value} symbol={claimable.symbol}>
                    {claimable.amount.toFixed(4)}
                  </Prov>
                </span>
                <TokenChipIcon symbol={claimable.symbol} size={14} />
                <span className="font-semibold text-green-600 dark:text-green-400">{claimable.word}</span>
              </span>
            )}
            {pl && (
              <span className="inline-flex items-center gap-1.5">
                <span className="text-rb-500">{pl.word}</span>
                <span className={`font-bold ${pl.usd >= 0 ? "text-green-400" : "text-red-400"}`}>
                  <Prov info={pl.info} value={pl.value}>
                    {`${pl.usd >= 0 ? "+" : "−"}${usdWhole(Math.abs(pl.usd))}`}
                  </Prov>
                </span>
              </span>
            )}
          </div>
        )}
        {/* The chips stand together at the row's right end, the group the
            then/today press, its clock before them. A price stays on one
            line; a named chip's note may take the next. */}
        {prices.length > 0 && (
          <PriceBasisGroup
            chips={prices.map((p) => ({ symbol: p.symbol, noToday: p.unit != null }))}
            className="ml-auto inline-flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap"
          >
            {chips}
          </PriceBasisGroup>
        )}
        {price.figures?.map((f) => {
          const icon = f.symbol ? <TokenChipIcon symbol={f.symbol} address={f.address} size={14} /> : null;
          return (
            <span
              key={f.key}
              className="inline-flex items-center gap-1 text-xs tabular-nums text-rb-500"
              title={f.title}
              data-price-figure={f.key}
            >
              {f.label && <span>{f.label}</span>}
              <span className="font-semibold text-foreground">
                <Prov info={f.info} value={f.value ?? f.text}>
                  {f.text}
                </Prov>
              </span>
              {icon}
              {f.unit && <span>{f.unit}</span>}
            </span>
          );
        })}
      </div>
      {outcome?.today && (
        <div className="px-4 pb-2 text-xs text-rb-500" data-redemption-today="">
          {outcome.today}
        </div>
      )}
    </>
  );
}
