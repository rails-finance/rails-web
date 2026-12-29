// Run by scripts/test/event-copy.test.mjs through tsx: one event's copy for
// each case on stdin. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";

globalThis.React = React;
const { eventCopyMarkdown } = await import("@/lib/shared/event-copy");

const base = {
  title: "Repaid",
  position: "MakerDAO",
  timestamp: 1_760_000_000,
  txHash: "0xab",
  block: 1,
  url: "https://example.org/p/event/e",
  sentences: ["A sentence."],
  notes: [],
  sheet: undefined,
  learnMore: null,
};
const cases = Object.entries(JSON.parse(readFileSync(0, "utf8")));
console.log(JSON.stringify(Object.fromEntries(cases.map(([k, e]) => [k, eventCopyMarkdown({ ...base, ...e })]))));
