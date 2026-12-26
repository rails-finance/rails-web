// Run by scripts/test/trove-after.test.mjs through tsx.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

// The event's words, a strings file, parsed as the app's loader parses it.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8")) };
};
const { troveAfter } = await import("@/components/protocol/liquity/read-after");
const { liquityL2 } = await import("@/lib/liquity/event-prose");

const NONE = { total: 0, interest: 0, fee: 0, batched: false, split: false, source: "rate" };
const out = { events: 0, off: [], same: [], none: [] };
for (const name of ["sample", "liquidated", "closed", "redeemed", "runs"]) {
  const file = new URL(`../fixtures/liquity-v2-trove-page/${name}.json`, import.meta.url);
  const { events } = JSON.parse(readFileSync(file, "utf8")).timeline;
  for (const event of events) {
    const ctx = event.context.data;
    const l2 = liquityL2({ event, ctx }, NONE);
    const { status, sides } = troveAfter(event);
    out.events++;
    if (
      status !== "ready" ||
      sides.collateral.usd !== l2.coll.afterUsd ||
      Math.abs(sides.debt.usd - l2.debt.after) > 0.005
    )
      out.off.push(`${name} ${event.id}`);
    if (name === "sample" && event.txHash.startsWith("0x1aaf6154")) out.same.push(sides.debt.usd);
  }
  const [event] = events;
  const data = event.context.data;
  if (name === "sample") {
    const as = (context) => troveAfter({ ...event, context: { ...event.context, ...context } });
    out.none.push(as({ data: { ...data, collateralPrice: undefined } }));
    out.none.push(as({ protocol: "liquity-coll-surplus-claim" }));
  }
}
console.log(JSON.stringify(out));
