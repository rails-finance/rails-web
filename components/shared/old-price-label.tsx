"use client";

// <OldPriceLabel> — a clock and "Old price" beside dollars at an old price, or
// "Repriced", in neutral grey (an old price is a gap in the data; orange is for
// a change to the owner's position, decisions/0034). Its slot keeps one size
// whether the label shows or not, so the Lifetime flows panel never changes
// height while scrubbing. The tip (RevealTip: hover, keyboard focus, tap)
// names each asset and when its price is from.

import { Clock } from "lucide-react";
import { RevealTip } from "@/components/shared/reveal-tip";
import type { OldPriceNote } from "@/lib/shared/flows-timeline";

const WORDS = ["Old price", "Repriced"] as const;

const PILL =
  "col-start-1 row-start-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rb-300 px-1.5 py-0.5 text-[11px] font-medium leading-none text-rb-500 dark:border-rb-600";

/** The tip's sentences, wrapped to a readable width inside the viewport. */
export function OldPriceTip({ lines }: { lines: string[] }) {
  return (
    <span className="block w-64 max-w-[calc(100vw-48px)] whitespace-normal font-normal leading-snug">
      {lines.map((l) => (
        <span key={l} className="block">
          {l}
        </span>
      ))}
    </span>
  );
}

export function OldPriceLabel({ note }: { note: OldPriceNote | null }) {
  return (
    <span className="inline-grid shrink-0" data-flow-old-price={note?.word ?? ""} data-anatomy="F2.2">
      {/* Both words, unseen, hold the slot at the wider one. */}
      {WORDS.map((w) => (
        <span key={w} aria-hidden className={`${PILL} invisible`}>
          <Clock size={11} aria-hidden />
          {w}
        </span>
      ))}
      {note && (
        <RevealTip
          className="focus-ring col-start-1 row-start-1 justify-self-end rounded-full"
          focusable
          align="end"
          label={`${note.word}: ${note.lines.join(" ")}`}
          tip={<OldPriceTip lines={note.lines} />}
        >
          <span className={`${PILL} cursor-help`}>
            <Clock size={11} aria-hidden />
            {note.word}
          </span>
        </RevealTip>
      )}
    </span>
  );
}
