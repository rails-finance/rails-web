// A Sky Savings position's text under the overview's summary: what came in and
// left, in USDS, and the block its shares were checked at. How the figures are
// worked out is in the "?" (lib/sky-savings/learn-more.ts).

import type { ReactNode } from "react";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { TokenFlowsBullets } from "@/components/shared/flows-text";
import { Prov } from "@/components/shared/provenance";
import type { FlowPhrase } from "@/lib/shared/flow-sums";
import type { SkyLifetimeTotals } from "@/lib/sky-savings/flows";
import { units } from "@/lib/sky-savings/math";
import { checkedBlockProv } from "@/lib/sky-savings/provenance";
import type { SkyPosition } from "@/lib/sky-savings/types";

const INTO: readonly FlowPhrase[] = [
  ["deposited", "deposited {}"],
  ["received", "received {} in shares"],
  ["in", "took in {}"],
  ["earned", "earned {} of [interest]"],
];
const OUT: readonly FlowPhrase[] = [
  ["withdrawn", "{} withdrawn"],
  ["sent", "{} sent as shares"],
  ["out", "{} taken out"],
];

export function skyFlowsExplanation(p: SkyPosition, totals: SkyLifetimeTotals | null, checkedBlock: number): ReactNode {
  // Without the day rows, or with none served yet, deposits and shares received
  // are one figure.
  const told = totals && (totals.deposited + totals.received > BigInt(0) || BigInt(p.usdsIn.raw) === BigInt(0));
  const moved: Record<string, bigint> = told ? { ...totals } : { in: BigInt(p.usdsIn.raw), out: BigInt(p.usdsOut.raw) };
  // Rounding can leave the interest just below zero.
  moved.earned = BigInt(p.earned?.raw ?? 0);
  const sums = Object.fromEntries(
    Object.entries(moved)
      .filter(([, raw]) => raw > BigInt(0))
      .map(([key, raw]) => [key, units(raw)]),
  );
  const now = p.status === "closed" ? 0 : p.value && units(p.value.raw);
  return (
    <ul className="space-y-2" data-sky-flows-note="" data-anatomy="F14">
      <TokenFlowsBullets
        sums={sums}
        sides={[
          { symbol: "USDS", into: INTO, out: OUT, now: p.earned ? now : null, word: "in the position", grows: false },
        ]}
        lifetimeMarked={false}
      />
      <ExplainBullet data-figure="sky-checked">
        The shares were checked against the contract at block{" "}
        <Prov info={checkedBlockProv(checkedBlock)} value={String(checkedBlock)}>
          {checkedBlock.toLocaleString("en-US")}
        </Prov>
        .
      </ExplainBullet>
    </ul>
  );
}
