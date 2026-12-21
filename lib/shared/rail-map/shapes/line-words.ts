// A band's line names in the protocol's words (rails-ops
// standards/rail-map-shapes.md section 6, Words): the template names each
// line with the shape's default; where the family gives a word for a line,
// the protocol's word wins. The shape fixes how the line is drawn; only its
// name changes. Pure, and imports only types.

import type { RailShapeBand, RailShapeTemplate } from "./types";

/** `tpl` with each line named by `lines` where it gives a word, keyed by
 *  the line's id (`RailShapeBand.lines`); a line with no word keeps the
 *  template's name. */
export function railShapeLineWords(tpl: RailShapeTemplate, lines: RailShapeBand["lines"]): RailShapeTemplate {
  if (!lines || Object.keys(lines).length === 0) return tpl;
  const w = (id: string, d: string) => lines[id] ?? d;
  return {
    ...tpl,
    routes: tpl.routes.map((r) => ({
      ...r,
      label: w(`route:${r.kind}`, r.label),
      ...(r.rails
        ? {
            rails: Object.fromEntries(
              Object.entries(r.rails).map(([side, name]) => [side, w(`rail:${r.kind}:${side}`, name!)]),
            ),
          }
        : {}),
    })),
    flows: tpl.flows.map((f) => ({ ...f, label: w(`flow:${f.id}`, f.label) })),
    ...(tpl.services
      ? {
          services: tpl.services.map((s) => ({
            ...s,
            label: w(`service:${s.kind}`, s.label),
            ...(s.act ? { act: { ...s.act, label: w(`service:${s.kind}:act`, s.act.label) } } : {}),
          })),
        }
      : {}),
    taps: tpl.taps.map((t) => ({ ...t, label: w(`tap:${t.actor}:${t.slot}`, t.label) })),
    ...(tpl.parties ? { parties: tpl.parties.map((p) => ({ ...p, label: w(`party:${p.role}`, p.label) })) } : {}),
  };
}
