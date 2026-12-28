"use client";

// A sentence names an asset by its ticker ("holds 2.46 WETH of collateral");
// icons stand beside figures, in tables and on bars. Inside `<InSentence>` the
// shared amount and icon components (AssetAmount, TokenFigure, AssetUnit,
// InlineAssetCluster, TokenChipIcon, and an icon `Prov` tows) draw the ticker
// as text, so a value made for a headline reads right wherever a sentence
// takes it.

import { createContext, useContext, type ReactNode } from "react";

const InSentenceContext = createContext(false);

export const useInSentence = (): boolean => useContext(InSentenceContext);

export function InSentence({ children }: { children: ReactNode }) {
  return <InSentenceContext.Provider value={true}>{children}</InSentenceContext.Provider>;
}
