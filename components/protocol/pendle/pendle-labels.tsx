"use client";

// Two labels the Pendle pages share: an implied APY withheld because the SY
// reads 0, and the underlying protocol's Rails label.

import { Prov } from "@/components/shared/provenance";
import { RevealTip } from "@/components/shared/reveal-tip";
import { underlyingProv } from "@/lib/pendle/provenance";
import type { PendlePosition } from "@/lib/pendle/types";
import { UNDERLYING_LABEL_TIP, underlyingProtocol } from "@/lib/pendle/underlying";
import { PENDLE_WORDS as W } from "@/lib/pendle/words";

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
