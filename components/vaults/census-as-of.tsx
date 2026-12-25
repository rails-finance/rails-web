"use client";

// "as of 14 Dec" beside a holder figure whose census is over two days old
// (lib/vaults/census-age.ts). The age is taken in the browser after the mount,
// so a page rendered or kept earlier cannot disagree with it.

import { useEffect, useState } from "react";
import { censusAsOf } from "@/lib/vaults/census-age";

export function CensusAsOf({ at, className }: { at: string | null | undefined; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(censusAsOf(at, Date.now())), [at]);
  if (text == null) return null;
  return (
    <span className={className ?? "whitespace-nowrap"} data-census-as-of={at ?? ""} data-prov-exempt="">
      {text}
    </span>
  );
}
