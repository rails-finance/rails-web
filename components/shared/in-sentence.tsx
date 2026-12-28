"use client";

// A sentence names an asset by its ticker ("holds 2.46 WETH of collateral");
// icons stand beside figures, in tables and on bars. Inside `<InSentence>` the
// shared amount and icon components (AssetAmount, TokenFigure, AssetUnit,
// InlineAssetCluster, TokenChipIcon, AssetPopover, and an icon `Prov` tows)
// draw the ticker as text, so a value made for a headline reads right wherever
// a sentence takes it. A token with no symbol is named by its short address;
// with no address either, its icon stays.

import { createContext, useContext, type ReactNode } from "react";
import { shortAddress } from "@/lib/shared/asset-roster";

/** "unit": in a sentence, with the space before the ticker already drawn.
 *  "amounts": only an amount's unit is its ticker; an icon on its own stays. */
const InSentenceContext = createContext<false | "words" | "unit" | "amounts">(false);

export const useInSentence = (): boolean => {
  const mode = useContext(InSentenceContext);
  return mode === "words" || mode === "unit";
};

/** An amount's unit is its ticker here: in a sentence, or in a lower figure. */
export const useTickerUnit = (): boolean => useContext(InSentenceContext) !== false;

export function InSentence({ children }: { children: ReactNode }) {
  return <InSentenceContext.Provider value="words">{children}</InSentenceContext.Provider>;
}

/** A figure on its own: its amount's unit is the ticker, and an icon that names
 *  something else (whose price a figure is) stays an icon. */
export function TickerUnits({ children }: { children: ReactNode }) {
  return <InSentenceContext.Provider value="amounts">{children}</InSentenceContext.Provider>;
}

/** What a press in a sentence opens (the asset panel, a sheet, a modal): its
 *  icons stay icons. React carries the context through a portal. */
export function OutOfSentence({ children }: { children: ReactNode }) {
  return <InSentenceContext.Provider value={false}>{children}</InSentenceContext.Provider>;
}

/** The ticker straight after its figure, held to it by a no-break space. */
export function AfterFigure({ children }: { children: ReactNode }) {
  return (
    <>
      {"\u00a0"}
      <InSentenceContext.Provider value="unit">{children}</InSentenceContext.Provider>
    </>
  );
}

/** A ticker drawn where an icon stood. Its space collapses into one already
 *  before it and at the start of a line, and never breaks from the ticker. */
export function Ticker({ children }: { children: ReactNode }) {
  if (useContext(InSentenceContext) === "unit") return <>{children}</>;
  return (
    <span className="whitespace-nowrap">
      {" "}
      <InSentenceContext.Provider value="unit">{children}</InSentenceContext.Provider>
    </span>
  );
}

/** The token's name in a sentence: its symbol, else its short address. */
export function tickerWord(symbol?: string | null, address?: string | null): string | null {
  if (symbol && symbol !== "—") return symbol;
  return address ? shortAddress(address) : null;
}
