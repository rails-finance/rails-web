// Run by scripts/test/polaris-peth-map-star.test.mjs through tsx (the map is
// .tsx and imports through `@/`): the shared map on the Polaris layout, filled
// from 0xc513…acc2's saved answer (scripts/fixtures/polaris-peth/map-c513.json)
// as the pETH page fills it, rendered on the server, printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { ProtocolMap } from "@/components/shared/protocol-map/protocol-map";
import { Facehash } from "@/components/shared/facehash";
import { buildPethMapFill } from "@/lib/polaris/peth-map-fill";
import { pethMapContext, pethMapExplainContext } from "@/lib/polaris/peth-map-context";
import { pethMapHolderName, POLARIS_MAP_LAYOUT } from "@/lib/polaris/peth-map-layout";

const d = JSON.parse(readFileSync(new URL("../fixtures/polaris-peth/map-c513.json", import.meta.url), "utf8"));
const fill = buildPethMapFill(d, pethMapContext(d.address));
const html = renderToStaticMarkup(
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
);
process.stdout.write(JSON.stringify({ html }));
