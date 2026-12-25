"use client";

// "as of 14 Dec" beside a holder figure whose census is over two days old
// (lib/vaults/census-age.ts). The age is taken in the browser after the mount,
// so a page rendered or kept earlier cannot disagree with it.

import { useEffect, useState } from "react";
import { Fig } from "@/components/shared/explain-groups";
import { censusAsOf, censusDays } from "@/lib/vaults/census-age";

/** `lead` stands before the date where it follows words of its own ("· "). */
export function CensusAsOf({
  at,
  className,
  lead = "",
}: {
  at: string | null | undefined;
  className?: string;
  lead?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(censusAsOf(at, Date.now())), [at]);
  if (text == null) return null;
  return (
    <span className={className ?? "whitespace-nowrap"} data-census-as-of={at ?? ""} data-prov-exempt="">
      {lead}
      {text}
    </span>
  );
}

const n = (v: number) => v.toLocaleString("en-US");

/** The explanation's sentence: how many addresses have held a share, and how
 *  many held one at the census, with its day. */
export function CensusHeld({ census }: { census: { holders: number; live: number; loadedAt?: string } }) {
  const on = censusDays([census]);
  return (
    <>
      <Fig>{n(census.holders)}</Fig> addresses have held a share; <Fig>{n(census.live)}</Fig>
      {on ? ` hold one at the census of ${on}.` : " hold one at the last census."}
    </>
  );
}
