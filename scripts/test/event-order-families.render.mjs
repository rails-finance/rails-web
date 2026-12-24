// The component files event-order-families.test.mjs reads, run through tsx:
// Fluid's previous balance-bearing row (components/protocol/fluid/fluid-sheet.tsx).
import * as React from "react";

globalThis.React = React;
const { previousRows } = await import("@/components/protocol/fluid/fluid-sheet");

const input = JSON.parse(process.argv[2]);

process.stdout.write(
  JSON.stringify({
    fluid: input.fluid.map((events) =>
      [...previousRows(events)].map(([id, p]) => [id, p.txHash, p.ctx.colAfter ?? null, p.ctx.debtAfter ?? null]),
    ),
  }),
);
