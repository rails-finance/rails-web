// The browser entry alchemix-export.test.mjs bundles: an Alchemist, V2 or
// Transmuter position's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import { AlchemixPositionView } from "@/components/protocol/alchemix/position-view";
import { TransmuterPositionView } from "@/components/protocol/alchemix/transmuter-position-view";
import { AlchemixV2PositionView } from "@/components/protocol/alchemix/v2-position-view";
import {
  ALCHEMIX_BASE,
  ALCHEMIX_ETHEREUM,
  transmuterPositionPath,
  v2PositionPath,
  v3PositionPath,
} from "@/lib/alchemix/lines";
import { probeCopy } from "./export-page-mount";

type Props<C extends (props: never) => unknown> = Omit<Parameters<C>[0], "deployment">;
type Saved = { base?: boolean } & (
  | { v3: Omit<ComponentProps<typeof AlchemixPositionView>, "deployment"> }
  | { v2: Props<typeof AlchemixV2PositionView> }
  | { transmuter: Props<typeof TransmuterPositionView> }
);

probeCopy((saved: Saved): ReturnType<Parameters<typeof probeCopy<Saved>>[0]> => {
  const deployment = saved.base ? ALCHEMIX_BASE : ALCHEMIX_ETHEREUM;
  if ("v3" in saved) {
    const { lineKey, tokenId } = saved.v3;
    return {
      path: v3PositionPath(deployment, lineKey, tokenId),
      params: { lineKey, tokenId },
      element: h(AlchemixPositionView, { deployment, ...saved.v3 }),
    };
  }
  if ("v2" in saved) {
    const { lineKey, account } = saved.v2.position;
    return {
      path: v2PositionPath(deployment, lineKey, account),
      params: { lineKey, account },
      element: h(AlchemixV2PositionView, { deployment, ...saved.v2 }),
    };
  }
  const { lineKey, nftId } = saved.transmuter.position;
  return {
    path: transmuterPositionPath(deployment, lineKey, nftId),
    params: { lineKey, nftId },
    element: h(TransmuterPositionView, { deployment, ...saved.transmuter }),
  };
});
