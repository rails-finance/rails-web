"use client";

// The line an empty listing shows for an ENS search that names no address
// (ui-jobs 900, #template). Every listing that takes an ENS name resolves it
// in its own fetch and answers an empty page when it resolves to nothing; the
// shared listing page asks the resolver once more, only once the page has
// answered empty, to tell that apart from a name whose wallet holds nothing
// here. The lookup waits for the name to settle (ensMissLookup).

import { useEffect, useRef, useState } from "react";
import { ensMissLookup, parseListingSearch } from "@/lib/shared/listing-search";

export function useEnsSearchMiss(q: string, empty: boolean): string | null {
  const s = parseListingSearch(q, false);
  const name = s.kind === "ens" ? s.name.toLowerCase() : null;
  const lookup = useRef<ReturnType<typeof ensMissLookup> | null>(null);
  const [answer, setAnswer] = useState<{ name: string; note: string | null } | null>(null);

  useEffect(() => {
    lookup.current ??= ensMissLookup();
    const l = lookup.current;
    if (!name || !empty) return l.cancel();
    l.ask(name, (note) => setAnswer({ name, note }));
    return () => l.cancel();
  }, [name, empty]);

  return name && empty && answer?.name === name ? answer.note : null;
}
