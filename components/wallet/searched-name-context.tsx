"use client";

// The ENS name the reader searched, as the wallet page checked it
// (lib/wallet/searched-name.ts; ui-jobs 892), for the parts of the wallet view
// that carry it on: the filter bar's links and the MakerDAO vault cards. The
// page hands the check over unawaited (ui-jobs 904): links carry the name once
// it has settled, and none before.

import { createContext, useContext, useEffect, useState } from "react";

export const SearchedNameContext = createContext<string | null>(null);

export const useSearchedName = (): string | null => useContext(SearchedNameContext);

/** The checked name once `check` has settled, null before and for no check.
 *  A new `check` reads null until it settles in turn. */
export function useSettledSearchedName(check: Promise<string | null> | null | undefined): string | null {
  const [settled, setSettled] = useState<{ from: Promise<string | null>; name: string | null } | null>(null);
  useEffect(() => {
    if (!check) return;
    let live = true;
    Promise.resolve(check).then(
      (name) => {
        if (live) setSettled({ from: check, name });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [check]);
  return settled && settled.from === check ? settled.name : null;
}
