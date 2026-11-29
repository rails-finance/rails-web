"use client";

// The owner an ENS search names, for a memory listing (ui-jobs 906): the
// resolver's answer for the name in `q`, asked once the name stops changing,
// the lookup in flight cancelled when it changes, and each answer kept for the
// listing's life. `initial` is the server render's answer for the seeded URL.
// Undefined until the current name has an answer; a lookup that did not answer
// reads as no address, and the empty listing's line says the lookup failed.

import { useEffect, useRef, useState } from "react";
import { ensNameOf, lookUpEnsOwner, type EnsOwner } from "@/lib/shared/ens-owner-search";

export function useEnsOwner(q: string, enabled: boolean, initial?: EnsOwner): EnsOwner | undefined {
  const name = enabled ? ensNameOf(q) : null;
  const memo = useRef(new Map<string, EnsOwner>(initial ? [[initial.name, initial]] : []));
  const [owner, setOwner] = useState<EnsOwner | undefined>(initial);

  useEffect(() => {
    if (!name) return;
    const known = memo.current.get(name);
    if (known) return setOwner(known);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void lookUpEnsOwner(name, undefined, ctrl.signal).then((a) => {
        if (ctrl.signal.aborted) return;
        if (a) memo.current.set(name, a);
        setOwner(a ?? { name, address: null });
      });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [name]);

  return name && owner?.name === name ? owner : undefined;
}
