// Run by scripts/test/makerdao-give-sheet.test.mjs through tsx (the sheet is .tsx and imports through `@/`): the sheet
// of the sample vault's ownership transfer, with its block's ilk read on hand and without its running figures.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
// The strings files, parsed as the app's loader parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { useMakerSheet } = await import("@/components/protocol/makerdao/makerdao-sheet");
const { MakerVaultHistoryProvider, useMakerVaultHistory } = await import("@/lib/makerdao/vault-history");
const h = React.createElement;

const { timeline } = JSON.parse(
  readFileSync(new URL("../fixtures/makerdao-position-page/sample.json", import.meta.url), "utf8"),
);
const give = (timeline.events ?? timeline).find((e) => e.actionType === "give");
const block = give.blockNumber;
const ilkAt = new Map([[block, { block, priceUsd: 2000, priceExact: "2000", mat: 1.5, dustDai: 7500 }]]);
const read = (ctx) => {
  let out;
  const Read = () => {
    const s = useMakerSheet(ctx, { txHash: give.txHash, blockNumber: block, urn: ctx.urn, ilk: ctx.ilk });
    out = s && {
      sides: s.sides.map((x) => ({
        side: x.side,
        rows: x.rows.length,
        before: x.before?.amount.text,
        after: x.totalAmount.text,
        total: x.total.text,
        said: [x.before?.amount.info.summary, x.totalAmount.info.summary],
      })),
      panels: s.panels.map((p) => p.panel),
    };
    return null;
  };
  const Held = ({ children }) =>
    h(MakerVaultHistoryProvider, { value: { ...useMakerVaultHistory(), ilkAt } }, children);
  renderToString(h(Held, null, h(Read)));
  return out ?? null;
};
const ctx = give.context.data;
process.stdout.write(JSON.stringify({ give: read(ctx), unread: read({ ...ctx, inkAfter: null }) }));
