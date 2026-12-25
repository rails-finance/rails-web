// A Compound V3 account's last life as its overview tells it, read from the
// Lifetime flows replay (`compoundFlowReplay`): when it filled and emptied,
// the interest its base balance earned or was charged, and what absorptions
// seized and cleared. An account that emptied can fill again; the life is
// the last.

import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { digitsSum } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import type { Provenance } from "@/components/shared/provenance";
import { CV3, holds, type CompoundFlowReplay, type CompoundReplayed } from "@/lib/compound/flows";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";
import { lastLife } from "@/lib/shared/last-life";
import type { FlowsRead } from "@/lib/shared/flows-read";

export interface CompoundLife {
  /** Unix seconds of the row that left the account holding something. */
  from: number;
  /** Unix seconds of the row that emptied it; null while it holds anything. */
  to: number | null;
  /** The base balance stood above or below zero at some row of the life. */
  lent: boolean;
  borrowed: boolean;
  /** Interest in the base, earned on a supply and charged on a debt; null
   *  where a row of the life states no interest (a swept history's base is
   *  the logged amounts' running sum). */
  earned: number | null;
  paid: number | null;
  /** What the life's absorptions seized, per collateral token, and the debt
   *  they cleared, in the base. */
  seized: { token: string; symbol: string; amount: number; digits?: DecimalSum; times: number[] }[];
  cleared: number;
  absorbs: number;
  /** Unix seconds of the last of them; null with none. */
  absorbedAt: number | null;
  /** An absorption is what emptied the account. */
  endedInAbsorb: boolean;
  /** A row before the life left the account holding something: it emptied
   *  and filled again. */
  reopened: boolean;
  /** The base figures in every digit. */
  digits: Partial<Record<"earned" | "paid" | "cleared", DecimalSum>>;
  /** Unix seconds of the rows each base figure adds up. */
  times: Record<"earned" | "paid" | "cleared", number[]>;
}

const sum = (rows: readonly CompoundReplayed[], bucket: string) =>
  rows.reduce((t, r) => t + r.legs.filter((l) => l.bucket === bucket).reduce((a, l) => a + l.amount, 0), 0);

/** The times of the rows with a leg in a bucket. */
const times = (rows: readonly CompoundReplayed[], bucket: string, token?: string) =>
  rows
    .filter((r) => r.legs.some((l) => l.bucket === bucket && (token == null || l.token === token)))
    .map((r) => r.ev.ts);

/** A bucket's legs in every digit; undefined where one's are not known. */
const digits = (rows: readonly CompoundReplayed[], bucket: string, token?: string) =>
  digitsSum(
    rows.flatMap((r) =>
      r.legs.flatMap((l) => (l.bucket === bucket && (token == null || l.token === token) ? [l.digits?.digits] : [])),
    ),
  );

export function compoundLife(replay: CompoundFlowReplay): CompoundLife | null {
  const { replayed, dust } = replay;
  // The panel's test, so the overview's life ends where the panel says closed.
  const held = (r: CompoundReplayed) => holds(r, dust);
  const span = lastLife(replayed, held);
  if (!span) return null;
  const life = replayed.slice(span.start, span.end + 1);
  const stated = life.every((r) => !r.ev.baseUnsettled);
  const seized = new Map<string, { token: string; symbol: string; amount: number }>();
  for (const r of life)
    for (const l of r.legs) {
      if (l.bucket !== CV3.seized) continue;
      const s = seized.get(l.token) ?? { token: l.token, symbol: l.symbol, amount: 0 };
      s.amount += l.amount;
      seized.set(l.token, s);
    }
  const absorbs = life.filter((r) => r.ev.kind === "absorb_debt");
  return {
    from: life[0].ev.ts,
    to: span.emptied ? life[life.length - 1].ev.ts : null,
    lent: life.some((r) => r.base > dust),
    borrowed: life.some((r) => r.base < -dust),
    earned: stated ? sum(life, CV3.earned) : null,
    paid: stated ? sum(life, CV3.accrued) : null,
    seized: [...seized.values()].map((s) => ({
      ...s,
      digits: digits(life, CV3.seized, s.token),
      times: times(life, CV3.seized, s.token),
    })),
    cleared: sum(life, CV3.cleared),
    absorbs: absorbs.length,
    absorbedAt: absorbs.at(-1)?.ev.ts ?? null,
    endedInAbsorb: span.emptied && /^absorb_/.test(life[life.length - 1].ev.kind),
    reopened: replayed.slice(0, span.start).some(held),
    digits: {
      earned: digits(life, CV3.earned),
      paid: digits(life, CV3.accrued),
      cleared: digits(life, CV3.cleared),
    },
    times: {
      earned: times(life, CV3.earned),
      paid: times(life, CV3.accrued),
      cleared: times(life, CV3.cleared),
    },
  };
}

// The overview's lifetime figures' receipts, each over the times of the rows
// it adds up.
const replayProv =
  (summary: string, formula: string) =>
  (at: readonly number[]): Provenance => ({
    kind: "derived",
    via: "added up across the account's Lifetime flows replay",
    summary,
    formula,
    inputs: sumRowsOf(at),
  });
export const paidProv = replayProv(
  "Interest paid. What the borrow balance grew by between the account's rows beyond what they moved: each row's interest, the previous principal at the row's borrow index less the previous balance.",
  "Σ interest on the borrow balance between rows",
);
export const earnedProv = replayProv(
  "Interest earned. What the supplied balance grew by between the account's rows beyond what they moved: each row's interest, the previous principal at the row's supply index less the previous balance.",
  "Σ interest on the supplied balance between rows",
);
export const seizedProv = replayProv(
  "Collateral seized. The collateral the account's absorptions (AbsorbCollateral) took, added up per asset.",
  "Σ AbsorbCollateral amounts",
);
export const clearedProv = replayProv(
  "Debt cleared. The borrow balance the account's absorptions (AbsorbDebt) cleared, added up.",
  "Σ AbsorbDebt base moves up to zero",
);

/** The page's Lifetime flows as the overview takes them (`useCompoundFlows`'s
 *  result): `replay` is set only once the whole history is read. */
export interface CompoundLifeFlows {
  read: FlowsRead;
  replay: CompoundFlowReplay | null;
}

/** Whether the account's borrowing ended in an absorption; false until the
 *  whole history is read. */
export function compoundEndedInAbsorb({ replay }: CompoundLifeFlows): boolean {
  if (!replay) return false;
  const owes = (r: CompoundReplayed | undefined) => r != null && r.base < -replay.dust;
  return endedInLiquidation(
    replay.replayed,
    (r, before) => owes(r) || owes(before),
    (r) => r.ev.kind === "absorb_debt",
  );
}

/** The last life, null until the whole history is read. */
export const compoundLifeOf = (flows: CompoundLifeFlows): CompoundLife | null =>
  flows.replay ? compoundLife(flows.replay) : null;
