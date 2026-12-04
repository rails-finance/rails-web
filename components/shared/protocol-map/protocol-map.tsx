"use client";

// A map pop-up's flow line (the Polaris rail map's, ui-jobs 938): the muted
// words of one way, then its amounts, each with its asset's icon, the figure
// as the family's event panel writes it, and its receipt
// (lib/shared/protocol-map/types.ts).

import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { mapExact, type MapAmount, type MapReceipt } from "@/lib/shared/protocol-map/types";

/** A map receipt is a provenance receipt plus `rows`, which only the map reads. */
function receiptProv(r: MapReceipt): Provenance {
  const { rows: _rows, ...info } = r;
  return info;
}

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
  size = "xs",
}: {
  words: string;
  amounts: MapAmount[];
  receipt?: MapReceipt;
  cap?: boolean;
  echo?: boolean;
  inline?: boolean;
  label?: boolean;
  /** Its text size: a tooltip's xs, a modal's sm (ui-jobs 961). */
  size?: "xs" | "sm";
}) {
  if (amounts.length === 0) return null;
  const text = size === "sm" ? "text-sm leading-6" : "text-xs leading-5";
  if (!label)
    return (
      <div className={text} data-map-flow={words}>
        <AmountRows amounts={amounts} receipt={receipt} echo={echo} />
      </div>
    );
  if (inline)
    return (
      <div className={`flex gap-x-2 ${text}`} data-map-flow={words}>
        <span className={`${size === "sm" ? "w-20" : "w-16"} shrink-0 text-rb-500`}>
          {cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}
        </span>
        <AmountRows amounts={amounts} receipt={receipt} echo={echo} />
      </div>
    );
  return (
    <div className={text} data-map-flow={words}>
      <span className="text-rb-500">{cap ? words.charAt(0).toUpperCase() + words.slice(1) : words}</span>
      <AmountRows amounts={amounts} receipt={receipt} echo={echo} />
    </div>
  );
}

/** The amounts, each on its own row. */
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
