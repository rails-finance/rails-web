// The browser entry ticker-sentences.test.mjs bundles: a sentence with an AssetAmount and a TokenFigure in it, and an
// amount in a sentence inside another control. The page is a fixture's, so the panel reads no list.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { AssetAmount } from "@/components/shared/asset-amount";
import { InSentence } from "@/components/shared/in-sentence";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { QuietTipsContext } from "@/components/shared/reveal-tip";
import { TokenFigure } from "@/components/shared/token-figure";

createRoot(document.getElementById("root")!).render(
  h(
    PathnameContext.Provider,
    { value: "/ethereum/aave-v3" },
    h(
      PageFixtureProvider,
      { value: "sample" } as never,
      h(
        InSentence,
        null,
        h(
          "p",
          { style: { marginTop: 200 } },
          "Holds ",
          h(AssetAmount, { value: 2.456789, symbol: "WETH" }),
          " and owes ",
          h(TokenFigure, { symbol: "USDC", figure: "1,900.123456 USDC", children: "1.9K" }),
          ".",
        ),
        h(
          QuietTipsContext.Provider,
          { value: true },
          h("button", { id: "quiet" }, h(AssetAmount, { value: 2.46, symbol: "WETH" })),
        ),
      ),
    ),
  ),
);
