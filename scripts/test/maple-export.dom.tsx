// The browser entry maple-export.test.mjs bundles: a Maple lender's page over a
// fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import MaplePositionView from "@/app/(app)/ethereum/maple/[wallet]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, ...served }: ComponentProps<typeof MaplePositionView>) => ({
  path: `/ethereum/maple/${wallet}`,
  params: { wallet },
  element: h(MaplePositionView, { wallet, ...served }),
}));
