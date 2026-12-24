// The component files event-order-families.test.mjs reads, run through tsx:
// Fluid's previous balance-bearing row (components/protocol/fluid/fluid-sheet.tsx)
// and Morpho's previous event (lib/morpho/timeline-neighbours.tsx).
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { previousRows } = await import("@/components/protocol/fluid/fluid-sheet");
const { MorphoNeighboursProvider, useMorphoNeighbours } = await import("@/lib/morpho/timeline-neighbours");

const input = JSON.parse(process.argv[2]);

const morphoPrevious = (events) => {
  const out = {};
  const Read = ({ id }) => {
    out[id] = useMorphoNeighbours(id) ?? null;
    return null;
  };
  renderToStaticMarkup(
    React.createElement(
      MorphoNeighboursProvider,
      { events },
      events.map((e) => React.createElement(Read, { key: e.id, id: e.id })),
    ),
  );
  return out;
};

process.stdout.write(
  JSON.stringify({
    fluid: input.fluid.map((events) =>
      [...previousRows(events)].map(([id, p]) => [id, p.txHash, p.ctx.colAfter ?? null, p.ctx.debtAfter ?? null]),
    ),
    morpho: input.morpho.map(morphoPrevious),
  }),
);
