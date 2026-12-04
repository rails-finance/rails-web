"use client";

// A map pop-up's flow line (the Polaris rail map's, ui-jobs 938): the muted
// words of one way, then its amounts, each with its asset's icon, the figure
// as the family's event panel writes it, and its receipt
// (lib/shared/protocol-map/types.ts).

import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ArrowFromDot } from "@/components/shared/timeline-spine";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { mapExact, type MapAmount, type MapReceipt } from "@/lib/shared/protocol-map/types";

/** A map receipt is a provenance receipt plus `rows`, which only the map reads. */
function receiptProv(r: MapReceipt): Provenance {
  const { rows: _rows, ...info } = r;
  return info;
}

/** The way an amount moved: `to` the protocol, `from` it toward the
 *  address. */
export type MapWay = "to" | "from";

/** One amount: its asset's icon, the figure, then the asset's symbol,
 *  so tokens that share a mark (pETH and its split tokens) read apart. With a
 *  receipt the figure carries it; `echo` marks a repeat of a figure shown
 *  elsewhere. With `way`, the icon draws the timeline's flank arrow
 *  (ArrowFromDot, ui-jobs 961): on its left pointing left toward the
 *  address, on its right pointing right toward the protocol. */
function Amount({ a, receipt, echo, way }: { a: MapAmount; receipt?: MapReceipt; echo?: boolean; way?: MapWay }) {
  const exact = mapExact(a);
  const figure = a.text;
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
      title={`${exact} ${a.asset}`}
      data-map-amount=""
    >
      {way ? (
        <span className="inline-flex items-center" data-map-way={way}>
          <span className="flex w-[9px] justify-end">
            {way === "from" && <ArrowFromDot direction="left" size={20} />}
          </span>
          <TokenChipIcon symbol={a.asset} address={a.address} size={18} filterable={false} untitled />
          <span className="flex w-[9px]">{way === "to" && <ArrowFromDot direction="right" size={20} />}</span>
        </span>
      ) : (
        <TokenChipIcon symbol={a.asset} address={a.address} size={14} filterable={false} untitled />
      )}
      {(a.receipt ?? receipt) ? (
        <Prov info={receiptProv((a.receipt ?? receipt)!)} value={exact} symbol={a.asset} echo={echo}>
          {figure}
        </Prov>
      ) : (
        figure
      )}
      <span className="text-rb-500" data-map-symbol="">
        {a.asset}
      </span>
    </span>
  );
}

/** A modal's amounts one way as grid cells (ui-jobs 961), for a grid of
 *  three columns the caller lays out: the token icon with the timeline's
 *  arrow on its flank, a gap before the arrow; the figure and symbol; and
 *  the muted words on the first row, where `label` is set. Every row's icon
 *  sits in the same slot, so the icons line up down the modal. */
export function FlowCells({
  words,
  amounts,
  receipt,
  echo,
  label,
  way,
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  echo?: boolean;
  label: boolean;
  way?: MapWay;
}) {
  const rows = amounts.map((a, i) => {
    const exact = mapExact(a);
    const r = a.receipt ?? receipt;
    return (
      <div key={`${a.address ?? a.asset}-${i}`} className="contents">
        <span className="flex items-center gap-1" data-map-way={way}>
          <span className="relative -left-[2px] flex w-[9px] justify-end">
            {way === "from" && <ArrowFromDot direction="left" size={20} />}
          </span>
          <TokenChipIcon symbol={a.asset} address={a.address} size={18} filterable={false} untitled />
          <span className="flex w-[9px]">{way === "to" && <ArrowFromDot direction="right" size={20} />}</span>
        </span>
        <span className="whitespace-nowrap tabular-nums" title={`${exact} ${a.asset}`} data-map-amount="">
          {r ? (
            <Prov info={receiptProv(r)} value={exact} symbol={a.asset} echo={echo}>
              {a.text}
            </Prov>
          ) : (
            a.text
          )}{" "}
          <span className="text-rb-500" data-map-symbol="">
            {a.asset}
          </span>
        </span>
        <span className="text-rb-500">{label && i === 0 ? words.charAt(0).toUpperCase() + words.slice(1) : ""}</span>
      </div>
    );
  });
  return (
    <div className="contents" data-map-flow={words}>
      {rows}
    </div>
  );
}

/** A pop-up's amounts one way: the muted words, then the amounts, one to a
 *  row (ui-jobs 961), each with its receipt, or the line's; `inline`, the
 *  words beside them; `label={false}`, the amounts alone, where the heading
 *  above says the way. */
export function FlowLine({
  words,
  amounts,
  receipt,
  cap,
  echo,
  inline,
  label = true,
  way,
  size = "xs",
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  cap?: boolean;
  echo?: boolean;
  inline?: boolean;
  label?: boolean;
  /** Each amount's icon carries the timeline's arrow for this way. */
  way?: MapWay;
  /** Its text size: a tooltip's xs, a modal's sm (ui-jobs 961). */
  size?: "xs" | "sm";
}) {
  if (amounts.length === 0) return null;
  const text = size === "sm" ? "text-sm leading-6" : "text-xs leading-5";
  if (!label)
    return (
      <div className={text} data-map-flow={words}>
        <AmountRows amounts={amounts} receipt={receipt} echo={echo} way={way} />
      </div>
    );
  if (inline)
    return (
      <div className={`flex gap-x-2 ${text}`} data-map-flow={words}>
        <span className={`${size === "sm" ? "w-20" : "w-16"} shrink-0 text-rb-500`}>
          {cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}
        </span>
        <AmountRows amounts={amounts} receipt={receipt} echo={echo} way={way} />
      </div>
    );
  return (
    <div className={text} data-map-flow={words}>
      <span className="text-rb-500">{cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}</span>
      <AmountRows amounts={amounts} receipt={receipt} echo={echo} way={way} />
    </div>
  );
}

/** The amounts, each on its own row. */
function AmountRows({
  amounts,
  receipt,
  echo,
  way,
}: {
  amounts: MapAmount[];
  receipt?: MapReceipt;
  echo?: boolean;
  way?: MapWay;
}) {
  return (
    <div className="min-w-0">
      {amounts.map((a, i) => (
        // With the arrows, a flex row: an empty flank holds no baseline.
        <div key={`${a.address ?? a.asset}-${i}`} className={way ? "flex" : undefined}>
          <Amount a={a} receipt={receipt} echo={echo} way={way} />
        </div>
      ))}
    </div>
  );
}
