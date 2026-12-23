// Run by scripts/test/market-note-day-stamp.test.mjs through tsx (the row is
// .tsx and imports through `@/`): renders a MakerDAO fee step's row with the
// day stamp the timeline gives it, and prints the text as JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OnChain } from "./family-links.providers.tsx";
import { MarketNoteRow, noteDayStamp } from "@/components/shared/market-note-row";

const OCT_8 = Date.UTC(2025, 9, 8, 12) / 1000;
const NOV_20 = Date.UTC(2025, 10, 20, 9) / 1000;
const point = (block, timestamp, value) => ({
  block,
  timestamp,
  value,
  txHash: `0x${block}`,
  logIndex: 0,
  wallet: "",
  kind: "frob",
});
const step = (observedTo) => ({
  id: "rate-step:makerdao-eth-c:1-2",
  kind: "rate-step",
  protocol: "makerdao",
  marketSymbol: "ETH-C",
  marketAddress: "0x19c0976f590d67707e62397c87829d896dc0f1f1",
  unitLabel: "% per year",
  from: point(23_000_000, OCT_8 - 86_400 * 40, 0.1),
  to: point(23_800_000, NOV_20, 0.105),
  deltaPp: 0.5,
  setsBetween: 1,
  observed: { from: null, to: observedTo },
});
const set = { block: 23_500_000, logIndex: 3, txHash: "0x2", txFrom: "", timestamp: OCT_8, ordinal: 9 };
const text = (note) =>
  renderToStaticMarkup(h(OnChain, { chainId: 1 }, h(MarketNoteRow, { note, datePrefix: noteDayStamp(note) })))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");

console.log(JSON.stringify({ observed: text(step(set)), unobserved: text(step(null)) }));
