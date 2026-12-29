// Prints the labels of a Morpho borrow's Risk and Limits rows by how the read
// at its block stands (morpho-ltv-label.test.mjs).
import { readFileSync } from "node:fs";

const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
const { events } = JSON.parse(readFileSync("scripts/fixtures/morpho-position-page/sample.json", "utf8")).timeline;
const e = events.find((x) => x.context.data.eventType === "borrow");
const labels = (read) => {
  const sheet = morphoSheet({
    ctx: e.context.data,
    coords: { txHash: e.txHash, blockNumber: e.blockNumber },
    flows: e.flows,
    label: "Borrow",
    read,
    move: null,
    unlisted: null,
  });
  return Object.fromEntries(
    sheet.panels.flatMap((p) => [...p.rows, ...(p.breakdown ?? [])].map((r) => [r.key, r.label])),
  );
};
process.stdout.write(
  JSON.stringify(Object.fromEntries(["loading", "miss"].map((status) => [status, labels({ status })]))),
);
