"use client";

// The ENS name the reader searched, as the wallet page checked it
// (lib/wallet/searched-name.ts; ui-jobs 892), for the parts of the wallet view
// that carry it on: the filter bar's links and the MakerDAO vault cards.

import { createContext, useContext } from "react";

export const SearchedNameContext = createContext<string | null>(null);

export const useSearchedName = (): string | null => useContext(SearchedNameContext);
