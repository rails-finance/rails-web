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
import { railShapeLineWords } from "./line-words";
import type { RailShapeFacts, RailShapeKind } from "./types";

/** A shape's template, its lines named in the band's words where it gives
 *  them. */
const worded =
  (fn: RailShapeTemplateFn): RailShapeTemplateFn =>
  (band, section) =>
    railShapeLineWords(fn(band, section), band.lines);

export const RAIL_SHAPE_TEMPLATES: Record<RailShapeKind, RailShapeTemplateFn> = {
  cdp: worded(railCdpTemplate),
  pooled: worded(railPooledTemplate),
  isolated: worded(railIsolatedTemplate),
  vaults: worded(railVaultsTemplate),
  swaps: worded(railSwapsTemplate),
};

/** The one map's drawing for `facts`, each position's window and the
 *  wallet's pills. */
export const railShapeLayout = (facts: RailShapeFacts): RailShapeLayout => railShapeFrame(facts, RAIL_SHAPE_TEMPLATES);

/** The one map's drawing for `facts`. */
export const railShapeMap = (facts: RailShapeFacts): RailOneMapView => railShapeLayout(facts).view;
