// The browser entry compound-v3-export.test.mjs bundles: an Ethereum Compound
// V3 account's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import CompoundPositionView from "@/app/(app)/ethereum/compound-v3/[market]/[wallet]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, market, ...served }: ComponentProps<typeof CompoundPositionView>) => ({
  path: `/ethereum/compound-v3/${market}/${wallet}`,
  params: { market, wallet },
  element: h(CompoundPositionView, { wallet, market, ...served }),
}));
