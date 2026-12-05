"use client";

// The "Against holding" line under Lifetime flows (rails-ops TO-DO-ui-jobs
// 976; lib/shared/against-holding.ts): the position against keeping its
// tokens, every token at today's price, with the receipt listing each token's
// net amount × price. Nothing where the calculation has no result. Inside a
// receipts scope (the panel's).

import { useMemo } from "react";
import { Prov } from "@/components/shared/provenance";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { againstHoldingReceipt, signedDollars, type AgainstHolding } from "@/lib/shared/against-holding";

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
  const text = signedDollars(fig.dollars);
  return (
    <p className={`text-xs text-rb-500 ${className}`} data-against-holding={fig.dollars} data-anatomy="F24">
      Against holding:{" "}
      <Prov info={fig.prov} value={text}>
        <span className="font-medium tabular-nums text-foreground">{text}</span>
      </Prov>{" "}
      at today&apos;s prices
    </p>
  );
}

/** The Explanation's words for the line, inside a bullet: the Lifetime
 *  totals group's (`AgainstHoldingBullet`) or a family's own. */
export function AgainstHoldingWords({ result }: { result: AgainstHolding | null | undefined }) {
  const fig = useAgainstHolding(result);
  if (!fig) return null;
  const text = signedDollars(fig.dollars);
  return (
    <>
      Against holding{" "}
      <Prov info={fig.prov} value={text} echo>
        <span className="font-medium tabular-nums">{text}</span>
      </Prov>
      : what the position gained or lost against keeping its tokens in the wallet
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
