// The browser entry polaris-peth-map-star.test.mjs bundles: the shared map on
// the Polaris layout, filled from 0xc513…acc2's saved answer
// (scripts/fixtures/polaris-peth/map-c513.json) as the pETH page fills it.
// `probe.render(width)` draws it in a frame of that width.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ProtocolMap } from "@/components/shared/protocol-map/protocol-map";
import { Facehash } from "@/components/shared/facehash";
import { buildPethMapFill } from "@/lib/polaris/peth-map-fill";
import { pethMapContext, pethMapExplainContext } from "@/lib/polaris/peth-map-context";
import { pethMapHolderName, POLARIS_MAP_LAYOUT } from "@/lib/polaris/peth-map-layout";
import type { PolarisPethResponse } from "@/lib/sources/api/polaris-peth";
import answer from "../fixtures/polaris-peth/map-c513.json";

const d = answer as unknown as PolarisPethResponse;
const fill = buildPethMapFill(d, pethMapContext(d.address));

const root = createRoot(document.getElementById("root")!);
(window as unknown as { probe: unknown }).probe = {
  render(width: number) {
    flushSync(() =>
      root.render(
        h(
          "div",
          { style: { width } },
          h(ProtocolMap, {
            layout: POLARIS_MAP_LAYOUT,
            fill,
            selection: null,
            onSelect: () => {},
            holder: {
              face: h(Facehash, { address: d.address, size: 44 }),
              faceSmall: h(Facehash, { address: d.address, size: 22 }),
              name: pethMapHolderName(d.address),
              timelineHref: "#peth-timeline",
            },
            edgesHref: pethMapExplainContext(d.address).edgesHref,
          }),
        ),
      ),
    );
  },
};
