// Run by scripts/test/exact-receipts.test.mjs through tsx: saved events drawn
// by their families' card hooks, with the amounts each one's integers give and
// every receipt value the card holds. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The rows' builders sit beside the server's reads, which none of this makes.
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const h = React.createElement;
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { formatUnitsExact } = await import("@/lib/utils/format");
const data = (e) => e.context.data;

/** What `use` gives, read under a page's providers. */
const read = (use, wrap = (x) => x) => {
  let got;
  const Probe = () => {
    got = use();
    return null;
  };
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "exact-receipts" } }, wrap(h(Probe))));
  return got;
};

const plain = (v) => v.replace(/^[+\u2212-]/, "").replace(/,/g, "");
/** Every receipt value in what a hook gives: a figure's own, a change's before
 *  and after, and those of the elements it holds. */
const VALUES = /^(value|beforeExact|changeExact|exact)$/;
const valuesOf = (x, out = new Set(), seen = new Set()) => {
  if (x == null || typeof x !== "object" || seen.has(x)) return out;
  seen.add(x);
  for (const [k, v] of Object.entries(x)) {
    if (k === "_owner" || k === "inputs") continue;
    if (typeof v === "string" && VALUES.test(k)) out.add(plain(v));
    else valuesOf(v, out, seen);
  }
  return out;
};
const out = {};
const add = (family, event, what, raw, decimals, drawn) =>
  (out[family] ??= []).push({ event, what, exact: plain(formatUnitsExact(String(raw), decimals)), drawn: [...drawn] });

// ── Aave V3: a swap's legs ──
{
  const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
  const { useAaveV3EventBody } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
  const f = saved("aave-v3-flow-legs");
  const metas = new Map(
    Object.entries(f.tokens).map(([address, t]) => [
      address,
      { address, symbol: t.symbol, decimals: t.decimals, lt: null },
    ]),
  );
  for (const c of f.cases)
    for (const e of aaveV3RowsToEvents(c.rows, c.wallet, metas).events) {
      const s = data(e).swap;
      const rows = (s?.events ?? []).filter(
        (l) => !(s.kind === "debt_swap" && l.leg === "given" && l.action === "repay"),
      );
      if (rows.length === 0) continue;
      const drawn = valuesOf(
        read(() =>
          useAaveV3EventBody({ ctx: data(e), txHash: e.txHash, blockNumber: e.blockNumber, wallet: c.wallet }),
        ),
      );
      for (const l of rows)
        if (l.raw && l.asset)
          add(
            "aaveV3",
            e.id,
            l.leftover ? "leftover" : l.action,
            l.raw,
            f.tokens[l.asset.toLowerCase()].decimals,
            drawn,
          );
    }
}

console.log(JSON.stringify(out));
