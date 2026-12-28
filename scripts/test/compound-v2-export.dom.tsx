// The browser entry compound-v2-export.test.mjs bundles: a Compound V2
// account's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import CompoundV2PositionView from "@/app/(app)/ethereum/compound-v2/[wallet]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, ...served }: ComponentProps<typeof CompoundV2PositionView>) => ({
  path: `/ethereum/compound-v2/${wallet}`,
  params: { wallet },
  element: h(CompoundV2PositionView, { wallet, ...served }),
}));
