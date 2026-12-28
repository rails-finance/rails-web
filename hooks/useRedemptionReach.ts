"use client";

// What the Trove page's Redemptions tab reads beside the branch's pace: the
// highest rate redeemed each day (/api/liquity-v2/redemption-rates) and BOLD's
// price at each day's end (/api/liquity-v2/bold-prices/daily).
//
// RULES.
// - "absent" is a server with no rates route (a 404): the tab then draws the
//   pace alone. Any other failure leaves the rates unread, in the tab as it is.
// - A rates read with no answer in RATES_WAIT_MS is a failed one.
//   A failed one stays as it is while it is asked for again.
// - The price has its own state and holds nothing back.
// - A fixture page reads nothing here.

import { useCallback, useEffect, useMemo, useState } from "react";
import { isoDay, paceRange, type PaceBranch } from "@/lib/liquity-v2/redemption-pace";
import { RATES_WAIT_MS, type DayPrice, type ReachAnswer } from "@/lib/liquity-v2/redemption-reach";

export type RatesRead =
  | { read: "reading" | "absent" }
  | { read: "failed"; retry: { ask: () => void; asking: boolean } }
  | { read: "done"; answer: ReachAnswer };
export type PriceRead = { read: "reading" | "failed" } | { read: "done"; obs: DayPrice[] };

const READING = { read: "reading" } as const;

/** The rates' answer; null where the server has no rates route. */
async function readRates(url: string, signal: AbortSignal): Promise<ReachAnswer | null> {
  const r = await fetch(url, { signal });
  if (r.status === 404) return null;
  const answer = r.ok ? ((await r.json()) as ReachAnswer) : null;
  if (!answer || !Array.isArray(answer.days) || !Array.isArray(answer.unread)) throw new Error("rates not read");
  return answer;
}

async function readPrice(url: string, signal: AbortSignal): Promise<PriceRead> {
  const r = await fetch(url, { signal });
  const obs = r.ok ? ((await r.json()) as { obs?: DayPrice[] }).obs : null;
  return Array.isArray(obs) ? { read: "done", obs } : { read: "failed" };
}

type RatesState = "failed" | "absent" | ReachAnswer;

/** The reads over a life's days (UTC day numbers); `branch` null asks nothing. */
export function useRedemptionReach(
  branch: PaceBranch | null,
  firstDay: number | null,
  lastDay: number | null,
): { rates: RatesRead; price: PriceRead } {
  const range = firstDay != null && lastDay != null ? paceRange(firstDay, lastDay) : null;
  const key = branch && range ? `${branch}:${range.from}:${range.to}` : null;
  const [ratesAt, setRates] = useState<{ key: string; got: RatesState } | null>(null);
  const [priceAt, setPrice] = useState<{ key: string; got: PriceRead } | null>(null);
  const [tries, setTries] = useState(0);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!branch || !range || !key) return;
    const gone = new AbortController();
    const wait = setTimeout(() => gone.abort(), RATES_WAIT_MS);
    let left = false;
    const put = (got: RatesState) => {
      clearTimeout(wait);
      if (left) return;
      setRates({ key, got });
      setAsking(false);
    };
    readRates(
      `/api/liquity-v2/redemption-rates?branch=${branch}&from=${isoDay(range.from)}&to=${isoDay(range.to)}`,
      gone.signal,
    ).then(
      (answer) => put(answer ?? "absent"),
      () => put("failed"),
    );
    return () => {
      left = true;
      clearTimeout(wait);
      gone.abort();
    };
    // `key` stands for the branch and the range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tries]);
  useEffect(() => {
    if (!range || !key) return;
    const gone = new AbortController();
    const put = (got: PriceRead) => {
      if (!gone.signal.aborted) setPrice({ key, got });
    };
    readPrice(`/api/liquity-v2/bold-prices/daily?from=${range.from}&to=${range.to}`, gone.signal).then(put, () =>
      put({ read: "failed" }),
    );
    return () => gone.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const ask = useCallback(() => {
    setAsking(true);
    setTries((n) => n + 1);
  }, []);
  const got = ratesAt?.key === key ? ratesAt?.got : undefined;
  const rates = useMemo<RatesRead>(
    () =>
      !got
        ? READING
        : got === "absent"
          ? { read: "absent" }
          : got === "failed"
            ? { read: "failed", retry: { ask, asking } }
            : { read: "done", answer: got },
    [got, ask, asking],
  );
  return { rates, price: priceAt?.key === key && priceAt ? priceAt.got : READING };
}
