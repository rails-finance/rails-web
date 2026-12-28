"use client";

// What the Trove page's Redemptions tab reads beside the branch's pace: the
// highest rate redeemed each day (/api/liquity-v2/redemption-rates) and BOLD's
// price at each day's end (/api/liquity-v2/bold-prices/daily).
//
// RULES.
// - "absent" is a server with no rates route (a 404): the tab then draws the
//   pace alone. Any other failure leaves the rates unread, in the tab as it is.
// - A rates read with no answer in RATES_WAIT_MS is a failed one.
// - The price has its own state and holds nothing back.
// - A fixture page reads nothing here.

import { useEffect, useState } from "react";
import { isoDay, paceRange, type PaceBranch } from "@/lib/liquity-v2/redemption-pace";
import type { DayPrice, ReachAnswer } from "@/lib/liquity-v2/redemption-reach";

export type RatesRead = { read: "reading" | "failed" | "absent" } | { read: "done"; answer: ReachAnswer };
export type PriceRead = { read: "reading" | "failed" } | { read: "done"; obs: DayPrice[] };

const RATES_WAIT_MS = 15_000;

const READING = { read: "reading" } as const;

async function readRates(url: string, signal: AbortSignal): Promise<RatesRead> {
  const r = await fetch(url, { signal });
  if (r.status === 404) return { read: "absent" };
  const answer = r.ok ? ((await r.json()) as ReachAnswer) : null;
  return answer && Array.isArray(answer.days) && Array.isArray(answer.unread)
    ? { read: "done", answer }
    : { read: "failed" };
}

async function readPrice(url: string, signal: AbortSignal): Promise<PriceRead> {
  const r = await fetch(url, { signal });
  const obs = r.ok ? ((await r.json()) as { obs?: DayPrice[] }).obs : null;
  return Array.isArray(obs) ? { read: "done", obs } : { read: "failed" };
}

/** The reads over a life's days (UTC day numbers); `branch` null asks nothing. */
export function useRedemptionReach(
  branch: PaceBranch | null,
  firstDay: number | null,
  lastDay: number | null,
): { rates: RatesRead; price: PriceRead } {
  const range = firstDay != null && lastDay != null ? paceRange(firstDay, lastDay) : null;
  const key = branch && range ? `${branch}:${range.from}:${range.to}` : null;
  const [state, setState] = useState<{ key: string; rates?: RatesRead; price?: PriceRead } | null>(null);
  useEffect(() => {
    if (!branch || !range || !key) return;
    const gone = new AbortController();
    const put = (part: { rates: RatesRead } | { price: PriceRead }) => {
      if (!gone.signal.aborted) setState((s) => ({ ...(s?.key === key ? s : { key }), ...part }));
    };
    const { from, to } = range;
    const slow = new AbortController();
    const wait = setTimeout(() => slow.abort(), RATES_WAIT_MS);
    readRates(`/api/liquity-v2/redemption-rates?branch=${branch}&from=${isoDay(from)}&to=${isoDay(to)}`, slow.signal)
      .then(
        (rates) => put({ rates }),
        () => put({ rates: { read: "failed" } }),
      )
      .finally(() => clearTimeout(wait));
    readPrice(`/api/liquity-v2/bold-prices/daily?from=${from}&to=${to}`, gone.signal).then(
      (price) => put({ price }),
      () => put({ price: { read: "failed" } }),
    );
    return () => {
      gone.abort();
      slow.abort();
    };
    // `key` stands for the branch and the range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const at = state?.key === key ? state : null;
  return { rates: at?.rates ?? READING, price: at?.price ?? READING };
}
