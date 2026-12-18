// A map from a family's facts (rails-ops standards/rail-map-shapes.md): each
// section drawn by its shape's layout through the shared frame. Pure, and
// imports nothing through `@/`.

import type { RailOneMapView } from "../one-map";
import { railShapeFrame, type RailShapeLayout, type RailShapeTemplateFn } from "./frame";
import { railCdpTemplate } from "./cdp";
import { railPooledTemplate } from "./pooled-lending";
import { railIsolatedTemplate } from "./isolated-markets";
import { railVaultsTemplate } from "./savings-vaults";
import { railSwapsTemplate } from "./swaps";
import type { RailShapeFacts, RailShapeKind } from "./types";

export const RAIL_SHAPE_TEMPLATES: Record<RailShapeKind, RailShapeTemplateFn> = {
  cdp: railCdpTemplate,
  pooled: railPooledTemplate,
  isolated: railIsolatedTemplate,
  vaults: railVaultsTemplate,
  swaps: railSwapsTemplate,
};

/** The one map's drawing for `facts`, each position's window and the
 *  wallet's pills. */
export const railShapeLayout = (facts: RailShapeFacts): RailShapeLayout => railShapeFrame(facts, RAIL_SHAPE_TEMPLATES);

/** The one map's drawing for `facts`. */
export const railShapeMap = (facts: RailShapeFacts): RailOneMapView => railShapeLayout(facts).view;
