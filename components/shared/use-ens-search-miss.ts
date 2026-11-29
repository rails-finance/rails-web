"use client";

// The line an empty listing shows for an ENS search that names no address
// (ui-jobs 900, #template). Every listing that takes an ENS name resolves it
// in its own fetch and answers an empty page when it resolves to nothing; the
// shared listing page asks the resolver once more, only when the page came
// back empty, to tell that apart from a name whose wallet holds nothing here.

import { useEffect, useState } from "react";
import { ensSearchMissNote, lookUpEnsSearch, parseListingSearch } from "@/lib/shared/listing-search";

export function useEnsSearchMiss(q: string, empty: boolean): string | null {
  const s = parseListingSearch(q, false);
  const name = s.kind === "ens" ? s.name.toLowerCase() : null;
  const [answer, setAnswer] = useState<{ name: string; note: string | null } | null>(null);

  useEffect(() => {
    if (!name || !empty) return;
    const ctrl = new AbortController();
    lookUpEnsSearch(name, undefined, ctrl.signal).then((a) => {
      if (!ctrl.signal.aborted) setAnswer({ name, note: ensSearchMissNote(name, a) });
    });
    return () => ctrl.abort();
  }, [name, empty]);

  return name && empty && answer?.name === name ? answer.note : null;
}
