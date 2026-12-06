"use client";

// The "Against holding" line and its Explanation bullet (rails-ops
// TO-DO-ui-jobs 976; the figure and its receipt are lib/shared/against-holding.ts).
// Neither draws where the calculation has no result. Both go inside the
// panel's receipts scope.

import { useMemo } from "react";
import { Prov } from "@/components/shared/provenance";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { againstHoldingReceipt, type AgainstHolding } from "@/lib/shared/against-holding";

export function useAgainstHolding(r: AgainstHolding | null | undefined) {
  return useMemo(() => (r ? againstHoldingReceipt(r) : null), [r]);
}

export function AgainstHoldingLine({
  result,
  className = "",
}: {
  result: AgainstHolding | null | undefined;
  className?: string;
}) {
  const fig = useAgainstHolding(result);
  if (!fig) return null;
  const text = fig.text;
  return (
    <p
      className={`text-xs text-rb-500 ${className}`}
      // Whole dollars, or in a token unit the figure to six decimals with its symbol.
      data-against-holding={result?.unit ? Number(fig.usd.toFixed(6)) : fig.dollars}
      data-against-holding-unit={result?.unit?.symbol}
      data-anatomy="F24"
    >
      Against holding:{" "}
      <Prov info={fig.prov} value={text}>
        <span className="font-medium tabular-nums text-foreground">{text}</span>
      </Prov>{" "}
      {fig.at}
    </p>
  );
}

/** The Explanation's words for the line, inside a bullet: the Lifetime
 *  totals group's (`AgainstHoldingBullet`) or a family's own. */
export function AgainstHoldingWords({ result }: { result: AgainstHolding | null | undefined }) {
  const fig = useAgainstHolding(result);
  if (!fig) return null;
  const text = fig.text;
  return (
    <>
      Against holding{" "}
      <Prov info={fig.prov} value={text} echo>
        <span className="font-medium tabular-nums">{text}</span>
      </Prov>
      : what the position made (+) or lost (−) against keeping its tokens in the wallet,{" "}
      {result?.unit ? `in ${result.unit.symbol}, every token ${result.unit.at}` : "every token at today's price"}.
    </>
  );
}

/** The line's bullet in the Explanation's Lifetime totals. */
export function AgainstHoldingBullet({ result }: { result: AgainstHolding | null | undefined }) {
  const fig = useAgainstHolding(result);
  if (!fig) return null;
  return (
    <ExplainBullet data-against-holding-bullet="">
      <AgainstHoldingWords result={result} />
    </ExplainBullet>
  );
}
