"use client";

// A map pop-up's flow line (the Polaris rail map's, ui-jobs 938): the muted
// words of one way, then its amounts, each with its asset's icon, the figure
// as the family's event panel writes it, and its receipt
// (lib/shared/protocol-map/types.ts).

import type { ReactNode } from "react";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { ArrowFromDot } from "@/components/shared/timeline-spine";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { mapExact, type MapAmount, type MapReceipt } from "@/lib/shared/protocol-map/types";
import { RING_GAP, RING_WIDTH, SPINE_COLORS, WARNING_TONE_TEXT } from "@/components/shared/spine-column";
import type { Tone } from "@/lib/shared/tone";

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
 *  elsewhere. */
function Amount({ a, receipt, echo }: { a: MapAmount; receipt?: MapReceipt; echo?: boolean }) {
  const exact = mapExact(a);
  const figure = a.text;
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums"
      title={`${exact} ${a.asset}`}
      data-map-amount=""
    >
      <TokenChipIcon symbol={a.asset} address={a.address} size={14} filterable={false} untitled />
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
  tone,
  after,
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  echo?: boolean;
  label: boolean;
  way?: MapWay;
  /** Set after its first amount's symbol: its count's pill, where one
   *  section lists each asset's own (the Aave V3 one map's line sheet). */
  after?: ReactNode;
  /** Another address's act on the position (a redemption, a liquidation):
   *  the timeline's warning leg, its tone's ring round the icon and its
   *  figure in the tone. */
  tone?: Tone;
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
          {tone ? (
            <span
              className="flex shrink-0 items-center justify-center rounded-full"
              style={{
                width: 18 + 2 * (RING_WIDTH + RING_GAP),
                height: 18 + 2 * (RING_WIDTH + RING_GAP),
                border: `${RING_WIDTH}px solid ${SPINE_COLORS[tone]}`,
              }}
              data-map-ring={tone}
            >
              <TokenChipIcon symbol={a.asset} address={a.address} size={18} filterable={false} untitled />
            </span>
          ) : (
            <TokenChipIcon symbol={a.asset} address={a.address} size={18} filterable={false} untitled />
          )}
          <span className="flex w-[9px]">{way === "to" && <ArrowFromDot direction="right" size={20} />}</span>
        </span>
        <span
          className={`whitespace-nowrap tabular-nums${tone ? ` font-semibold ${WARNING_TONE_TEXT[tone]}` : ""}`}
          title={`${exact} ${a.asset}`}
          data-map-amount=""
        >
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
          {i === 0 && after != null && <span className="ml-2 inline-flex align-middle">{after}</span>}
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
 *  words beside them. */
export function FlowLine({
  words,
  amounts,
  receipt,
  cap,
  echo,
  inline,
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  cap?: boolean;
  echo?: boolean;
  inline?: boolean;
}) {
  if (amounts.length === 0) return null;
  if (inline)
    return (
      <div className="flex gap-x-2 text-xs leading-5" data-map-flow={words}>
        <span className="w-16 shrink-0 text-rb-500">
          {cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}
        </span>
        <AmountRows amounts={amounts} receipt={receipt} echo={echo} />
      </div>
    );
  return (
    <div className="text-xs leading-5" data-map-flow={words}>
      <span className="text-rb-500">{cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}</span>
      <AmountRows amounts={amounts} receipt={receipt} echo={echo} />
    </div>
  );
}

/** The amounts, one to a row. */
function AmountRows({ amounts, receipt, echo }: { amounts: MapAmount[]; receipt?: MapReceipt; echo?: boolean }) {
  return (
    <div className="min-w-0">
      {amounts.map((a, i) => (
        <div key={`${a.address ?? a.asset}-${i}`}>
          <Amount a={a} receipt={receipt} echo={echo} />
        </div>
      ))}
    </div>
  );
}
