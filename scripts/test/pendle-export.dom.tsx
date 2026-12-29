// The browser entry pendle-export.test.mjs bundles: a Pendle position's page
// over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import { PendlePositionPage } from "@/components/protocol/pendle/position-page";
import { pendleWalletHref } from "@/lib/pendle/routes";
import { probeCopy } from "./export-page-mount";

probeCopy((saved: ComponentProps<typeof PendlePositionPage>) => {
  const { wallet } = saved.data;
  return {
    path: `${pendleWalletHref(wallet)}/${saved.market}`,
    params: { wallet, market: saved.market },
    element: h(PendlePositionPage, saved),
  };
});
