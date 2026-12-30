// The names and counts a positions table draws in both its forms (positions-table.tsx,
// positions-table-phone.tsx).

import { Icon } from "@/components/icons/icon";
import { LiquidatedBadge } from "@/components/shared/liquidated-badge";
import { timesInWords } from "@/lib/shared/times-in-words";

export const REDEMPTIONS = "Redemptions";
export const count = (n: number) => n.toLocaleString("en-US");
export const countText = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : count(n));

/** The card's redemption triangle and count, blank where there were none. */
export function Redemptions({ n }: { n: number | null | undefined }) {
  if (n == null) return "—";
  if (n === 0) return <span className="sr-only">None</span>;
  return (
    <span className="inline-flex items-center gap-1 text-caution-400" title={`Redeemed against ${timesInWords(n)}`}>
      <Icon name="triangle" size={12} />
      <span className="font-semibold">{count(n)}</span>
    </span>
  );
}

/** The card's mark on an open position liquidated before. */
export function PastLiquidations({ n }: { n: number | boolean }) {
  return n ? <LiquidatedBadge count={n === true ? undefined : n} /> : null;
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
