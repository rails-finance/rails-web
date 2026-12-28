"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { listWords } from "@/lib/shared/flows-sum";

/** The debts the live read finds that the account's events do not show
 *  (lib/shared/unlisted-debt.ts). A past event's figures that count the whole
 *  debt read "—" with `why`: the read does not say when such a debt began, so
 *  neither does the reason. */
export interface UnseenDebt {
  why: string;
  symbols: readonly string[];
  /** Whether an asset is one of them: by the key its family's rows use (a token
   *  or market) where both have one (two markets can share a symbol), else by
   *  symbol. */
  has: (asset: { key?: string | null; symbol: string }) => boolean;
}

/** The one rule for a balance on a past event or at a group's end. `stated`:
 *  the event's log states it, or it was read from the chain at the event's
 *  block; it is kept. One carried from an earlier event or summed from the
 *  events reads "—" in an asset the missing debt is in. */
export const balanceUnseen = (
  unseen: UnseenDebt,
  balance: { key?: string | null; symbol: string; stated?: boolean },
): boolean => !balance.stated && unseen.has(balance);

const UnseenDebtContext = createContext<UnseenDebt | null>(null);
export const useUnseenDebt = () => useContext(UnseenDebtContext);

export const unseenDebtWhy = (symbols: readonly string[], noun: "account" | "position"): string =>
  `The latest read finds debt in ${listWords([...new Set(symbols)])} that the ${noun}'s events do not show, and they do not say where it came from or when it began. So the whole debt here is not known.`;

/** The debts as a past event's words take them; null with none. */
export function unseenDebtOf(
  debts: readonly { key?: string; symbol: string }[],
  noun: "account" | "position" = "account",
): UnseenDebt | null {
  if (debts.length === 0) return null;
  const all = debts.map((d) => ({ key: (d.key ?? "").toLowerCase(), symbol: d.symbol }));
  return {
    symbols: [...new Set(all.map((d) => d.symbol))],
    why: unseenDebtWhy(
      all.map((d) => d.symbol),
      noun,
    ),
    has: ({ key, symbol }) => all.some((d) => (key && d.key ? d.key === key.toLowerCase() : d.symbol === symbol)),
  };
}

export function UnseenDebtProvider({
  debts,
  noun = "account",
  children,
}: {
  debts: readonly { key?: string; symbol: string }[];
  noun?: "account" | "position";
  children: ReactNode;
}) {
  // The same debts on a later read are the same value.
  const names = debts.map((d) => `${(d.key ?? "").toLowerCase()} ${d.symbol}`).join("\n");
  const value = useMemo(
    () =>
      unseenDebtOf(
        names
          ? names.split("\n").map((n) => {
              const at = n.indexOf(" ");
              return { key: n.slice(0, at), symbol: n.slice(at + 1) };
            })
          : [],
        noun,
      ),
    [names, noun],
  );
  return <UnseenDebtContext.Provider value={value}>{children}</UnseenDebtContext.Provider>;
}
