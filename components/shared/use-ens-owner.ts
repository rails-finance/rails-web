"use client";

// The owner an ENS search names, for a memory listing (ui-jobs 906): the
// resolver's answer for the name in `q`, through ensOwnerLookup (asked once the
// name settles, the stale lookup cancelled, answers kept, a failed lookup asked
// once more). `initial` is the server render's answer for the seeded URL, used
// without a lookup while the search names that name. Undefined until the
// current name has an answer.

import { useEffect, useRef, useState } from "react";
import { ensNameOf, ensOwnerLookup, type EnsOwner } from "@/lib/shared/ens-owner-search";

export function useEnsOwner(q: string, enabled: boolean, initial?: EnsOwner): EnsOwner | undefined {
  const name = enabled ? ensNameOf(q) : null;
  const lookup = useRef<ReturnType<typeof ensOwnerLookup> | null>(null);
  const seeded = useRef(initial);
  const [owner, setOwner] = useState<EnsOwner | undefined>(initial);

  useEffect(() => {
    lookup.current ??= ensOwnerLookup();
    const l = lookup.current;
    if (!name) return l.cancel();
    if (seeded.current?.name === name) return;
    seeded.current = undefined;
    l.ask(name, setOwner);
    return () => l.cancel();
  }, [name]);

  return name && owner?.name === name ? owner : undefined;
}
