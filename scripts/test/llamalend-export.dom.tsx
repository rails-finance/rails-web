// The browser entry llamalend-export.test.mjs bundles: a LlamaLend position's
// page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import LlamalendPositionView from "@/app/(app)/ethereum/llamalend/[controller]/[user]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ controller, user, ...served }: ComponentProps<typeof LlamalendPositionView>) => ({
  path: `/ethereum/llamalend/${controller}/${user}`,
  params: { controller, user },
  element: h(LlamalendPositionView, { controller, user, ...served }),
}));
