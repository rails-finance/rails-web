// The browser entry aave-v3-export.test.mjs bundles: an Ethereum Aave V3
// account's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import AaveV3PositionDetail from "@/app/(app)/ethereum/aave-v3/[wallet]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, ...served }: ComponentProps<typeof AaveV3PositionDetail>) => ({
  path: `/ethereum/aave-v3/${wallet}`,
  params: { wallet },
  element: h(AaveV3PositionDetail, { wallet, ...served }),
}));
