// Run by scripts/test/server-script.test.mjs through tsx: the inline
// pre-paint scripts' components rendered on the server and printed as JSON,
// for the golden that holds their server HTML byte for byte.
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { SectionCollapseScript } from "../../components/shared/section-collapse.tsx";
import { RailOneMap } from "../../components/shared/rail-map/rail-one-map.tsx";
import { railShapeLayout } from "../../lib/shared/rail-map/shapes/index.ts";
import { RAIL_SHAPE_FIXTURES } from "../../lib/shared/rail-map/shapes/fixtures/index.ts";

// The one map on a made-up wallet (the CDP shape), keyed by its holder.
const view = railShapeLayout(RAIL_SHAPE_FIXTURES[0].facts).view;
const map = (extra) =>
  renderToString(
    h(RailOneMap, {
      view,
      chosen: () => null,
      keyBody: null,
      cardLine: () => "",
      closeHref: "/",
      label: "map",
      anatomy: "M1",
      ...extra,
    }),
  );
process.stdout.write(
  JSON.stringify({
    sectionKeyed: renderToString(h(SectionCollapseScript, { collapseKey: "makerdao" })),
    sectionNull: renderToString(h(SectionCollapseScript, { collapseKey: null })),
    map: map({}),
    mapLayer: map({ onClose: () => {} }),
  }),
);
