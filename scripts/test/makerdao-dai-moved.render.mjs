// Run by scripts/test/makerdao-dai-moved.test.mjs through tsx (the modules import through `@/`): one repayment of
// 20,000 DAI from an ilk whose rate has grown, as the index serves its row, through the builder and its readers.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

// The strings files, parsed as the app's loader parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { buildMakerTimeline } = await import("@/lib/sources/api/makerdao-timeline");
const { eventsToCsv } = await import("@/lib/shared/events-to-csv");
const { eventCardModel } = await import("@/lib/share/event-model");
const { makerdaoEventHeading } = await import("@/lib/makerdao/explorer");

const RATE = "1250000000000000000000000000"; // 1.25
const row = (over) => ({
  event_key: "k",
  src: "frob",
  ilk: "ETH-A",
  dink: "0",
  dart: "-16000000000000000000000",
  ink_after: "100000000000000000000",
  art_after: "40000000000000000000000",
  tx_hash: `0x${"1".repeat(64)}`,
  log_index: 1,
  block_number: "18000000",
  block_timestamp: "1693000000",
  rate_at_block: RATE,
  prev_rate_at_block: RATE,
  is_open: false,
  ...over,
});
const read = (over) => {
  const urn = `0x${"2".repeat(40)}`;
  const [event] = buildMakerTimeline({ urn, ilk: "ETH-A", cdpId: "1", owner: urn, rows: [row(over)] }).events;
  const [head, line] = eventsToCsv([event]).split("\r\n");
  return {
    flows: event.flows,
    csv: line.split(",")[head.split(",").indexOf("Token Flows (+ into the position)")],
    heading: makerdaoEventHeading(event),
    image: eventCardModel(event, { session: "makerdao", subject: "1" }).flows,
  };
};
console.log(
  JSON.stringify({
    repaid: read({}),
    drawn: read({ dink: "1000000000000000000", dart: "8000000000000000000000" }),
    noRate: read({ rate_at_block: null, prev_rate_at_block: null }),
    noRateOpen: read({
      ...{ dink: "1000000000000000000", dart: "8000000000000000000000", is_open: true },
      ...{ rate_at_block: null, prev_rate_at_block: null },
    }),
    noRateBoth: read({ dink: "1000000000000000000", rate_at_block: null, prev_rate_at_block: null }),
  }),
);
